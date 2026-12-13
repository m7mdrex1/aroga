use crate::{message, write_file, Desktop, Result};
use chrono::{Datelike, Days, Local, LocalResult, TimeZone, Timelike};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    os::windows::ffi::OsStrExt,
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;
use windows::{
    core::{HSTRING, PCWSTR},
    Data::Xml::Dom::XmlDocument,
    Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_FILENAME, SND_LOOP, SND_NODEFAULT},
    UI::Notifications::{ToastNotification, ToastNotificationManager},
};

#[derive(Clone, Deserialize, Serialize)]
pub struct Task {
    id: String,
    page: String,
    title: String,
    text: String,
    at: i64,
    repeat: String,
    alarm: bool,
}

#[derive(Clone, Deserialize, Serialize)]
pub(crate) struct Reminder {
    task: Task,
    due: Option<i64>,
}

pub type Schedule = BTreeMap<String, Reminder>;
static RINGING: Mutex<Option<(String, Instant)>> = Mutex::new(None);

fn next(task: &Task, now: i64) -> Option<i64> {
    if task.at > now {
        return Some(task.at);
    }
    if task.repeat != "daily" && task.repeat != "weekly" {
        return None;
    }
    let base = Local.timestamp_millis_opt(task.at).single()?;
    let current = Local.timestamp_millis_opt(now).single()?;
    let mut day = current.date_naive();
    let step = if task.repeat == "weekly" {
        let days = (base.weekday().num_days_from_sunday() + 7
            - current.weekday().num_days_from_sunday())
            % 7;
        day = day.checked_add_days(Days::new(days.into()))?;
        7
    } else {
        1
    };
    let time = base.time().with_nanosecond(0)?;
    for _ in 0..3 {
        let local = day.and_time(time);
        for minute in 0..=120 {
            let candidate = local + chrono::Duration::minutes(minute);
            let due = match Local.from_local_datetime(&candidate) {
                LocalResult::Single(date) => date.timestamp_millis(),
                LocalResult::Ambiguous(first, _) => first.timestamp_millis(),
                LocalResult::None => continue,
            };
            if due > now {
                return Some(due);
            }
            break;
        }
        day = day.checked_add_days(Days::new(step))?;
    }
    None
}

fn persist(desktop: &Desktop, schedule: &Schedule) -> Result<()> {
    write_file(
        &desktop.dir.join("reminders.json"),
        &serde_json::to_vec(schedule).map_err(message)?,
    )
}

pub fn sync(desktop: &Desktop, tasks: Vec<Task>) -> Result<()> {
    let now = Local::now().timestamp_millis();
    let mut active = desktop.reminders.lock().unwrap();
    let mut updated = Schedule::new();
    for task in tasks {
        let due = active
            .get(&task.id)
            .filter(|old| old.task.at == task.at && old.task.repeat == task.repeat)
            .map(|old| old.due)
            .unwrap_or_else(|| next(&task, now));
        updated.insert(task.id.clone(), Reminder { task, due });
    }
    persist(desktop, &updated)?;
    *active = updated;
    Ok(())
}

fn escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

pub fn notice(app: &AppHandle, title: &str, body: &str, link: &str, stop: Option<&str>) {
    let controls = stop.map(|url|format!(
        r#"<actions><action content="Stop alarm" activationType="protocol" arguments="{}"/></actions><audio silent="true"/>"#,escape(url)
    )).unwrap_or_default();
    let text = format!(
        r#"<toast activationType="protocol" launch="{}"><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text></binding></visual>{}</toast>"#,
        escape(link),
        escape(title),
        escape(body),
        controls
    );
    let send = || -> windows::core::Result<()> {
        let xml = XmlDocument::new()?;
        xml.LoadXml(&HSTRING::from(text))?;
        let toast = ToastNotification::CreateToastNotification(&xml)?;
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(
            &app.config().identifier,
        ))?
        .Show(&toast)
    };
    if let Err(error) = send() {
        eprintln!("Windows actionable notification was unavailable: {error}");
        let _ = app.notification().builder().title(title).body(body).show();
    }
}

pub fn test_notice(app: &AppHandle) {
    let task = app
        .state::<Desktop>()
        .reminders
        .lock()
        .unwrap()
        .values()
        .next()
        .map(|row| row.task.clone());
    let link = task
        .map(|t| format!("aroga://task/{}/{}", t.page, t.id))
        .unwrap_or_else(|| "aroga://inbox".into());
    notice(app, "Aroga test", "Reminders are working!", &link, None);
}

fn ring(app: &AppHandle, id: &str) {
    let mut current = RINGING.lock().unwrap();
    let custom = app.state::<Desktop>().settings.lock().unwrap().wav.clone();
    let default = std::env::var_os("WINDIR")
        .map(std::path::PathBuf::from)
        .map(|path| path.join("Media").join("Alarm01.wav"));
    for path in [custom, default].into_iter().flatten() {
        let wide: Vec<_> = path.as_os_str().encode_wide().chain([0]).collect();
        let ok = unsafe {
            PlaySoundW(
                PCWSTR(wide.as_ptr()),
                None,
                SND_FILENAME | SND_NODEFAULT | SND_ASYNC | SND_LOOP,
            )
        };
        if ok.as_bool() {
            break;
        }
    }
    *current = Some((id.to_owned(), Instant::now() + Duration::from_secs(600)));
}

pub fn stop(_app: &AppHandle, task: Option<&str>) {
    let mut current = RINGING.lock().unwrap();
    if let Some((id, _)) = current.as_ref() {
        if task.is_none_or(|task| task == id) {
            unsafe {
                let _ = PlaySoundW(PCWSTR::null(), None, SND_ASYNC);
            }
            *current = None;
        }
    }
}

pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        let mut day = Local::now().date_naive();
        let mut last = Local::now().timestamp_millis();
        loop {
            std::thread::sleep(Duration::from_secs(1));
            let now = Local::now();
            let stamp = now.timestamp_millis();
            if clock_changed(day, now.date_naive(), stamp - last) {
                day = now.date_naive();
                let _ = app.emit("aroga-clock", ());
            }
            last = stamp;
            let desktop = app.state::<Desktop>();
            let due: Vec<_> = {
                let mut rows = desktop.reminders.lock().unwrap();
                let mut due = Vec::new();
                for row in rows.values_mut() {
                    if row.due.is_some_and(|due| due <= stamp) {
                        due.push(row.task.clone());
                        row.due = next(&row.task, stamp);
                    }
                }
                if !due.is_empty() {
                    if let Err(err) = persist(&desktop, &rows) {
                        eprintln!("Reminder state: {err}");
                    }
                }
                due
            };
            if RINGING
                .lock()
                .unwrap()
                .as_ref()
                .is_some_and(|(_, end)| Instant::now() >= *end)
            {
                stop(&app, None);
            }
            for task in due {
                let link = format!("aroga://task/{}/{}", task.page, task.id);
                let stop = task.alarm.then(|| format!("aroga://stop/{}", task.id));
                if task.alarm {
                    ring(&app, &task.id);
                }
                notice(&app, &task.text, &task.title, &link, stop.as_deref());
            }
        }
    });
}

fn clock_changed(previous: chrono::NaiveDate, current: chrono::NaiveDate, elapsed: i64) -> bool {
    previous != current || !(0..=15_000).contains(&elapsed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clock_notices_midnight_wake_and_manual_time_changes() {
        let day = chrono::NaiveDate::from_ymd_opt(2026, 12, 10).unwrap();
        let tomorrow = day.succ_opt().unwrap();
        assert!(!clock_changed(day, day, 1000));
        assert!(clock_changed(day, tomorrow, 1000));
        assert!(clock_changed(day, day, 45000));
        assert!(clock_changed(day, day, -1200));
    }
}
