#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod downloads;
mod projects;
mod storage;

use base64::Engine;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Manager};

const API: &str = "https://api.itsmarwan.xyz";
const SITE: &str = "https://store.itsmarwan.xyz";
fn dev_log(message: &str) {
    if cfg!(debug_assertions) {
        eprintln!("[launcher] {message}");
    }
}
fn endpoints() -> Result<(String, String), String> {
    if !cfg!(debug_assertions) {
        return Ok((API.into(), SITE.into()));
    }
    let site = std::env::var("ITSMARWAN_DEV_SITE_URL")
        .unwrap_or_else(|_| "http://localhost:3000".into())
        .trim_end_matches('/')
        .to_string();
    let url = reqwest::Url::parse(&site).map_err(|_| "Invalid ITSMARWAN_DEV_SITE_URL")?;
    if !matches!(url.scheme(), "http" | "https")
        || !matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
        || url.path() != "/"
        || url.query().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("The development site must be a localhost origin.".into());
    }
    Ok((site.clone(), site))
}
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn random_hex() -> String {
    let mut bytes = [0; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}

fn valid_item(item: &str) -> bool {
    !item.is_empty()
        && item.len() <= 128
        && item != "."
        && item != ".."
        && item
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

fn api_path_allowed(path: &str) -> bool {
    let route = path.split('?').next().unwrap_or("");
    path.len() <= 2048
        && path.starts_with("/api/")
        && !path.contains(['#', '\\'])
        && !path.chars().any(char::is_control)
        && !route.contains('%')
        && !route.split('/').any(|part| matches!(part, "." | ".."))
}

fn lease_valid(lease: &Value, saved: &Saved, current_time: u64) -> bool {
    saved.token.is_some()
        && current_time >= saved.last_seen
        && lease["userId"].as_str() == saved.user_id.as_deref()
        && lease["expiresAt"].as_u64().unwrap_or(0) > current_time
        && lease["checkedAt"]
            .as_u64()
            .is_some_and(|checked| checked <= current_time && current_time - checked < 3_600_000)
        && lease["expiresAt"]
            .as_u64()
            .unwrap_or(u64::MAX)
            .saturating_sub(lease["checkedAt"].as_u64().unwrap_or(0))
            <= 3_600_000
}

fn verify_grant(lease: &Value) -> Result<(), String> {
    let decode = |field: &str| {
        base64::engine::general_purpose::URL_SAFE_NO_PAD
            .decode(lease[field].as_str().unwrap_or(""))
            .map_err(|_| "Invalid license grant".to_string())
    };
    let payload = decode("grant")?;
    let signature = ed25519_dalek::Signature::from_slice(&decode("signature")?)
        .map_err(|_| "Invalid license signature")?;
    let public: [u8; 32] = hex::decode(include_str!("verification-key.hex").trim())
        .map_err(|_| "Invalid launcher key")?
        .try_into()
        .map_err(|_| "Invalid launcher key")?;
    let verifier =
        ed25519_dalek::VerifyingKey::from_bytes(&public).map_err(|_| "Invalid launcher key")?;
    verifier.verify_strict(&payload, &signature).map_err(|_| {
        "License signature could not be verified. Update the launcher or reconnect."
    })?;
    let signed: Value = serde_json::from_slice(&payload).map_err(|_| "Invalid signed license")?;
    let fields = signed.as_object().ok_or("Invalid license grant")?;
    // Reject unsigned additions as well as changes to signed fields.
    if fields.contains_key("grant")
        || fields.contains_key("signature")
        || lease.as_object().map(|o| o.len()) != Some(fields.len() + 2)
    {
        return Err("Unexpected license grant fields".into());
    }
    for (key, value) in fields {
        if lease.get(key) != Some(value) {
            return Err("Cached license grant was modified.".into());
        }
    }
    Ok(())
}

#[derive(Default, Serialize, Deserialize, Clone)]
struct Saved {
    token: Option<String>,
    user_id: Option<String>,
    project_root: Option<PathBuf>,
    #[serde(default)]
    project_usage: HashMap<String, u64>,
    #[serde(default)]
    project_assets: HashMap<String, Vec<projects::InstalledAsset>>,
    folder_prompted: bool,
    #[serde(skip)]
    leases: HashMap<String, Value>,
    snapshots: HashMap<String, Value>,
    last_seen: u64,
}
struct Core {
    api_url: String,
    site_url: String,
    saved: Mutex<Saved>,
    dir: PathBuf,
    http: reqwest::blocking::Client,
    busy: Mutex<bool>,
}
type Shared = Arc<Core>;
impl Core {
    fn persist(&self) -> Result<(), String> {
        let mut saved = self.saved.lock().map_err(|_| "Session lock failed")?;
        saved.last_seen = saved.last_seen.max(now());
        storage::save(
            &self.dir.join("session.bin"),
            &serde_json::to_vec(&*saved).map_err(|_| "Could not save session")?,
        )
    }
    fn request(
        &self,
        method: &str,
        path: &str,
        body: Option<Value>,
    ) -> Result<(u16, Value), String> {
        if !api_path_allowed(path) {
            return Err("Invalid API path".into());
        }
        let token = self.saved.lock().unwrap().token.clone();
        let started = std::time::Instant::now();
        let route = path.split('?').next().unwrap_or("/api");
        let action = body
            .as_ref()
            .and_then(|body| body["action"].as_str())
            .filter(|action| matches!(*action, "start" | "exchange" | "authorize"))
            .unwrap_or("");
        dev_log(&format!("request {method} {route} {action}"));
        let mut request = self
            .http
            .request(
                method.parse().map_err(|_| "Invalid request")?,
                format!("{}{path}", self.api_url),
            )
            .timeout(Duration::from_secs(45));
        if let Some(token) =
            token.filter(|_| !matches!(route, "/api/launcher/connect" | "/api/launcher/health"))
        {
            request = request.bearer_auth(token);
        }
        if let Some(body) = body {
            request = request.json(&body);
        }
        let response = request
            .send()
            .map_err(|error| {
                dev_log(&format!("request failed {method} {route}: {}", if error.is_timeout() { "timeout" } else if error.is_connect() { "connection refused or unreachable" } else { "transport failure" }));
                if cfg!(debug_assertions) { "Cannot reach the local website. Check the dev terminal and make sure Next.js is running." } else { "Cannot reach ItsMarwan. Check your connection." }
            })?;
        let status = response.status().as_u16();
        let is_json = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| value.contains("application/json"));
        dev_log(&format!(
            "response {method} {route} status={status} format={} elapsed={}ms",
            if is_json { "json" } else { "non-json" },
            started.elapsed().as_millis()
        ));
        if !is_json {
            return Err(api_response_error(status, path));
        }
        let body = serde_json::from_reader::<_, Value>(std::io::Read::take(
            response,
            16 * 1024 * 1024,
        ))
        .map_err(|_| {
            "ItsMarwan returned an invalid API response. Please try again or update the launcher."
        })?;
        Ok((status, body))
    }
    fn lease(&self, item: &str) -> Result<Value, String> {
        {
            let saved = self.saved.lock().unwrap();
            if saved.token.is_none() {
                return Err("Please log in first.".into());
            }
        }
        let (status, lease) = self.request(
            "POST",
            "/api/launcher/license",
            Some(json!({"itemId":item})),
        )?;
        if status != 200 {
            self.saved.lock().unwrap().leases.remove(item);
            self.persist()?;
            return Err(lease["message"]
                .as_str()
                .unwrap_or("License check failed. Connect to the internet to verify your license.")
                .into());
        }
        verify_grant(&lease)?;
        if lease["itemId"].as_str() != Some(item)
            || lease["licenseId"].as_str().is_none_or(str::is_empty)
            || lease["cacheFormat"] != "IMCACHE3"
            || !lease_valid(&lease, &self.saved.lock().unwrap(), now())
        {
            return Err("License needs a fresh one-hour verification. Update the website and launcher together.".into());
        }
        // Only expiry metadata stays in memory. Keys, passwords and signed key payloads are never persisted.
        self.saved
            .lock()
            .unwrap()
            .leases
            .insert(item.into(), json!({"expiresAt":lease["expiresAt"]}));
        Ok(lease)
    }
}

fn api_response_error(status: u16, path: &str) -> String {
    if path.starts_with("/api/launcher/")
        && ((300..400).contains(&status) || status == 404 || status == 200)
    {
        "The website's launcher API is not available. The launcher routes and API middleware must be deployed together. Please try again after the website update.".into()
    } else if status == 403 {
        "The website blocked the launcher request. Please check your connection and try again."
            .into()
    } else {
        format!("ItsMarwan returned a web page instead of an API response (HTTP {status}). Please try again shortly.")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn grants_require_same_user_and_one_hour_expiry() {
        let mut saved = Saved {
            token: Some("session".into()),
            user_id: Some("alice".into()),
            last_seen: 1000,
            ..Saved::default()
        };
        let lease = json!({"userId":"alice","checkedAt":1000,"expiresAt":2000});
        assert!(lease_valid(&lease, &saved, 1500));
        assert!(!lease_valid(&lease, &saved, 2000));
        assert!(!lease_valid(&lease, &saved, 900));
        let legacy = json!({"userId":"alice","checkedAt":1000,"expiresAt":1000+43_200_000});
        assert!(!lease_valid(&legacy, &saved, 1500));
        saved.user_id = Some("bob".into());
        assert!(!lease_valid(&lease, &saved, 1500));
        saved.token = None;
        assert!(!lease_valid(&lease, &saved, 1500));
    }
    #[test]
    fn signed_grants_cannot_have_their_expiry_extended() {
        let mut grant: Value = serde_json::from_str(include_str!("test-grant.json")).unwrap();
        assert!(verify_grant(&grant).is_ok());
        grant["cacheKey"] = json!("unsigned");
        assert!(verify_grant(&grant).is_err());
        grant.as_object_mut().unwrap().remove("cacheKey");
        grant["expiresAt"] = json!(9999999999999u64);
        assert!(verify_grant(&grant).is_err());
    }
    #[test]
    fn path_and_item_boundaries() {
        assert!(valid_item("item-42_v2"));
        assert!(api_path_allowed("/api/catalog?filter=abc%20xyz"));
        for path in [
            "/api/../me",
            "/api/%2e%2e/me",
            "/api/item#fragment",
            "/api/x\ny",
        ] {
            assert!(!api_path_allowed(path));
            assert!(!valid_item(path));
        }
    }
    #[test]
    fn saved_session_never_contains_unlock_keys() {
        let mut saved = Saved::default();
        saved.leases.insert("item".into(), json!({"cacheKey":"do-not-persist","password":"do-not-persist","grant":"do-not-persist"}));
        let encoded = serde_json::to_string(&saved).unwrap();
        assert!(!encoded.contains("do-not-persist"));
        let restored: Saved = serde_json::from_str(r#"{"token":null,"user_id":null,"project_root":null,"folder_prompted":false,"leases":{"item":{"cacheKey":"legacy"}},"snapshots":{},"last_seen":0}"#).unwrap();
        assert!(restored.leases.is_empty());
    }
}

#[tauri::command]
fn status(core: tauri::State<'_, Shared>) -> Value {
    let saved = core.saved.lock().unwrap();
    json!({"signedIn":saved.token.is_some(), "userId":saved.user_id, "projectRoot":saved.project_root.as_ref().map(|path| projects::display_path(path)), "folderPrompted":saved.folder_prompted})
}

fn linked_asset(args: impl Iterator<Item = String>) -> Option<String> {
    args.filter_map(|arg| reqwest::Url::parse(&arg).ok())
        .find_map(|url| {
            if url.scheme() != "itsmarwan-dm" || url.host_str() != Some("asset") {
                return None;
            }
            url.query_pairs()
                .find(|(key, _)| key == "item")
                .map(|(_, item)| item.into_owned())
                .filter(|item| valid_item(item))
        })
}
#[tauri::command]
fn initial_asset() -> Option<String> {
    linked_asset(std::env::args())
}

#[tauri::command]
fn diagnostic(event: String) {
    if matches!(
        event.as_str(),
        "ui.ready"
            | "ui.error"
            | "ui.unhandled-rejection"
            | "login.started"
            | "login.failed"
            | "login.completed"
    ) {
        dev_log(&format!("ui event: {event}"));
    }
}

#[tauri::command]
async fn diagnose(core: tauri::State<'_, Shared>) -> Result<Value, String> {
    if !cfg!(debug_assertions) {
        return Ok(json!({"development":false}));
    }
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (status, body) = core.request("GET", "/api/launcher/health", None)?;
        dev_log(&format!("readiness: HTTP {status}; check the website terminal for missing configuration or schema"));
        Ok(json!({"development":true,"site":core.site_url,"ready":status==200,"checks":body["checks"],"code":body["code"]}))
    }).await.map_err(|_| "Readiness check failed".to_string())?
}

#[tauri::command]
async fn login(app: tauri::AppHandle, core: tauri::State<'_, Shared>) -> Result<(), String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let verifier = random_hex();
        let challenge = hex::encode(Sha256::digest(verifier.as_bytes()));
        let (status, response) = core.request(
            "POST",
            "/api/launcher/connect",
            Some(json!({"action":"start","protocol":4,"challenge":challenge})),
        )?;
        if status != 200 {
            return Err(response["message"]
                .as_str()
                .unwrap_or("Cannot start login")
                .to_string());
        }
        let code = response["code"]
            .as_str()
            .filter(|code| code.len() == 6 && code.bytes().all(|c| c.is_ascii_digit()))
            .ok_or("This website needs the launcher pairing update. Please try again later.")?;
        app.emit("pairing-code", code)
            .map_err(|_| "Could not display pairing code")?;
        dev_log("login: connection created; opening browser (connection proof redacted)");
        open_site(&format!(
            "{}/launcher/connect?challenge={challenge}",
            core.site_url
        ))?;
        for _ in 0..100 {
            std::thread::sleep(Duration::from_secs(3));
            let (status, response) = core.request(
                "POST",
                "/api/launcher/connect",
                Some(json!({"action":"exchange","challenge":challenge,"verifier":verifier})),
            )?;
            if status == 202 {
                continue;
            }
            if status != 200 {
                return Err(response["message"]
                    .as_str()
                    .unwrap_or("Connection expired. Try logging in again.")
                    .into());
            }
            let token = response["token"]
                .as_str()
                .filter(|value| {
                    value.strip_prefix("iml_").is_some_and(|v| {
                        v.len() == 43
                            && v.bytes()
                                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
                    })
                })
                .ok_or("Invalid launcher session")?;
            let user = response["userId"]
                .as_str()
                .filter(|value| !value.is_empty())
                .ok_or("Missing account")?;
            {
                let mut saved = core.saved.lock().unwrap();
                if saved.user_id.as_deref() != response["userId"].as_str() {
                    saved.leases.clear();
                    saved.snapshots.clear();
                }
                saved.token = Some(token.to_owned());
                saved.user_id = Some(user.to_owned());
            }
            core.persist()?;
            dev_log("login: handshake complete; desktop session saved securely");
            let _ = app.emit("signed-in", ());
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
            return Ok(());
        }
        Err("Login timed out. Please try again.".into())
    })
    .await
    .map_err(|_| "Login task failed".to_string())?
}

#[tauri::command]
async fn logout(core: tauri::State<'_, Shared>) -> Result<bool, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let acknowledged = matches!(core.request("POST", "/api/launcher/logout", None),Ok((200,ref body)) if body["ok"]==true);
        {
            let mut saved = core.saved.lock().unwrap();
            saved.token = None;
            saved.user_id = None;
            saved.leases.clear();
            saved.snapshots.clear();
        }
        core.persist()?;
        Ok(acknowledged)
    })
    .await
    .map_err(|_| "Logout failed".to_string())?
}

#[tauri::command]
async fn api(
    core: tauri::State<'_, Shared>,
    path: String,
    method: String,
    body: Option<Value>,
) -> Result<Value, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let session = core
            .saved
            .lock()
            .unwrap()
            .token
            .clone()
            .ok_or("Please log in first.")?;
        let read = method == "GET"
            && (matches!(
                path.split('?').next().unwrap_or(""),
                "/api/library"
                    | "/api/catalog"
                    | "/api/me"
                    | "/api/subscriptions/library"
                    | "/api/fx-rates"
            ) || path
                .split('?')
                .next()
                .unwrap_or("")
                .strip_prefix("/api/item-availability/")
                .is_some_and(valid_item));
        let write = method == "POST"
            && matches!(
                path.as_str(),
                "/api/library/hide-note"
                    | "/api/library/remove-free-claim"
                    | "/api/subscriptions/refill"
            );
        if !read && !write {
            return Err("This action is available on the website.".into());
        }
        let result = core.request(&method, &path, body);
        let mut saved = core.saved.lock().unwrap();
        if saved.token.as_ref() != Some(&session) {
            return Err("Launcher session changed".into());
        }
        let cacheable = read
            && matches!(
                path.as_str(),
                "/api/library" | "/api/catalog" | "/api/subscriptions/library"
            );
        match result {
            Ok((status, mut body)) => {
                downloads::redact_passwords(&mut body);
                if cacheable && status == 200 {
                    saved.snapshots.insert(path, body.clone());
                    drop(saved);
                    core.persist()?;
                }
                Ok(json!({"status":status,"body":body}))
            }
            Err(error) => {
                if cacheable {
                    if let Some(body) = saved.snapshots.get(&path) {
                        let mut safe = body.clone();
                        downloads::redact_passwords(&mut safe);
                        return Ok(json!({"status":200,"body":safe}));
                    }
                }
                Err(error)
            }
        }
    })
    .await
    .map_err(|_| "Request failed".to_string())?
}

fn open_site(url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url).map_err(|_| "Invalid URL")?;
    if !parsed.username().is_empty()
        || parsed.password().is_some()
        || (parsed.port().is_some()
            && !matches!(parsed.host_str(), Some("localhost" | "127.0.0.1" | "[::1]")))
    {
        return Err("Invalid website address".into());
    }
    let local = cfg!(debug_assertions)
        && matches!(parsed.scheme(), "http" | "https")
        && matches!(parsed.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    let discord = parsed.scheme() == "https"
        && matches!(parsed.host_str(), Some("discord.com" | "discordapp.com"))
        && parsed.path().starts_with("/channels/");
    if !local
        && !discord
        && (parsed.scheme() != "https"
            || !matches!(
                parsed.host_str(),
                Some("itsmarwan.xyz" | "store.itsmarwan.xyz")
            ))
    {
        return Err("Only ItsMarwan links can be opened.".into());
    }
    std::process::Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", parsed.as_str()])
        .spawn()
        .map_err(|_| "Could not open your browser")?;
    Ok(())
}
#[tauri::command]
fn open_website(core: tauri::State<'_, Shared>, path: String) -> Result<(), String> {
    if path.starts_with('/') && !path.starts_with("//") {
        open_site(&format!("{}{path}", core.site_url))
    } else {
        open_site(&path)
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
            if let Some(item) = linked_asset(args.into_iter()) {
                let _ = app.emit("open-asset", item);
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .setup(|app| {
            let (api_url, site_url) = endpoints()?;
            dev_log(&format!("development API: {api_url}; browser login: {site_url}; credentials and response bodies are not logged"));
            let dir = if cfg!(debug_assertions) { app.path().app_local_data_dir()?.join("development") } else { app.path().app_local_data_dir()? };
            std::fs::create_dir_all(&dir)?;
            let mut saved:Saved = storage::load(&dir.join("session.bin"))
                .ok()
                .and_then(|bytes| serde_json::from_slice(&bytes).ok())
                .unwrap_or_default();
            saved.snapshots.retain(|path,body|{
                downloads::redact_passwords(body);
                matches!(path.as_str(),"/api/catalog"|"/api/library"|"/api/subscriptions/library")
            });
            let work = dir.join("work");
            if projects::is_link(&work) {return Err("Unsafe launcher work directory".into());}
            if work.exists() {
                std::fs::remove_dir_all(work)?;
            }
            let core = Arc::new(Core {
                api_url,
                site_url,
                saved: Mutex::new(saved),
                dir,
                http: reqwest::blocking::Client::builder()
                    .connect_timeout(Duration::from_secs(15))
                    // Fixed API URLs and presigned B2 objects never require redirection.
                    .redirect(reqwest::redirect::Policy::none())
                    .build()?,
                busy: Mutex::new(false),
            });
            // Remove legacy locally encrypted caches and their saved key manifests once upgrading.
            let legacy = core.dir.join("cache");
            if legacy.exists() && !projects::is_link(&legacy) { std::fs::remove_dir_all(legacy)?; }
            core.persist()?;
            let checks = core.clone();
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(300));
                let expired: Vec<String> = {
                    let saved = checks.saved.lock().unwrap();
                    saved
                        .leases
                        .iter()
                        .filter(|(_, lease)| lease["expiresAt"].as_u64().unwrap_or(0) <= now())
                        .map(|(item, _)| item.clone())
                        .collect()
                };
                for item in expired {
                    if checks.lease(&item).is_err() {
                        let _ = handle.emit("license-check-required", &item);
                    }
                }
                let _ = checks.persist();
            });
            app.manage(core);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            status,
            diagnostic,
            diagnose,
            initial_asset,
            login,
            logout,
            api,
            open_website,
            projects::choose_projects,
            projects::skip_projects,
            projects::list_projects,
            projects::record_project_use,
            projects::project_assets,
            downloads::asset_action,
            downloads::clear_cache
        ])
        .run(tauri::generate_context!())
        .expect("Could not start ItsMarwan Launcher");
}
