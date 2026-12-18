use crate::{now, projects, Core, Shared};
use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
};
use tauri::Emitter;

pub fn redact_passwords(value: &mut Value) {
    match value {
        Value::Object(object) => {
            object.retain(|field, _| {
                !matches!(
                    field.as_str(),
                    "zipPassword"
                        | "encryptedZipPassword"
                        | "encrypted_zip_password"
                        | "fingerprintId"
                        | "fingerprint_id"
                        | "password"
                        | "cacheKey"
                        | "grant"
                        | "signature"
                        | "token"
                        | "access_token"
                        | "refresh_token"
                )
            });
            for child in object.values_mut() {
                redact_passwords(child);
            }
        }
        Value::Array(array) => {
            for child in array {
                redact_passwords(child);
            }
        }
        _ => {}
    }
}
fn failure(error: impl std::fmt::Display) -> String {
    format!("File operation failed: {error}")
}
fn cipher(lease: &Value) -> Result<Aes256Gcm, String> {
    let key = hex::decode(lease["cacheKey"].as_str().ok_or("License key missing")?)
        .map_err(|_| "Invalid license key")?;
    Aes256Gcm::new_from_slice(&key).map_err(|_| "Invalid encryption key".into())
}
fn cache_path(core: &Core, lease: &Value, item: &str) -> PathBuf {
    let identity = format!(
        "v4:{}:{}:{}:{}",
        lease["userId"].as_str().unwrap_or(""),
        lease["licenseId"].as_str().unwrap_or(""),
        item,
        lease["version"].as_str().unwrap_or("original")
    );
    core.dir.join("cache-v3").join(format!(
        "{}.imcache",
        hex::encode(Sha256::digest(identity.as_bytes()))
    ))
}
fn notify(app: &tauri::AppHandle, item: &str, phase: &str, loaded: u64, total: u64) {
    let _ = app.emit(
        "asset-progress",
        json!({"itemId":item,"phase":phase,"loaded":loaded,"total":total}),
    );
}

fn trim_cache(core: &Core, keep: &Path) {
    let mut files: Vec<_> = fs::read_dir(core.dir.join("cache-v3"))
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter(|entry| {
            entry
                .path()
                .extension()
                .is_some_and(|extension| extension == "imcache")
        })
        .filter_map(|entry| {
            entry
                .metadata()
                .ok()
                .map(|meta| (entry.path(), meta.len(), meta.modified().ok()))
        })
        .collect();
    let mut total: u64 = files.iter().map(|(_, size, _)| size).sum();
    files.sort_by_key(|(_, _, modified)| *modified);
    for (path, size, _) in files {
        if total <= 5 * 1024 * 1024 * 1024 {
            break;
        }
        if path == keep {
            continue;
        }
        if fs::remove_file(&path).is_ok() {
            let _ = fs::remove_file(path.with_extension("meta"));
            total = total.saturating_sub(size);
        }
    }
}

fn trusted_object_url(url: &reqwest::Url) -> bool {
    url.scheme() == "https"
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.fragment().is_none()
        && url.host_str().is_some_and(|host| {
            let mut parts = host.rsplit('.');
            matches!((parts.next(),parts.next(),parts.next(),parts.next()),
                (Some("com"),Some("backblazeb2"),Some(region),Some("s3")) if !region.is_empty())
        })
}

const MAX_EXPANDED: u64 = 2 * 1024 * 1024 * 1024;
fn checked_copy(
    mut input: impl Read,
    output: &mut impl Write,
    size: u64,
    budget: &mut u64,
) -> Result<(), String> {
    *budget = budget
        .checked_sub(size)
        .ok_or("Archive expansion limit exceeded")?;
    let copied = std::io::copy(&mut input.by_ref().take(size + 1), output)
        .map_err(|_| "Archive integrity check failed")?;
    if copied != size {
        return Err("Archive entry size mismatch".into());
    }
    Ok(())
}

fn fetch_cache(
    core: &Core,
    item: &str,
    lease: &Value,
    app: &tauri::AppHandle,
) -> Result<PathBuf, String> {
    let path = cache_path(core, lease, item);
    if path.is_file() {
        let bytes = path.metadata().map_err(failure)?.len();
        notify(app, item, "cached", bytes, bytes);
        return Ok(path);
    }
    notify(app, item, "preparing", 0, 0);
    let (status, issued) = core.request("POST", "/api/download", Some(json!({"itemId":item})))?;
    if status != 200 {
        return Err(issued["message"]
            .as_str()
            .unwrap_or("Could not prepare download")
            .into());
    }
    let serve = issued["downloadUrl"]
        .as_str()
        .ok_or("Missing download link")?;
    if !serve.starts_with("/api/download/serve?token=") {
        return Err("Invalid site download link".into());
    }
    let token = core
        .saved
        .lock()
        .unwrap()
        .token
        .clone()
        .ok_or("Please log in first")?;
    let response = core
        .http
        .get(format!("{}{}&launcher=3", core.api_url, serve))
        .bearer_auth(token)
        .header("Accept", "application/json")
        .timeout(std::time::Duration::from_secs(300))
        .send()
        .map_err(|_| "Unable to prepare encrypted file")?;
    let status = response.status();
    let info: Value = response
        .json()
        .map_err(|_| "Invalid encrypted download details")?;
    if !status.is_success() {
        return Err(info["message"]
            .as_str()
            .unwrap_or("Encrypted download preparation failed")
            .into());
    }
    if info["format"] != "IMCACHE3" {
        return Err("Update the website and launcher together to use encrypted downloads".into());
    }
    let url = reqwest::Url::parse(info["url"].as_str().ok_or("Missing file URL")?)
        .map_err(|_| "Invalid file URL")?;
    if !trusted_object_url(&url) {
        return Err("Unsafe file URL".into());
    }
    let mut response = core
        .http
        .get(url)
        .timeout(std::time::Duration::from_secs(900))
        .send()
        .map_err(|_| "Download connection failed")?;
    if !response.status().is_success() {
        return Err("File host refused the download".into());
    }
    let total = info["size"]
        .as_u64()
        .filter(|size| *size > 16 && *size <= 512 * 1024 * 1024 + 512 * 32 + 16)
        .ok_or("Missing encrypted file size")?;
    fs::create_dir_all(path.parent().unwrap()).map_err(failure)?;
    let partial = path.with_extension("part");
    let result: Result<(), String> = (|| {
        if partial.exists() {
            fs::remove_file(&partial).map_err(failure)?;
        }
        let mut output = File::create_new(&partial).map_err(failure)?;
        let mut buffer = vec![0u8; 1024 * 1024];
        let mut loaded = 0;
        let mut last_report = std::time::Instant::now();
        notify(app, item, "downloading", 0, total);
        loop {
            let count = response
                .read(&mut buffer)
                .map_err(|_| "Download interrupted. Please retry.")?;
            if count == 0 {
                break;
            }
            loaded += count as u64;
            if loaded > total {
                return Err("Encrypted file exceeds its expected size".into());
            }
            // Copy server ciphertext exactly. There is no client-side encryption or key on disk.
            output.write_all(&buffer[..count]).map_err(failure)?;
            if last_report.elapsed().as_millis() >= 100 || loaded == total {
                notify(app, item, "downloading", loaded, total);
                last_report = std::time::Instant::now();
            }
        }
        if loaded != total {
            return Err("Download ended before the file was complete".into());
        }
        output.sync_all().map_err(failure)?;
        fs::rename(&partial, &path).map_err(failure)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(partial);
    }
    result?;
    trim_cache(core, &path);
    Ok(path)
}

fn unlock_cache(path: &Path, lease: &Value, target: &Path) -> Result<Option<String>, String> {
    let mut input = File::open(path).map_err(failure)?;
    let mut header = [0u8; 16];
    input.read_exact(&mut header).map_err(failure)?;
    if &header[..8] != b"IMCACHE3" {
        return Err("Unsupported cached archive. Clear the cache and download again".into());
    }
    let expected = u64::from_le_bytes(header[8..16].try_into().unwrap());
    if expected == 0 || expected > 512 * 1024 * 1024 {
        return Err("Invalid encrypted archive size".into());
    }
    let cipher = cipher(lease)?;
    let mut output = File::create(target).map_err(failure)?;
    let mut loaded = 0u64;
    let mut index = 0u64;
    while loaded < expected {
        let mut length = [0u8; 4];
        input
            .read_exact(&mut length)
            .map_err(|_| "Cached download is incomplete")?;
        let count = u32::from_le_bytes(length) as usize;
        let chunk_size = (expected - loaded).min(1024 * 1024) as usize;
        if count != chunk_size + 16 {
            return Err("Invalid cache chunk length".into());
        }
        let mut nonce = [0u8; 12];
        input.read_exact(&mut nonce).map_err(failure)?;
        let mut bytes = vec![0u8; count];
        input.read_exact(&mut bytes).map_err(failure)?;
        let mut aad = header.to_vec();
        aad.extend_from_slice(&index.to_le_bytes());
        let clear = cipher
            .decrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: &bytes,
                    aad: &aad,
                },
            )
            .map_err(|_| "Cached archive authentication failed. Clear the cache and retry")?;
        loaded += clear.len() as u64;
        index += 1;
        output.write_all(&clear).map_err(failure)?;
    }
    let mut extra = [0u8; 1];
    if input.read(&mut extra).map_err(failure)? != 0 {
        return Err("Unexpected data in cache".into());
    }
    output.sync_all().map_err(failure)?;
    Ok(lease["password"].as_str().map(String::from))
}

fn plain_zip(protected: &Path, plain: &Path, password: Option<&str>) -> Result<(), String> {
    let mut archive =
        zip::ZipArchive::new(File::open(protected).map_err(failure)?).map_err(failure)?;
    if archive.len() > 50_000 {
        return Err("Archive has too many entries".into());
    }
    let mut budget = MAX_EXPANDED;
    if let Some(password) = password.filter(|p| !p.is_empty()) {
        if archive.len() == 1 {
            let mut entry = archive
                .by_index_decrypt(0, password.as_bytes())
                .map_err(|_| "Could not unlock this asset. Refresh its license and retry.")?;
            let mut output = File::create(plain).map_err(failure)?;
            let size = entry.size();
            checked_copy(&mut entry, &mut output, size, &mut budget)?;
            output.sync_all().map_err(failure)?;
            zip::ZipArchive::new(File::open(plain).map_err(failure)?)
                .map_err(|_| "Asset does not contain a valid ZIP")?;
        } else {
            // Bundles contain several independently watermarked asset ZIPs plus a readme.
            let mut output = zip::ZipWriter::new(File::create(plain).map_err(failure)?);
            for index in 0..archive.len() {
                let mut entry = archive
                    .by_index_decrypt(index, password.as_bytes())
                    .map_err(|_| "Could not unlock bundle")?;
                let name = entry.name().map_err(failure)?.into_owned();
                projects::safe_relative(&name)?;
                if entry.is_dir() {
                    continue;
                }
                output
                    .start_file(
                        name,
                        zip::write::SimpleFileOptions::default()
                            .compression_method(zip::CompressionMethod::Stored),
                    )
                    .map_err(failure)?;
                let size = entry.size();
                checked_copy(&mut entry, &mut output, size, &mut budget)?;
            }
            output.finish().map_err(failure)?;
        }
    } else {
        fs::copy(protected, plain).map_err(failure)?;
    }
    Ok(())
}

fn copy_export(
    source: &Path,
    destination: &Path,
    mut report: impl FnMut(u64, u64),
) -> Result<(), String> {
    let mut input = File::open(source).map_err(failure)?;
    let total = input.metadata().map_err(failure)?.len();
    if !destination
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("zip"))
        || projects::is_link(destination)
    {
        return Err("Choose a regular ZIP file.".into());
    }
    let mut output = File::create_new(destination)
        .map_err(|_| "Choose a new ZIP filename. Existing files will not be overwritten.")?;
    let result = (|| {
        let mut buffer = vec![0u8; 1024 * 1024];
        let mut loaded = 0u64;
        let mut tick = std::time::Instant::now();
        report(0, total);
        loop {
            let count = input.read(&mut buffer).map_err(failure)?;
            if count == 0 {
                break;
            }
            output.write_all(&buffer[..count]).map_err(failure)?;
            loaded += count as u64;
            if tick.elapsed().as_millis() >= 100 || loaded == total {
                report(loaded, total);
                tick = std::time::Instant::now();
            }
        }
        output.sync_all().map_err(failure)?;
        Ok(())
    })();
    drop(output);
    if result.is_err() {
        let _ = fs::remove_file(destination);
    }
    result
}

fn flatten_bundle(input: &Path, output: &Path, work: &Path, depth: u8) -> Result<(), String> {
    if depth > 3 {
        return Err("Too many nested archives".into());
    }
    let mut source = zip::ZipArchive::new(File::open(input).map_err(failure)?).map_err(failure)?;
    if source.len() > 50_000 {
        return Err("Bundle has too many entries".into());
    }
    let mut nested_budget = MAX_EXPANDED;
    let names = source
        .file_names()
        .collect::<Result<Vec<_>, _>>()
        .map_err(failure)?;
    let has_zips = names
        .iter()
        .any(|name| name.to_ascii_lowercase().ends_with(".zip"));
    let has_assets = names.iter().any(|name| {
        name.to_ascii_lowercase().ends_with(".uasset")
            || name.to_ascii_lowercase().ends_with(".umap")
    });
    drop(names);
    if !has_zips || has_assets {
        fs::copy(input, output).map_err(failure)?;
        return Ok(());
    }
    let mut result = zip::ZipWriter::new(File::create(output).map_err(failure)?);
    let mut expanded = MAX_EXPANDED;
    let mut children = 0usize;
    for index in 0..source.len() {
        let mut entry = source.by_index(index).map_err(failure)?;
        if !entry
            .name()
            .map_err(failure)?
            .to_ascii_lowercase()
            .ends_with(".zip")
        {
            continue;
        }
        let nested = work.join(format!("nested-{depth}-{index}.zip"));
        if entry.size() > MAX_EXPANDED {
            return Err("Nested archive is too large".into());
        }
        let size = entry.size();
        checked_copy(
            &mut entry,
            &mut File::create_new(&nested).map_err(failure)?,
            size,
            &mut nested_budget,
        )?;
        let flat = work.join(format!("flat-{depth}-{index}.zip"));
        flatten_bundle(&nested, &flat, work, depth + 1)?;
        let mut nested_zip =
            zip::ZipArchive::new(File::open(&flat).map_err(failure)?).map_err(failure)?;
        for child in 0..nested_zip.len() {
            let mut entry = nested_zip.by_index(child).map_err(failure)?;
            if entry.is_dir() {
                continue;
            }
            children += 1;
            if children > 50_000 {
                return Err("Too many bundle files".into());
            }
            let name = entry.name().map_err(failure)?.into_owned();
            projects::safe_relative(&name)?;
            result
                .start_file(
                    name,
                    zip::write::SimpleFileOptions::default()
                        .compression_method(zip::CompressionMethod::Stored),
                )
                .map_err(failure)?;
            let size = entry.size();
            checked_copy(&mut entry, &mut result, size, &mut expanded)?;
        }
        let _ = fs::remove_file(nested);
        let _ = fs::remove_file(flat);
    }
    result.finish().map_err(failure)?;
    Ok(())
}

struct InstallReceipt {
    message: String,
    files: Vec<String>,
}

fn install(
    archive: &Path,
    root: &Path,
    project: &str,
    stage: &Path,
    mut report: impl FnMut(u64, u64),
) -> Result<InstallReceipt, String> {
    let available = projects::discover(root);
    let selected = available
        .iter()
        .find(|p| p.id == project)
        .ok_or("Select a project from your UEFN projects folder.")?;
    let (destination, _) = projects::destination(Path::new(&selected.id))?;
    let canonical_root = root.canonicalize().map_err(failure)?;
    let selected_root = Path::new(&selected.id);
    if !selected_root
        .canonicalize()
        .map_err(failure)?
        .starts_with(&canonical_root)
        || destination
            .ancestors()
            .take_while(|p| *p != selected_root)
            .any(projects::is_link)
        || !destination
            .canonicalize()
            .map_err(failure)?
            .starts_with(selected_root.canonicalize().map_err(failure)?)
    {
        return Err("Project destination is outside this island or uses a junction.".into());
    }
    if !destination
        .canonicalize()
        .map_err(failure)?
        .starts_with(&canonical_root)
    {
        return Err("Project folder points outside your selected projects folder.".into());
    }
    let mut zip = zip::ZipArchive::new(File::open(archive).map_err(failure)?).map_err(failure)?;
    if zip.len() > 50_000 {
        return Err("Archive has too many entries".into());
    }
    let has_content_root = zip.file_names().filter_map(Result::ok).any(|name| {
        name.replace('\\', "/")
            .split('/')
            .any(|part| part.eq_ignore_ascii_case("Content"))
    });
    let mut plans = Vec::new();
    let mut names = std::collections::HashSet::new();
    let mut total = 0u64;
    for i in 0..zip.len() {
        let entry = zip.by_index(i).map_err(failure)?;
        if entry.is_dir() {
            continue;
        }
        if entry
            .unix_mode()
            .is_some_and(|mode| mode & 0o170000 == 0o120000)
        {
            return Err("Archive contains a symbolic link".into());
        }
        total = total.checked_add(entry.size()).ok_or("Archive too large")?;
        if total > MAX_EXPANDED {
            return Err("Expanded archive exceeds 2 GiB".into());
        }
        let relative = projects::safe_relative(&entry.name().map_err(failure)?)?;
        let parts: Vec<_> = relative.iter().collect();
        if has_content_root
            && !parts
                .iter()
                .any(|part| part.to_string_lossy().eq_ignore_ascii_case("Content"))
        {
            continue;
        }
        // Old and new archive roots are stripped at Content; raw asset trees stay relative.
        let relative: PathBuf = if let Some(index) = parts
            .iter()
            .position(|part| part.to_string_lossy().eq_ignore_ascii_case("Content"))
        {
            parts[index + 1..].iter().collect()
        } else {
            relative
        };
        if relative.as_os_str().is_empty() {
            continue;
        }
        let target = destination.join(&relative);
        let mut ancestor = Some(target.as_path());
        while let Some(path) = ancestor {
            if projects::is_link(path) {
                return Err("Project contains a link or junction in the install path".into());
            }
            if path == destination {
                break;
            }
            ancestor = path.parent();
        }
        if target.exists() {
            return Err(format!("{} already exists. Installation stopped to protect your project. Remove or rename the existing asset before retrying.", relative.display()));
        }
        if !names.insert(relative.to_string_lossy().to_lowercase()) {
            return Err("Archive contains conflicting file paths".into());
        }
        plans.push((i, relative));
    }
    if plans.is_empty() {
        return Err("No asset files were found to install in this archive.".into());
    }
    report(0, plans.len() as u64);
    // Extract and authenticate every entry before modifying the project.
    for (index, relative) in &plans {
        let target = stage.join(relative);
        fs::create_dir_all(target.parent().unwrap()).map_err(failure)?;
        let mut entry = zip.by_index(*index).map_err(failure)?;
        let mut output = File::create_new(target).map_err(failure)?;
        let size = entry.size();
        checked_copy(&mut entry, &mut output, size, &mut total)?;
    }
    let mut installed = Vec::new();
    for (_, relative) in &plans {
        let target = destination.join(relative);
        let result = (|| {
            fs::create_dir_all(target.parent().unwrap()).map_err(failure)?;
            let mut output = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&target)
                .map_err(failure)?;
            installed.push(target.clone());
            std::io::copy(
                &mut File::open(stage.join(relative)).map_err(failure)?,
                &mut output,
            )
            .map_err(failure)?;
            Ok::<(), String>(())
        })();
        if let Err(error) = result {
            for file in installed {
                let _ = fs::remove_file(file);
            }
            return Err(error);
        }
        report(installed.len() as u64, plans.len() as u64);
    }
    let message = format!(
        "Installed {} files into {}",
        plans.len(),
        projects::display_path(&destination)
    );
    let prefix = destination
        .strip_prefix(Path::new(project))
        .map_err(failure)?;
    Ok(InstallReceipt {
        message,
        files: plans
            .iter()
            .map(|(_, relative)| prefix.join(relative).to_string_lossy().into_owned())
            .collect(),
    })
}

#[tauri::command]
pub async fn asset_action(
    app: tauri::AppHandle,
    core: tauri::State<'_, Shared>,
    item_id: String,
    action: String,
    project: Option<String>,
) -> Result<String, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        {
            let mut busy = core.busy.lock().unwrap();
            if *busy {
                return Err("Another download is already running.".into());
            }
            *busy = true;
        }
        let result = (|| {
            if !crate::valid_item(&item_id) {return Err("Invalid item".into())}
            notify(&app, &item_id, "verifying", 0, 0);
            let lease = core.lease(&item_id)?;
            let export = if action == "export" {
                notify(&app, &item_id, "picking", 0, 0);
                let Some(path) = rfd::FileDialog::new()
                    .set_title("Save watermarked ZIP")
                    .set_file_name(format!("{}.zip", item_id.replace(['/', '\\', ':'], "_")))
                    .add_filter("ZIP archive", &["zip"])
                    .save_file()
                else {
                    return Ok("Export cancelled".into());
                };
                Some(path)
            } else if action == "install" {
                None
            } else {
                return Err("Invalid asset action".into());
            };
            let path = fetch_cache(&core, &item_id, &lease, &app)?;
            // Recheck after a long download; an expired lease cannot unlock even cached bytes.
            let lease = core.lease(&item_id)?;
            if path!=cache_path(&core,&lease,&item_id){return Err("License or version changed. Please retry.".into());}
            if lease["expiresAt"].as_u64().unwrap_or(0) <= now() {
                return Err("Your license needs a new online check.".into());
            }
            notify(&app, &item_id, "unlocking", 0, 0);
            let work = core.dir.join("work").join(crate::random_hex());
            let parent=work.parent().unwrap();
            fs::create_dir_all(parent).map_err(failure)?;
            if projects::is_link(parent){return Err("Unsafe temporary folder".into())}
            fs::create_dir(&work).map_err(failure)?;
            let result = (|| {
                let protected = work.join("protected.zip");
                let password = unlock_cache(&path, &lease, &protected)?;
                let plain = work.join("asset.zip");
                plain_zip(&protected, &plain, password.as_deref())?;
                if let Some(destination) = export {
                    copy_export(&plain, &destination, |loaded, total| {
                        notify(&app, &item_id, "exporting", loaded, total)
                    })?;
                    Ok(format!("Saved {}", projects::display_path(&destination)))
                } else {
                    let root = core
                        .saved
                        .lock()
                        .unwrap()
                        .project_root
                        .clone()
                        .ok_or("Locate your UEFN projects folder first.")?;
                    notify(&app, &item_id, "installing", 0, 0);
                    let install_zip = work.join("install.zip");
                    flatten_bundle(&plain, &install_zip, &work, 0)?;
                    let project = project.as_deref().ok_or("Choose a project")?;
                    let receipt = install(
                        &install_zip,
                        &root,
                        project,
                        &work.join("staging"),
                        |loaded, total| notify(&app, &item_id, "installing", loaded, total),
                    )?;
                    {
                        let mut saved = core.saved.lock().unwrap();
                        let records = saved.project_assets.entry(project.to_string()).or_default();
                        let mut files = receipt.files;
                        if let Some(previous) = records.iter().find(|entry| entry.item_id == item_id) { files.extend(previous.files.iter().cloned()); }
                        files.sort(); files.dedup();
                        records.retain(|entry| entry.item_id != item_id);
                        records.push(projects::InstalledAsset { item_id: item_id.clone(), title: lease["title"].as_str().unwrap_or(&item_id).to_string(), version: lease["version"].as_str().unwrap_or("original").to_string(), installed_at: now(), files });
                    }
                    let mut message = receipt.message;
                    if core.persist().is_err() { message.push_str(". Install history could not be saved; keep the launcher open and try refreshing."); }
                    Ok(message)
                }
            })();
            let _ = fs::remove_dir_all(work);
            result
        })();
        *core.busy.lock().unwrap() = false;
        result
    })
    .await
    .map_err(|_| "Download task failed".to_string())?
}

#[tauri::command]
pub async fn clear_cache(core: tauri::State<'_, Shared>) -> Result<(), String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let busy = core.busy.lock().unwrap();
        if *busy {
            return Err("Wait for the current download to finish.".into());
        }
        let cache = core.dir.join("cache-v3");
        if cache.exists() {
            fs::remove_dir_all(cache).map_err(failure)?;
        }
        Ok(())
    })
    .await
    .map_err(|_| "Cache cleanup failed".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    fn workspace() -> PathBuf {
        let path = std::env::temp_dir().join(format!("im-download-tests-{}", crate::random_hex()));
        fs::create_dir_all(&path).unwrap();
        path
    }
    fn asset_zip(path: &Path) {
        let mut zip = zip::ZipWriter::new(File::create(path).unwrap());
        zip.start_file(
            "Map/Content/Assets/Watermarked.uasset",
            zip::write::SimpleFileOptions::default(),
        )
        .unwrap();
        zip.write_all(b"watermark-payload-preserved").unwrap();
        zip.finish().unwrap();
    }
    #[test]
    fn removes_password_wrapper_and_preserves_watermarked_zip() {
        let work = workspace();
        let plain = work.join("original.zip");
        asset_zip(&plain);
        let mut wrapper = zip::ZipWriter::new(File::create(work.join("protected.zip")).unwrap());
        wrapper
            .start_file(
                "asset.zip",
                zip::write::SimpleFileOptions::default()
                    .with_aes_encryption(zip::AesMode::Aes256, "test-only-password"),
            )
            .unwrap();
        wrapper.write_all(&fs::read(&plain).unwrap()).unwrap();
        wrapper.finish().unwrap();
        plain_zip(
            &work.join("protected.zip"),
            &work.join("export.zip"),
            Some("test-only-password"),
        )
        .unwrap();
        assert_eq!(
            fs::read(plain).unwrap(),
            fs::read(work.join("export.zip")).unwrap()
        );
        assert!(plain_zip(
            &work.join("protected.zip"),
            &work.join("wrong.zip"),
            Some("incorrect")
        )
        .is_err());
        fs::remove_dir_all(work).unwrap();
    }
    #[test]
    fn project_install_preserves_watermark_and_refuses_overwrite() {
        let work = workspace();
        let root = work.join("projects");
        let project = root.join("Map");
        fs::create_dir_all(project.join("Content")).unwrap();
        fs::write(project.join("Map.uefnproject"), b"{}").unwrap();
        let zip = work.join("asset.zip");
        asset_zip(&zip);
        let mut stages = Vec::new();
        let receipt = install(
            &zip,
            &root,
            &project.to_string_lossy(),
            &work.join("stage"),
            |done, total| stages.push((done, total)),
        )
        .unwrap();
        assert_eq!(
            receipt.files.iter().map(PathBuf::from).collect::<Vec<_>>(),
            vec![PathBuf::from("Content/Assets/Watermarked.uasset")]
        );
        assert_eq!(stages.last(), Some(&(1, 1)));
        let target = project.join("Content/Assets/Watermarked.uasset");
        assert_eq!(fs::read(&target).unwrap(), b"watermark-payload-preserved");
        assert!(install(
            &zip,
            &root,
            &project.to_string_lossy(),
            &work.join("other-stage"),
            |_, _| {},
        )
        .is_err());
        assert_eq!(fs::read(target).unwrap(), b"watermark-payload-preserved");
        fs::create_dir_all(project.join("Plugins/Map/Content")).unwrap();
        let legacy = install(
            &zip,
            &root,
            &project.to_string_lossy(),
            &work.join("legacy-stage"),
            |_, _| {},
        )
        .unwrap();
        assert_eq!(
            legacy.files.iter().map(PathBuf::from).collect::<Vec<_>>(),
            vec![PathBuf::from(
                "Plugins/Map/Content/Assets/Watermarked.uasset"
            )]
        );
        assert_eq!(
            fs::read(project.join("Plugins/Map/Content/Assets/Watermarked.uasset")).unwrap(),
            b"watermark-payload-preserved"
        );
        fs::remove_dir_all(work).unwrap();
    }
    #[test]
    fn restrict_download_origin_and_redact_secrets() {
        for (s, allowed) in [
            ("https://bucket.s3.us-west-001.backblazeb2.com/object", true),
            ("https://s3.example.backblazeb2.com.other.test/", false),
            ("http://s3.us-west-001.backblazeb2.com/", false),
            ("https://localhost/", false),
        ] {
            assert_eq!(
                trusted_object_url(&reqwest::Url::parse(s).unwrap()),
                allowed
            );
        }
        let mut value = json!({"items":[{"token":"a","grant":"b","title":"kept","password":"x","cacheKey":"key"}]});
        redact_passwords(&mut value);
        assert_eq!(value, json!({"items":[{"title":"kept"}]}));
    }
    #[test]
    fn enforce_actual_bytes_and_total() {
        let mut budget = 3;
        let mut out = Vec::new();
        checked_copy(&b"ab"[..], &mut out, 2, &mut budget).unwrap();
        assert!(checked_copy(&b"ab"[..], &mut out, 2, &mut budget).is_err());
        assert!(checked_copy(&b"ab"[..], &mut out, 1, &mut budget).is_err());
    }
    #[test]
    fn export_never_overwrites_or_writes_a_non_zip() {
        let work = workspace();
        let source = work.join("source.zip");
        let existing = work.join("existing.zip");
        fs::write(&source, b"download").unwrap();
        fs::write(&existing, b"keep").unwrap();
        assert!(copy_export(&source, &existing, |_, _| {}).is_err());
        assert_eq!(fs::read(existing).unwrap(), b"keep");
        assert!(copy_export(&source, &work.join("other.txt"), |_, _| {}).is_err());
        fs::remove_dir_all(work).unwrap();
    }
    #[test]
    fn export_reports_actual_byte_progress() {
        let work = workspace();
        let source = work.join("source.zip");
        fs::write(&source, vec![7u8; 2 * 1024 * 1024 + 17]).unwrap();
        let mut reports = Vec::new();
        copy_export(&source, &work.join("saved.zip"), |loaded, total| {
            reports.push((loaded, total))
        })
        .unwrap();
        assert_eq!(reports.first(), Some(&(0, 2 * 1024 * 1024 + 17)));
        assert_eq!(
            reports.last(),
            Some(&(2 * 1024 * 1024 + 17, 2 * 1024 * 1024 + 17))
        );
        assert_eq!(
            fs::read(source).unwrap(),
            fs::read(work.join("saved.zip")).unwrap()
        );
        fs::remove_dir_all(work).unwrap();
    }
    #[test]
    fn cache_detects_tampering_truncation_and_wrong_license() {
        let work = workspace();
        let path = work.join("sample.imcache");
        let lease = json!({"userId":"alice","licenseId":"license-a","cacheKey":"11".repeat(32)});
        // Generated by the actual TypeScript server encryptor, not Rust encryption.
        let mut cache = hex::decode(include_str!("test-cache-v3.hex").trim()).unwrap();
        fs::write(&path, &cache).unwrap();
        unlock_cache(&path, &lease, &work.join("unlocked")).unwrap();
        assert_eq!(fs::read(work.join("unlocked")).unwrap(), b"hello");
        let mut wrong = lease.clone();
        wrong["cacheKey"] = json!("22".repeat(32));
        assert!(unlock_cache(&path, &wrong, &work.join("wrong")).is_err());
        let last = cache.len() - 1;
        cache[last] ^= 1;
        fs::write(&path, &cache).unwrap();
        assert!(unlock_cache(&path, &lease, &work.join("tampered")).is_err());
        cache.truncate(cache.len() - 3);
        fs::write(&path, &cache).unwrap();
        assert!(unlock_cache(&path, &lease, &work.join("truncated")).is_err());
        fs::remove_dir_all(work).unwrap();
    }
}
