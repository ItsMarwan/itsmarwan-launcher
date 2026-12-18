use crate::Shared;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::os::windows::fs::MetadataExt;
use std::{
    fs,
    path::{Path, PathBuf},
};

pub fn is_link(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .is_ok_and(|m| m.file_type().is_symlink() || m.file_attributes() & 0x400 != 0)
}

/// Keep extended-length paths for file operations, but show ordinary Windows paths in the UI.
pub fn display_path(path: &Path) -> String {
    let text = path.to_string_lossy();
    if let Some(unc) = text.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{}", unc)
    } else {
        text.strip_prefix(r"\\?\").unwrap_or(&text).to_string()
    }
}

#[derive(Serialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub layout: String,
    pub destination: String,
    pub location: String,
    pub image: Option<String>,
    #[serde(rename = "lastUsed")]
    pub last_used: u64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledAsset {
    pub item_id: String,
    pub title: String,
    pub version: String,
    pub installed_at: u64,
    pub files: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledAssetSummary {
    pub item_id: String,
    pub title: String,
    pub version: String,
    pub installed_at: u64,
    pub file_count: usize,
    pub missing_files: usize,
}

fn installed_summaries(project: &Path, records: &[InstalledAsset]) -> Vec<InstalledAssetSummary> {
    let Ok(root) = project.canonicalize() else {
        return Vec::new();
    };
    let mut result = Vec::new();
    for record in records {
        let count = record
            .files
            .iter()
            .filter(|file| {
                let Ok(relative) = safe_relative(file) else {
                    return false;
                };
                let Ok(path) = project.join(relative).canonicalize() else {
                    return false;
                };
                path.starts_with(&root) && path.is_file()
            })
            .count();
        if count > 0 {
            result.push(InstalledAssetSummary {
                item_id: record.item_id.clone(),
                title: record.title.clone(),
                version: record.version.clone(),
                installed_at: record.installed_at,
                file_count: count,
                missing_files: record.files.len() - count,
            });
        }
    }
    result.sort_by(|a, b| b.installed_at.cmp(&a.installed_at));
    result
}

#[tauri::command]
pub async fn project_assets(
    core: tauri::State<'_, Shared>,
    project: String,
) -> Result<Vec<InstalledAssetSummary>, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (root, records) = {
            let saved = core.saved.lock().unwrap();
            (
                saved
                    .project_root
                    .clone()
                    .ok_or("Link your projects folder first")?,
                saved
                    .project_assets
                    .get(&project)
                    .cloned()
                    .unwrap_or_default(),
            )
        };
        if !discover(&root).iter().any(|entry| entry.id == project) {
            return Err("Choose a detected UEFN project".into());
        }
        Ok(installed_summaries(Path::new(&project), &records))
    })
    .await
    .map_err(|_| "Could not read installed assets".to_string())?
}

fn project_details(path: &Path) -> (String, Option<String>) {
    let descriptor = entries(path)
        .into_iter()
        .find(|file| file.extension().is_some_and(|ext| ext == "uefnproject"));
    let metadata = descriptor
        .as_ref()
        .and_then(|file| {
            if file.metadata().ok()?.len() > 1024 * 1024 {
                return None;
            }
            serde_json::from_slice::<serde_json::Value>(&fs::read(file).ok()?).ok()
        })
        .unwrap_or_default();
    let name = metadata["title"]
        .as_str()
        .filter(|name| !name.trim().is_empty())
        .map(String::from)
        .unwrap_or_else(|| {
            path.file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned()
        });
    let mut candidates = Vec::new();
    if let Some(image) = metadata["thumbnail"].as_str() {
        if let Ok(relative) = safe_relative(image) {
            candidates.push(path.join(relative));
        }
    }
    for file in [
        "ProjectThumbnail.png",
        "ProjectThumbnail.jpg",
        "thumbnail.png",
        "thumbnail.jpg",
        "Saved/AutoScreenshot.png",
    ] {
        candidates.push(path.join(file));
    }
    let image = candidates.into_iter().find_map(|file| {
        // Canonical containment and a small cap prevent arbitrary file reads and huge IPC payloads.
        let canonical = file.canonicalize().ok()?;
        if !canonical.starts_with(path.canonicalize().ok()?) || is_link(&file) {
            return None;
        }
        let size = canonical.metadata().ok()?.len();
        if size == 0 || size > 2 * 1024 * 1024 {
            return None;
        }
        let bytes = fs::read(canonical).ok()?;
        let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            "image/png"
        } else if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
            "image/jpeg"
        } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
            "image/webp"
        } else {
            return None;
        };
        Some(format!(
            "data:{mime};base64,{}",
            base64::engine::general_purpose::STANDARD.encode(bytes)
        ))
    });
    (name, image)
}

fn entries(path: &Path) -> Vec<PathBuf> {
    fs::read_dir(path)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| !is_link(path))
        .collect()
}
pub fn destination(project: &Path) -> Result<(PathBuf, String), String> {
    if !entries(project)
        .iter()
        .any(|p| p.extension().is_some_and(|e| e == "uefnproject"))
    {
        return Err("This folder is not a UEFN project.".into());
    }
    let project_name = entries(project)
        .into_iter()
        .find(|p| p.extension().is_some_and(|e| e == "uefnproject"))
        .and_then(|p| p.file_stem().map(|s| s.to_string_lossy().into_owned()))
        .ok_or("Project name missing")?;
    let exact = project.join("Plugins").join(&project_name).join("Content");
    if exact.is_dir() {
        return Ok((exact, "Legacy plugin Content".into()));
    }
    let plugin_contents: Vec<_> = entries(&project.join("Plugins"))
        .into_iter()
        .filter(|p| {
            p.is_dir()
                && p.join("Content").is_dir()
                && entries(p)
                    .iter()
                    .any(|f| f.extension().is_some_and(|e| e == "uplugin"))
        })
        .collect();
    if plugin_contents.len() == 1 && !project.join("Content").is_dir() {
        return Ok((
            plugin_contents[0].join("Content"),
            "Legacy plugin Content".into(),
        ));
    }
    if project.join("Content").is_dir() {
        return Ok((project.join("Content"), "Project Content".into()));
    }
    Err("Could not identify this project's Content folder. Open it in UEFN first.".into())
}
pub fn discover(root: &Path) -> Vec<Project> {
    let mut candidates = vec![root.to_path_buf()];
    candidates.extend(entries(root).into_iter().filter(|p| p.is_dir()));
    let mut projects = Vec::new();
    for path in candidates {
        if let Ok((target, layout)) = destination(&path) {
            let (name, image) = project_details(&path);
            projects.push(Project {
                id: path.to_string_lossy().into_owned(),
                name,
                layout,
                destination: display_path(&target),
                location: display_path(&path),
                image,
                last_used: entries(&path)
                    .into_iter()
                    .filter(|file| file.extension().is_some_and(|ext| ext == "uefnproject"))
                    .chain([path.join("Saved"), path.clone()])
                    .filter_map(|file| {
                        file.metadata()
                            .ok()?
                            .modified()
                            .ok()?
                            .duration_since(std::time::UNIX_EPOCH)
                            .ok()
                            .map(|time| time.as_millis() as u64)
                    })
                    .max()
                    .unwrap_or(0),
            });
        }
    }
    projects.sort_by(|a, b| {
        b.last_used
            .cmp(&a.last_used)
            .then_with(|| a.name.cmp(&b.name))
    });
    projects
}
#[tauri::command]
pub async fn choose_projects(core: tauri::State<'_, Shared>) -> Result<Option<String>, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = rfd::FileDialog::new()
            .set_title("Locate the folder containing your UEFN projects")
            .pick_folder()
        else {
            return Ok(None);
        };
        let path = path.canonicalize().map_err(|_| "Cannot read that folder")?;
        {
            let mut saved = core.saved.lock().unwrap();
            saved.project_root = Some(path.clone());
            saved.folder_prompted = true;
        }
        core.persist()?;
        Ok(Some(display_path(&path)))
    })
    .await
    .map_err(|_| "Folder selection failed".to_string())?
}
#[tauri::command]
pub fn skip_projects(core: tauri::State<'_, Shared>) -> Result<(), String> {
    core.saved.lock().unwrap().folder_prompted = true;
    core.persist()
}
#[tauri::command]
pub fn list_projects(core: tauri::State<'_, Shared>) -> Vec<Project> {
    let (root, usage) = {
        let saved = core.saved.lock().unwrap();
        (saved.project_root.clone(), saved.project_usage.clone())
    };
    let mut projects = root.as_ref().map(|root| discover(root)).unwrap_or_default();
    for project in &mut projects {
        project.last_used = project.last_used.max(*usage.get(&project.id).unwrap_or(&0));
    }
    projects.sort_by(|a, b| {
        b.last_used
            .cmp(&a.last_used)
            .then_with(|| a.name.cmp(&b.name))
    });
    projects
}

#[tauri::command]
pub fn record_project_use(core: tauri::State<'_, Shared>, project: String) -> Result<(), String> {
    // Only detected projects from the linked root may be recorded.
    if !list_projects(core.clone())
        .iter()
        .any(|entry| entry.id == project)
    {
        return Err("Choose a detected UEFN project".into());
    }
    core.saved
        .lock()
        .unwrap()
        .project_usage
        .insert(project, crate::now());
    core.persist()
}

pub fn safe_relative(name: &str) -> Result<PathBuf, String> {
    let normalized = name.replace('\\', "/");
    if normalized.starts_with('/')
        || normalized.split('/').any(|p| {
            p == ".." || p.contains(':') || p.ends_with('.') || p.ends_with(' ') || p.contains('\0')
        })
    {
        return Err("Archive contains an unsafe path.".into());
    }
    for part in normalized.split('/').filter(|part| !part.is_empty()) {
        if part.chars().any(|c| c < ' ' || "<>\"|?*".contains(c)) {
            return Err("Invalid Windows file name in archive".into());
        }
        let stem = part
            .split('.')
            .next()
            .unwrap_or("")
            .trim_end()
            .to_ascii_uppercase();
        if matches!(
            stem.as_str(),
            "CON"
                | "PRN"
                | "AUX"
                | "NUL"
                | "CONIN$"
                | "CONOUT$"
                | "COM¹"
                | "COM²"
                | "COM³"
                | "LPT¹"
                | "LPT²"
                | "LPT³"
        ) || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && matches!(stem.as_bytes()[3], b'1'..=b'9'))
        {
            return Err("Reserved Windows file name in archive".into());
        }
    }
    let path = PathBuf::from(normalized);
    if path.components().any(|p| {
        !matches!(
            p,
            std::path::Component::Normal(_) | std::path::Component::CurDir
        )
    }) {
        return Err("Unsafe archive entry".into());
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn installed_history_checks_files_and_cannot_escape_project() {
        let temp = std::env::temp_dir().join(format!("im-installed-test-{}", crate::random_hex()));
        let project = temp.join("Map");
        fs::create_dir_all(project.join("Content/Assets")).unwrap();
        fs::write(
            project.join("Content/Assets/Watermarked.uasset"),
            b"installed asset",
        )
        .unwrap();
        fs::write(temp.join("outside.uasset"), b"not in project").unwrap();
        let records = vec![InstalledAsset {
            item_id: "asset".into(),
            title: "My asset".into(),
            version: "2".into(),
            installed_at: 1234,
            files: vec![
                "Content/Assets/Watermarked.uasset".into(),
                "Content/Assets/Deleted.uasset".into(),
                "../outside.uasset".into(),
            ],
        }];
        let encoded = serde_json::to_vec(&records).unwrap();
        let restored: Vec<InstalledAsset> = serde_json::from_slice(&encoded).unwrap();
        let summaries = installed_summaries(&project, &restored);
        assert_eq!(summaries.len(), 1);
        assert_eq!(summaries[0].title, "My asset");
        assert_eq!(summaries[0].version, "2");
        assert_eq!(summaries[0].file_count, 1);
        assert_eq!(summaries[0].missing_files, 2);
        fs::remove_file(project.join("Content/Assets/Watermarked.uasset")).unwrap();
        assert!(installed_summaries(&project, &restored).is_empty());
        fs::remove_dir_all(temp).unwrap();
    }
    #[test]
    fn displays_normal_drive_and_unc_paths() {
        assert_eq!(
            display_path(Path::new(r"\\?\E:\UEFNprojects\testisland\Content")),
            r"E:\UEFNprojects\testisland\Content"
        );
        assert_eq!(
            display_path(Path::new(r"\\?\UNC\server\maps\Content")),
            r"\\server\maps\Content"
        );
        assert_eq!(
            display_path(Path::new(r"E:\Maps\Content")),
            r"E:\Maps\Content"
        );
    }
    #[test]
    fn rejects_zip_paths_that_escape_project() {
        for input in [
            "../asset",
            "C:/asset",
            "a/../../b",
            "a\\..\\b",
            "/outside",
            "asset:stream",
        ] {
            assert!(safe_relative(input).is_err(), "{input}");
        }
        assert_eq!(
            safe_relative("Folder/asset.uasset").unwrap(),
            PathBuf::from("Folder/asset.uasset")
        );
    }
    #[test]
    fn detects_both_project_layouts() {
        let temp = std::env::temp_dir().join(format!("im-project-test-{}", crate::random_hex()));
        fs::create_dir_all(temp.join("Content")).unwrap();
        fs::write(temp.join("Map.uefnproject"), b"{}").unwrap();
        assert_eq!(destination(&temp).unwrap().0, temp.join("Content"));
        fs::create_dir_all(temp.join("Plugins/Map/Content")).unwrap();
        assert_eq!(
            destination(&temp).unwrap().0,
            temp.join("Plugins/Map/Content")
        );
        fs::remove_dir_all(temp).unwrap();
    }
    #[test]
    fn discovers_names_locations_and_safe_project_images() {
        let temp = std::env::temp_dir().join(format!("im-project-details-{}", crate::random_hex()));
        let project = temp.join("FolderName");
        fs::create_dir_all(project.join("Content")).unwrap();
        fs::write(
            project.join("Map.uefnproject"),
            br#"{"title":"My island","thumbnail":"../outside.png"}"#,
        )
        .unwrap();
        fs::write(temp.join("outside.png"), b"\x89PNG\r\n\x1a\nfixture").unwrap();
        let found = discover(&temp);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "My island");
        assert_eq!(found[0].location, display_path(&project));
        assert!(found[0].image.is_none());
        fs::write(
            project.join("ProjectThumbnail.png"),
            b"\x89PNG\r\n\x1a\nfixture",
        )
        .unwrap();
        assert!(discover(&temp)[0]
            .image
            .as_ref()
            .unwrap()
            .starts_with("data:image/png;base64,"));
        fs::remove_dir_all(temp).unwrap();
    }
}
