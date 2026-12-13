use crate::{message, Result};
use serde_json::{json, Value};
use std::{sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
pub struct Updates(Mutex<Option<Update>>);

pub async fn check(app: &AppHandle) -> Result<Value> {
    let channel: Value =
        serde_json::from_str(include_str!("../../../updates/channel.json")).map_err(message)?;
    let repository = channel["repository"]
        .as_str()
        .ok_or("Missing update repository")?;
    let releases = format!("https://github.com/{repository}/releases");
    let endpoint = format!("{releases}/latest/download/latest.json")
        .parse()
        .map_err(message)?;
    let update = app
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(message)?
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(message)?
        .check()
        .await
        .map_err(|_| {
            "Could not check for updates. Check your connection and try again.".to_owned()
        })?;
    let info = match &update {
        Some(update) => {
            let version = &update.version;
            if update.download_url.as_str()
                != format!("{releases}/download/v{version}/Aroga-Setup-v{version}.exe")
            {
                return Err("The Windows update address is invalid.".into());
            }
            json!({"version":version,"notes":update.body})
        }
        None => Value::Null,
    };
    *app.state::<Updates>().0.lock().map_err(message)? = update;
    Ok(info)
}

pub async fn install(app: &AppHandle, expected_version: &str) -> Result<Value> {
    let update = {
        let state = app.state::<Updates>();
        let mut checked = state.0.lock().map_err(message)?;
        if checked.as_ref().map(|update| update.version.as_str()) != Some(expected_version) {
            return Err("Check for updates again before installing.".into());
        }
        checked
            .take()
            .ok_or("Check for updates again before installing.")?
    };
    let mut downloaded = 0u64;
    let mut last_report = None;
    let result = update
        .download_and_install(
            |length, total| {
                downloaded += length as u64;
                if last_report.is_none_or(|time: std::time::Instant| {
                    time.elapsed() >= Duration::from_millis(160)
                }) {
                    let _ = app.emit(
                        "aroga-update-progress",
                        json!({"downloaded":downloaded,"total":total}),
                    );
                    last_report = Some(std::time::Instant::now());
                }
            },
            || {
                let _ = app.emit("aroga-update-progress", json!({"installing":true}));
            },
        )
        .await;
    if let Err(error) = result {
        *app.state::<Updates>().0.lock().map_err(message)? = Some(update);
        eprintln!("Aroga update: {error}");
        return Err("The update could not be verified or installed. Try again.".into());
    }
    Ok(Value::Null)
}
