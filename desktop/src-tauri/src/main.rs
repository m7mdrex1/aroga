#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod inbox;
mod reminders;
mod updates;

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{atomic::AtomicBool, Mutex},
};
use tauri::{Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

type Result<T> = std::result::Result<T, String>;
fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Settings {
    close_to_tray: bool,
    wav: Option<PathBuf>,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            close_to_tray: true,
            wav: None,
        }
    }
}

struct Desktop {
    dir: PathBuf,
    settings: Mutex<Settings>,
    reminders: Mutex<reminders::Schedule>,
    pending: Mutex<Option<Value>>,
    clock: reqwest::Client,
    inbox_drop: AtomicBool,
}

fn write_file(path: &Path, bytes: &[u8]) -> Result<()> {
    let temp = path.with_extension("aroga-tmp");
    fs::write(&temp, bytes).map_err(message)?;
    fs::rename(&temp, path).map_err(message)
}

fn read<T: for<'de> Deserialize<'de> + Default>(path: &Path) -> T {
    fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn value<'a>(payload: &'a Value, key: &str) -> Result<&'a str> {
    payload[key]
        .as_str()
        .ok_or_else(|| format!("Missing {key}"))
}

fn show_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn activate(app: &tauri::AppHandle, url: &url::Url) {
    if url.scheme() != "aroga" {
        return;
    }
    let safe = |id: &str| {
        !id.is_empty()
            && id.len() <= 128
            && id
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
    };
    let parts: Vec<_> = url.path_segments().into_iter().flatten().collect();
    match (url.host_str(), parts.as_slice()) {
        (Some("task"), [page, block]) if safe(page) && safe(block) => {
            reminders::stop(app, Some(block));
            let target = json!({"pageId":page,"blockId":block});
            *app.state::<Desktop>().pending.lock().unwrap() = Some(target);
            show_window(app);
            let _ = app.emit("aroga-activation", ());
        }
        (Some("stop"), [block]) if safe(block) => reminders::stop(app, Some(block)),
        (Some("inbox"), _) => {
            show_window(app);
            let _ = app.emit("aroga-inbox", ());
        }
        (Some("cloudflare"), ["callback"]) if url.as_str().len() < 4096 => {
            show_window(app);
            let _ = app.emit("aroga-cloudflare-callback", url.as_str());
        }
        _ => {}
    }
}

fn backup(app: &tauri::AppHandle, action: &str, payload: &Value) -> Result<Value> {
    match action {
        "openBackup" => {
            let Some(file) = app
                .dialog()
                .file()
                .add_filter("Aroga backup", &["json"])
                .blocking_pick_file()
            else {
                return Ok(Value::Null);
            };
            let path = file.into_path().map_err(message)?;
            Ok(json!(fs::read_to_string(path).map_err(message)?))
        }
        "exportBackup" => {
            let name = value(payload, "name")?;
            let Some(file) = app
                .dialog()
                .file()
                .set_file_name(name)
                .add_filter("Aroga backup", &["json"])
                .blocking_save_file()
            else {
                return Ok(json!({"saved":false}));
            };
            write_file(
                &file.into_path().map_err(message)?,
                value(payload, "data")?.as_bytes(),
            )?;
            Ok(json!({"saved":true}))
        }
        _ => {
            let name = value(payload, "name")?;
            if !backup_name(name) {
                return Err("Invalid backup filename".into());
            }
            let folder = app
                .path()
                .document_dir()
                .map_err(message)?
                .join("Aroga")
                .join("auto");
            fs::create_dir_all(&folder).map_err(message)?;
            write_file(&folder.join(name), value(payload, "data")?.as_bytes())?;
            let mut files: Vec<_> = fs::read_dir(folder)
                .map_err(message)?
                .filter_map(|e| e.ok())
                .filter(|e| {
                    e.file_type().is_ok_and(|f| f.is_file())
                        && backup_name(&e.file_name().to_string_lossy())
                })
                .map(|e| e.path())
                .collect();
            files.sort();
            let remove = files.len().saturating_sub(7);
            for file in files.into_iter().take(remove) {
                fs::remove_file(file).map_err(message)?;
            }
            Ok(Value::Null)
        }
    }
}

fn backup_name(name: &str) -> bool {
    name.strip_prefix("aroga-auto-")
        .and_then(|n| n.strip_suffix(".json"))
        .is_some_and(|date| {
            date.len() == 10 && chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").is_ok()
        })
}

async fn online(desktop: &Desktop, action: &str, payload: &Value) -> Result<Value> {
    let url = url::Url::parse(value(payload, "url")?).map_err(message)?;
    let expected = if action == "favicon" {
        ("www.google.com", "/s2/favicons")
    } else {
        ("itunes.apple.com", "/search")
    };
    if url.scheme() != "https"
        || url.host_str() != Some(expected.0)
        || url.path() != expected.1
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Unsupported service URL".into());
    }
    let mut response = desktop
        .clock
        .get(url)
        .send()
        .await
        .map_err(message)?
        .error_for_status()
        .map_err(message)?;
    let kind = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_owned();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(message)? {
        if bytes.len() + chunk.len() > 2_000_000 {
            return Err("Response is too large".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    if action == "favicon" {
        let kind = kind.split(';').next().unwrap_or("");
        if !matches!(
            kind,
            "image/png"
                | "image/jpeg"
                | "image/webp"
                | "image/x-icon"
                | "image/vnd.microsoft.icon"
                | "image/gif"
        ) {
            return Err("Unsupported icon format".into());
        }
        Ok(json!(format!(
            "data:{kind};base64,{}",
            STANDARD.encode(bytes)
        )))
    } else {
        serde_json::from_slice(&bytes).map_err(message)
    }
}

async fn cloudflare_request(desktop: &Desktop, payload: &Value) -> Result<Value> {
    let url = url::Url::parse(value(payload, "url")?).map_err(message)?;
    let allowed = match url.host_str() {
        Some("api.cloudflare.com") => url.path().starts_with("/client/v4/accounts"),
        Some("dash.cloudflare.com") => url.path() == "/oauth2/token",
        _ => false,
    };
    if !allowed
        || url.scheme() != "https"
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
    {
        return Err("Invalid Cloudflare API URL".into());
    }
    let method = match value(payload, "method")? {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PUT" => reqwest::Method::PUT,
        _ => return Err("Invalid Cloudflare request".into()),
    };
    let mut request = desktop
        .clock
        .request(method, url)
        .timeout(std::time::Duration::from_secs(45))
        .header(reqwest::header::ACCEPT, "application/json");
    if let Some(token) = payload["bearer"].as_str() {
        request = request.bearer_auth(token);
    }
    if let Some(body) = payload["body"].as_str() {
        if body.len() > 1_000_000 {
            return Err("Cloudflare request is too large".into());
        }
        request = request
            .header(
                reqwest::header::CONTENT_TYPE,
                value(payload, "contentType")?,
            )
            .body(body.to_owned());
    }
    let unavailable = |_| "Could not reach Cloudflare. Try again.".to_owned();
    let mut response = request.send().await.map_err(unavailable)?;
    let status = response.status().as_u16();
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(unavailable)? {
        if body.len() + chunk.len() > 1_000_000 {
            return Err("Cloudflare response is too large".into());
        }
        body.extend_from_slice(&chunk);
    }
    Ok(json!({"status":status,"body":String::from_utf8_lossy(&body)}))
}

#[tauri::command]
async fn desktop_call(
    app: tauri::AppHandle,
    desktop: State<'_, Desktop>,
    action: String,
    payload: Value,
) -> Result<Value> {
    match action.as_str() {
        "checkUpdate" => updates::check(&app).await,
        "installUpdate" => updates::install(&app, value(&payload, "version")?).await,
        "favicon" | "movieSearch" => online(&desktop, &action, &payload).await,
        "inboxCloudflareRequest" => cloudflare_request(&desktop, &payload).await,
        "openBackup" | "exportBackup" | "autoBackup" => {
            tauri::async_runtime::spawn_blocking(move || backup(&app, &action, &payload))
                .await
                .map_err(message)?
        }
        "confirm" => tauri::async_runtime::spawn_blocking(move || {
            let accepted = app
                .dialog()
                .message(value(&payload, "message")?)
                .title("Aroga")
                .buttons(tauri_plugin_dialog::MessageDialogButtons::OkCancel)
                .blocking_show();
            Ok(json!(accepted))
        })
        .await
        .map_err(message)?,
        "settings" => Ok(
            json!({"closeToTray":desktop.settings.lock().unwrap().close_to_tray,
            "autoStart":app.autolaunch().is_enabled().map_err(message)?}),
        ),
        "setSetting" => {
            let enabled = payload["value"].as_bool().ok_or("Invalid setting")?;
            match value(&payload, "name")? {
                "autoStart" => if enabled {
                    app.autolaunch().enable()
                } else {
                    app.autolaunch().disable()
                }
                .map_err(message)?,
                "trayMode" => {
                    let mut settings = desktop.settings.lock().unwrap();
                    settings.close_to_tray = enabled;
                    write_file(
                        &desktop.dir.join("desktop.json"),
                        &serde_json::to_vec(&*settings).map_err(message)?,
                    )?;
                }
                _ => return Err("Unknown setting".into()),
            }
            Ok(Value::Null)
        }
        "pickAlarm" => tauri::async_runtime::spawn_blocking(move || {
            let Some(file) = app
                .dialog()
                .file()
                .add_filter("WAV sound", &["wav"])
                .blocking_pick_file()
            else {
                return Ok(Value::Null);
            };
            let path = file.into_path().map_err(message)?;
            let desktop = app.state::<Desktop>();
            let mut settings = desktop.settings.lock().unwrap();
            settings.wav = Some(path.clone());
            write_file(
                &desktop.dir.join("desktop.json"),
                &serde_json::to_vec(&*settings).map_err(message)?,
            )?;
            Ok(json!(path
                .file_name()
                .map(|n| n.to_string_lossy())
                .unwrap_or_default()))
        })
        .await
        .map_err(message)?,
        "stopAlarm" => {
            reminders::stop(&app, None);
            Ok(Value::Null)
        }
        "syncReminders" => {
            let tasks = serde_json::from_value(payload["tasks"].clone()).map_err(message)?;
            reminders::sync(&desktop, tasks)?;
            Ok(Value::Null)
        }
        "takeActivation" => Ok(desktop
            .pending
            .lock()
            .unwrap()
            .take()
            .unwrap_or(Value::Null)),
        "testReminder" => {
            tauri::async_runtime::spawn(async move {
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(10));
                    reminders::test_notice(&app);
                });
            });
            Ok(Value::Null)
        }
        "openLink" => {
            let url = url::Url::parse(value(&payload, "url")?).map_err(message)?;
            if !matches!(url.scheme(), "http" | "https") {
                return Err("Unsupported link".into());
            }
            app.opener()
                .open_url(url.as_str(), None::<&str>)
                .map_err(message)?;
            Ok(Value::Null)
        }
        _ if action.starts_with("inbox") => inbox::run(app, action, payload).await,
        _ => Err("Unsupported desktop service".into()),
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|a| a.starts_with("aroga://stop/")) {
                show_window(app);
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Updates::default())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .arg("--autostart")
                .build(),
        )
        .setup(|app| {
            let dir = app.path().app_local_data_dir()?;
            fs::create_dir_all(&dir)?;
            let client = reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(12))
                .redirect(reqwest::redirect::Policy::none())
                .build()?;
            // Explorer may still be copying files immediately after the drop.
            if let Ok(entries) = fs::read_dir(dir.join("inbox").join("drag")) {
                for entry in entries.flatten() {
                    let age = entry
                        .metadata()
                        .and_then(|m| m.modified())
                        .ok()
                        .and_then(|time| time.elapsed().ok());
                    if age.is_some_and(|d| d.as_secs() > 86400)
                        && uuid::Uuid::parse_str(&entry.file_name().to_string_lossy()).is_ok()
                    {
                        let _ = fs::remove_dir_all(entry.path());
                    }
                }
            }
            app.manage(Desktop {
                settings: Mutex::new(read(&dir.join("desktop.json"))),
                reminders: Mutex::new(read(&dir.join("reminders.json"))),
                pending: Mutex::new(None),
                dir,
                clock: client,
                inbox_drop: AtomicBool::new(false),
            });
            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    activate(&handle, &url);
                }
            });
            if let Ok(Some(urls)) = app.deep_link().get_current() {
                for url in urls {
                    activate(app.handle(), &url);
                }
            }
            let show =
                tauri::menu::MenuItem::with_id(app, "show", "Open Aroga", true, None::<&str>)?;
            let stop =
                tauri::menu::MenuItem::with_id(app, "stop", "Stop alarm", true, None::<&str>)?;
            let quit = tauri::menu::MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = tauri::menu::Menu::with_items(app, &[&show, &stop, &quit])?;
            let mut tray = tauri::tray::TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("Aroga")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_window(app),
                    "stop" => reminders::stop(app, None),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if matches!(
                        event,
                        tauri::tray::TrayIconEvent::Click {
                            button: tauri::tray::MouseButton::Left,
                            button_state: tauri::tray::MouseButtonState::Up,
                            ..
                        }
                    ) {
                        show_window(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            if std::env::args().any(|a| a == "--autostart" || a.starts_with("aroga://stop/")) {
                if let Some(window) = app.get_webview_window("main") {
                    window.hide()?;
                }
            }
            reminders::watch(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window
                    .state::<Desktop>()
                    .settings
                    .lock()
                    .unwrap()
                    .close_to_tray
                {
                    api.prevent_close();
                    let _ = window.emit("aroga-hide", ());
                    let _ = window.hide();
                }
            }
        })
        .on_webview_event(|view, event| {
            if let tauri::WebviewEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                inbox::dropped(view.app_handle().clone(), paths.clone());
            }
        })
        .invoke_handler(tauri::generate_handler![desktop_call])
        .run(tauri::generate_context!())
        .expect("could not start Aroga");
}
