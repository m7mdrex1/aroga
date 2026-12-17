use crate::{message, reminders, value, write_file, Desktop, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::{
    fs::{self, File},
    io::{self, Read, Seek, SeekFrom, Write},
    path::{Component, Path, PathBuf},
    sync::atomic::Ordering,
};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::{LocalFree, HLOCAL},
        Security::Cryptography::{
            CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        },
    },
};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

const MAX_BYTES: u64 = 1_000_000_000;

fn directory(app: &AppHandle) -> Result<PathBuf> {
    let dir = app.state::<Desktop>().dir.join("inbox");
    fs::create_dir_all(&dir).map_err(message)?;
    Ok(dir)
}

fn download_folder(app: &AppHandle) -> Result<PathBuf> {
    let selected: Option<PathBuf> = crate::read(&directory(app)?.join("downloads.json"));
    match selected {
        Some(path) => Ok(path),
        None => Ok(app.path().download_dir().map_err(message)?.join("Aroga")),
    }
}

fn secret(bytes: &[u8], seal: bool) -> Result<Vec<u8>> {
    let input = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr().cast_mut(),
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if seal {
            CryptProtectData(
                &input,
                PCWSTR::null(),
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        } else {
            CryptUnprotectData(
                &input,
                None,
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        }
        .map_err(message)?;
        let result = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData.cast())));
        Ok(result)
    }
}

fn read_vault(path: &Path) -> Result<Value> {
    match fs::read(path) {
        Ok(data) => serde_json::from_slice(&secret(&data, false)?).map_err(message),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(Value::Null),
        Err(err) => Err(message(err)),
    }
}

fn endpoint(input: &str) -> Result<url::Url> {
    let url = url::Url::parse(input).map_err(message)?;
    let dev = matches!(url.host_str(), Some("127.0.0.1" | "localhost"));
    if (url.scheme() != "https" && !(dev && url.scheme() == "http"))
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
    {
        return Err("Use an Inbox HTTPS URL".into());
    }
    Ok(url)
}

fn id(value: &str) -> Result<&str> {
    if uuid::Uuid::parse_str(value).is_err() || value.len() != 36 {
        return Err("Invalid transfer ID".into());
    }
    Ok(value)
}

fn filename(name: &str) -> String {
    let clean: String = name
        .chars()
        .filter(|&c| !c.is_control() && !"/\\:*?\"<>|".contains(c))
        .take(180)
        .collect();
    let clean = clean.trim_matches([' ', '.']);
    let stem = clean.split('.').next().unwrap_or("").to_uppercase();
    if clean.is_empty()
        || matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.as_bytes()[3].is_ascii_digit()
    {
        "Inbox file".into()
    } else {
        clean.into()
    }
}

fn zip_folder(root: &Path, file: File) -> Result<()> {
    fn visit(
        root: &Path,
        dir: &Path,
        zip: &mut ZipWriter<File>,
        count: &mut u64,
        total: &mut u64,
        depth: u8,
    ) -> Result<()> {
        if depth > 50 {
            return Err("Folder nesting is too deep".into());
        }
        for child in fs::read_dir(dir).map_err(message)? {
            let child = child.map_err(message)?;
            let kind = child.file_type().map_err(message)?;
            let path = child.path();
            if kind.is_symlink() {
                continue;
            }
            *count += 1;
            if *count > 10000 {
                return Err("Folder contains too many entries".into());
            }
            let name = path
                .strip_prefix(root)
                .map_err(message)?
                .to_string_lossy()
                .replace('\\', "/");
            if kind.is_dir() {
                zip.add_directory(&name, SimpleFileOptions::default())
                    .map_err(message)?;
                visit(root, &path, zip, count, total, depth + 1)?;
            } else if kind.is_file() {
                let mut source = File::open(path).map_err(message)?;
                let remaining = MAX_BYTES.saturating_sub(*total);
                zip.start_file(
                    &name,
                    SimpleFileOptions::default()
                        .compression_method(zip::CompressionMethod::Deflated),
                )
                .map_err(message)?;
                *total += io::copy(&mut (&mut source).take(remaining + 1), zip).map_err(message)?;
                if *total > MAX_BYTES {
                    return Err("Folder exceeds the Inbox file limit".into());
                }
            }
        }
        Ok(())
    }
    let mut zip = ZipWriter::new(file);
    visit(root, root, &mut zip, &mut 0, &mut 0, 0)?;
    zip.finish().map_err(message)?;
    Ok(())
}

fn stage(app: &AppHandle, path: PathBuf, photo: bool) -> Result<Value> {
    let kind = fs::symlink_metadata(&path).map_err(message)?;
    if kind.file_type().is_symlink() || !kind.is_dir() && !kind.is_file() {
        return Err("Choose a regular file or folder".into());
    }
    let id = uuid::Uuid::new_v4().to_string();
    let folder = kind.is_dir();
    let mut name = filename(&path.file_name().unwrap_or_default().to_string_lossy());
    if folder {
        name.push_str(".zip");
    }
    let target = directory(app)?.join(&id);
    let result = (|| {
        let file = File::create(&target).map_err(message)?;
        if folder {
            zip_folder(&path, file)?;
        } else {
            let mut file = file;
            if io::copy(
                &mut File::open(&path).map_err(message)?.take(MAX_BYTES + 1),
                &mut file,
            )
            .map_err(message)?
                > MAX_BYTES
            {
                return Err("File exceeds the Inbox file limit".into());
            }
        }
        let size = fs::metadata(&target).map_err(message)?.len();
        if size > MAX_BYTES {
            return Err("File exceeds the Inbox file limit".into());
        }
        Ok(
            json!({"native":id,"name":name,"size":size,"kind":if folder {"folder"} else if photo {"photo"} else {"file"},
            "mime":if folder {"application/zip"} else {"application/octet-stream"}}),
        )
    })();
    if result.is_err() {
        let _ = fs::remove_file(target);
    }
    result
}

fn unzip(source: &Path, target: &Path) -> Result<()> {
    let mut zip = ZipArchive::new(File::open(source).map_err(message)?).map_err(message)?;
    if zip.len() > 10000 {
        return Err("Archive contains too many entries".into());
    }
    fs::create_dir(target).map_err(message)?;
    let mut total = 0_u64;
    for i in 0..zip.len() {
        let entry = zip.by_index(i).map_err(message)?;
        let relative = entry
            .enclosed_name()
            .ok_or("Archive contains an unsafe path")?;
        if entry.is_symlink() || !relative.components().all(|c| matches!(c,Component::Normal(n) if filename(&n.to_string_lossy()) == n.to_string_lossy())) {
            return Err("Archive contains an unsafe path".into());
        }
        let dest = target.join(relative);
        if entry.is_dir() {
            fs::create_dir_all(dest).map_err(message)?;
        } else {
            fs::create_dir_all(dest.parent().ok_or("Invalid extraction path")?).map_err(message)?;
            let mut file = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(dest)
                .map_err(message)?;
            total += io::copy(
                &mut entry.take(MAX_BYTES.saturating_sub(total) + 1),
                &mut file,
            )
            .map_err(message)?;
            if total > MAX_BYTES {
                return Err("Expanded folder exceeds the Inbox limit".into());
            }
        }
    }
    Ok(())
}

pub fn dropped(app: AppHandle, paths: Vec<PathBuf>) {
    if !app.state::<Desktop>().inbox_drop.load(Ordering::Relaxed) {
        return;
    }
    tauri::async_runtime::spawn_blocking(move || {
        for path in paths {
            match stage(&app, path, false) {
                Ok(source) => {
                    let _ = app.emit("aroga-inbox-source", source);
                }
                Err(error) => {
                    let _ = app.emit("aroga-inbox-error", error);
                }
            }
        }
    });
}

fn drag_dir(app: &AppHandle, payload: &Value) -> Result<PathBuf> {
    let batch = id(value(payload, "batch")?)?;
    let dir = directory(app)?.join("drag").join(batch);
    fs::create_dir_all(&dir).map_err(message)?;
    Ok(dir)
}

async fn download(app: AppHandle, payload: Value) -> Result<Value> {
    let url = endpoint(value(&payload, "url")?)?;
    let configured = endpoint(value(
        &read_vault(&directory(&app)?.join("connection.bin"))?,
        "url",
    )?)?;
    if url.origin() != configured.origin() || !url.path().starts_with("/v1/download/") {
        return Err("Invalid Inbox download URL".into());
    }
    let name = filename(value(&payload, "name")?);
    let mode = value(&payload, "mode")?.to_owned();
    let batch = if mode == "drag" {
        Some(drag_dir(&app, &payload)?)
    } else {
        None
    };
    let dialog = app.clone();
    let name_for_picker = name.clone();
    let mode_for_picker = mode.clone();
    let path = tauri::async_runtime::spawn_blocking(move || -> Result<Option<PathBuf>> {
        match mode_for_picker.as_str() {
            "drag" => Ok(batch.map(|dir| dir.join(name_for_picker))),
            "save" => dialog
                .dialog()
                .file()
                .set_file_name(&name_for_picker)
                .blocking_save_file()
                .map(|p| p.into_path().map_err(message))
                .transpose(),
            "extract" => dialog
                .dialog()
                .file()
                .blocking_pick_folder()
                .map(|p| {
                    p.into_path()
                        .map(|p| p.join(name_for_picker.trim_end_matches(".zip")))
                        .map_err(message)
                })
                .transpose(),
            "open" => {
                let dir = directory(&dialog)?.join(uuid::Uuid::new_v4().to_string());
                fs::create_dir(&dir).map_err(message)?;
                Ok(Some(dir.join(name_for_picker)))
            }
            "auto" => {
                let dir = download_folder(&dialog)?;
                fs::create_dir_all(&dir).map_err(message)?;
                let dest = dir.join(&name_for_picker);
                Ok(Some(if dest.exists() {
                    dir.join(format!("{}-{name_for_picker}", uuid::Uuid::new_v4()))
                } else {
                    dest
                }))
            }
            _ => Err("Invalid download action".into()),
        }
    })
    .await
    .map_err(message)??;
    let Some(path) = path else {
        return Ok(Value::Null);
    };
    if mode == "extract" && path.exists() {
        return Err("A folder with that name already exists".into());
    }
    let temp = directory(&app)?.join(uuid::Uuid::new_v4().to_string());
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(message)?;
    let result = async {
        let mut response = client
            .get(url)
            .send()
            .await
            .map_err(message)?
            .error_for_status()
            .map_err(message)?;
        let size = response
            .content_length()
            .ok_or("Download size is unavailable")?;
        if size > MAX_BYTES {
            return Err("Download exceeds the Inbox limit".to_string());
        }
        let mut file = File::create(&temp).map_err(message)?;
        let mut received = 0;
        while let Some(chunk) = response.chunk().await.map_err(message)? {
            received += chunk.len() as u64;
            if received > size {
                return Err("Download size changed".into());
            }
            file.write_all(&chunk).map_err(message)?;
        }
        drop(file);
        if received != size {
            return Err("Download is incomplete".into());
        }
        if mode == "drag" {
            // Keep distinct files even when the source names collide on Windows.
            let mut dest = path.clone();
            let mut index = 1;
            loop {
                match fs::hard_link(&temp, &dest) {
                    Ok(()) => break,
                    Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {
                        index += 1;
                        dest = path.with_file_name(format!("{index}-{name}"));
                    }
                    Err(e) => return Err(message(e)),
                }
            }
        } else if mode == "extract" {
            unzip(&temp, &path)?;
        } else {
            let local_temp = path.with_file_name(format!(".aroga-{}.part", uuid::Uuid::new_v4()));
            fs::copy(&temp, &local_temp).map_err(message)?;
            if let Err(err) = fs::rename(&local_temp, &path) {
                let _ = fs::remove_file(local_temp);
                return Err(message(err));
            }
        }
        if mode == "open" {
            app.opener()
                .open_path(path.to_string_lossy(), None::<&str>)
                .map_err(message)?;
        }
        Ok(json!({"saved":true}))
    }
    .await;
    let _ = fs::remove_file(temp);
    result
}

pub async fn run(app: AppHandle, action: String, payload: Value) -> Result<Value> {
    if action == "inboxVisible" {
        return Ok(json!(app
            .get_webview_window("main")
            .is_some_and(
                |w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false)
            )));
    }
    if action == "inboxDownload" {
        return download(app, payload).await;
    }
    tauri::async_runtime::spawn_blocking(move || match action.as_str() {
        "inboxConfig" => read_vault(&directory(&app)?.join("connection.bin")),
        "inboxSetupDraft" => {
            let id = value(&payload, "id")?;
            let hex = |text: &str, size| {
                text.len() == size && text.bytes().all(|b| b.is_ascii_hexdigit())
            };
            if !hex(id, 32) {
                return Err("Invalid Cloudflare account".into());
            }
            let path = directory(&app)?.join(format!("setup-{id}.bin"));
            match payload["mode"].as_str() {
                Some("clear") => {
                    if path.exists() {
                        fs::remove_file(path).map_err(message)?;
                    }
                    Ok(Value::Null)
                }
                Some("write") => {
                    let token = value(&payload, "token")?;
                    let tag = value(&payload, "tag")?;
                    if !hex(token, 64)
                        || !tag
                            .strip_prefix("aroga-setup-")
                            .is_some_and(|suffix| hex(suffix, 32))
                    {
                        return Err("Invalid Inbox setup details".into());
                    }
                    let draft =
                        serde_json::to_vec(&json!({"token":token,"tag":tag})).map_err(message)?;
                    write_file(&path, &secret(&draft, true)?)?;
                    Ok(Value::Null)
                }
                _ => read_vault(&path),
            }
        }
        "inboxConnect" => {
            let url = endpoint(value(&payload, "url")?)?;
            let token = value(&payload, "token")?;
            if !(32..=256).contains(&token.len()) || !token.bytes().all(|b| (33..=126).contains(&b))
            {
                return Err("Invalid Inbox token".into());
            }
            write_file(
                &directory(&app)?.join("connection.bin"),
                &secret(
                    &serde_json::to_vec(
                        &json!({"url":url.origin().ascii_serialization(),"token":token}),
                    )
                    .map_err(message)?,
                    true,
                )?,
            )?;
            Ok(Value::Null)
        }
        "inboxDisconnect" => {
            let path = directory(&app)?.join("connection.bin");
            if path.exists() {
                fs::remove_file(path).map_err(message)?;
            }
            Ok(Value::Null)
        }
        "inboxDropEnabled" => {
            app.state::<Desktop>().inbox_drop.store(
                payload["enabled"].as_bool().unwrap_or(false),
                Ordering::Relaxed,
            );
            Ok(Value::Null)
        }
        "inboxPick" => {
            let kind = value(&payload, "kind")?;
            let dialog = app.dialog().file();
            let paths = match kind {
                "folder" => dialog.blocking_pick_folder().into_iter().collect(),
                "photo" => dialog
                    .add_filter("Images", &["png", "jpg", "jpeg", "gif", "webp", "bmp"])
                    .blocking_pick_files()
                    .unwrap_or_default(),
                _ => dialog.blocking_pick_files().unwrap_or_default(),
            };
            for path in paths {
                match path
                    .into_path()
                    .map_err(message)
                    .and_then(|path| stage(&app, path, kind == "photo"))
                {
                    Ok(source) => app.emit("aroga-inbox-source", source).map_err(message)?,
                    Err(error) => app.emit("aroga-inbox-error", error).map_err(message)?,
                }
            }
            Ok(json!([]))
        }
        "inboxDrag" | "inboxSaveSelection" => {
            let folder = drag_dir(&app, &payload)?;
            let paths = fs::read_dir(folder)
                .map_err(message)?
                .map(|entry| entry.map(|e| e.path()).map_err(message))
                .collect::<Result<Vec<_>>>()?;
            if paths.is_empty() || Some(paths.len() as u64) != payload["count"].as_u64() {
                return Err("Prepare the selection again".into());
            }
            if action == "inboxSaveSelection" {
                let Some(folder) = app.dialog().file().blocking_pick_folder() else {
                    return Ok(Value::Null);
                };
                let destination = folder.into_path().map_err(message)?;
                let mut saved = 0;
                for path in paths {
                    let name = path.file_name().ok_or("Invalid file name")?;
                    let mut target = destination.join(name);
                    let mut index = 1;
                    let mut input = File::open(&path).map_err(message)?;
                    let mut output = loop {
                        match File::create_new(&target) {
                            Ok(file) => break file,
                            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {
                                index += 1;
                                target =
                                    destination.join(format!("{index}-{}", name.to_string_lossy()));
                            }
                            Err(e) => return Err(format!("Saved {saved} files. {e}")),
                        }
                    };
                    if let Err(e) = io::copy(&mut input, &mut output).and_then(|_| output.flush()) {
                        drop(output);
                        let _ = fs::remove_file(target);
                        return Err(format!("Saved {saved} files. {e}"));
                    }
                    saved += 1;
                }
                return Ok(json!(saved));
            }
            let window = app.get_webview_window("main").ok_or("Window unavailable")?;
            let (tx, rx) = std::sync::mpsc::channel();
            app.run_on_main_thread(move || {
                let result = drag::start_drag(
                    &window,
                    drag::DragItem::Files(paths),
                    drag::Image::Raw(include_bytes!("../../../app/www/icon.png").to_vec()),
                    |_, _| {},
                    drag::Options::default(),
                )
                .map_err(message);
                let _ = tx.send(result);
            })
            .map_err(message)?;
            rx.recv().map_err(message)??;
            Ok(Value::Null)
        }
        "inboxRead" => {
            let name = id(value(&payload, "id")?)?;
            let offset = payload["offset"].as_u64().ok_or("Invalid offset")?;
            let length = payload["length"]
                .as_u64()
                .filter(|n| *n <= 8 * 1024 * 1024)
                .ok_or("Invalid part length")?;
            let mut file = File::open(directory(&app)?.join(name)).map_err(message)?;
            file.seek(SeekFrom::Start(offset)).map_err(message)?;
            let mut bytes = vec![0; length as usize];
            file.read_exact(&mut bytes).map_err(message)?;
            Ok(json!(STANDARD.encode(bytes)))
        }
        "inboxDiscard" => {
            let path = directory(&app)?.join(id(value(&payload, "id")?)?);
            if path.exists() {
                fs::remove_file(path).map_err(message)?;
            }
            Ok(Value::Null)
        }
        "inboxNotify" => {
            reminders::notice(
                &app,
                "Aroga Inbox",
                value(&payload, "name")?,
                "aroga://inbox",
                None,
            );
            Ok(Value::Null)
        }
        "inboxDownloadFolder" => Ok(json!(download_folder(&app)?)),
        "inboxSaveFolder" => {
            let Some(path) = app.dialog().file().blocking_pick_folder() else {
                return Ok(Value::Null);
            };
            let path = path.into_path().map_err(message)?;
            write_file(
                &directory(&app)?.join("downloads.json"),
                &serde_json::to_vec(&path).map_err(message)?,
            )?;
            Ok(json!(path))
        }
        _ => Err("Unsupported Inbox service".into()),
    })
    .await
    .map_err(message)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nested_folder_round_trip_keeps_contents() {
        let dir = std::env::temp_dir().join(format!("Aroga-zip-{}", uuid::Uuid::new_v4()));
        let source = dir.join("source");
        fs::create_dir_all(source.join("course/week/empty")).unwrap();
        fs::write(source.join("course/week/notes.txt"), b"week notes").unwrap();
        fs::write(source.join("readme.txt"), b"root notes").unwrap();
        let archive = dir.join("course.zip");
        zip_folder(&source, File::create(&archive).unwrap()).unwrap();
        let target = dir.join("received");
        unzip(&archive, &target).unwrap();
        assert_eq!(
            fs::read(target.join("course/week/notes.txt")).unwrap(),
            b"week notes"
        );
        assert!(target.join("course/week/empty").is_dir());
        assert_eq!(fs::read(target.join("readme.txt")).unwrap(), b"root notes");
        fs::remove_dir_all(dir).unwrap();
    }
}
