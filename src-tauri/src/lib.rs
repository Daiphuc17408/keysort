mod license;
mod settings;

use keysort_core::{
    apply_move_plan, find_duplicates, plan_auto_sort, plan_batch_rename, scan_directory,
    undo_batch, AutoSortMode, DuplicateGroup, MediaItem, MoveRecord, PlanMove, ScanOptions,
    SortSession,
};
use license::{
    activate_license_key, deactivate_license, load_license, load_security_config,
    push_security_event, reverify_license_key, save_license, save_security_config, sync_trial_state,
    LicenseState, SecurityConfig,
};
use settings::{load_slots, save_slots, SavedSlot};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

struct AppState {
    session: Mutex<SortSession>,
    last_batch: Mutex<Vec<MoveRecord>>,
    license: Mutex<LicenseState>,
    license_path: PathBuf,
    slots_path: PathBuf,
    security_path: PathBuf,
    trial_path: PathBuf,
}

#[tauri::command]
fn scan_folder(path: String, recursive: bool) -> Result<Vec<MediaItem>, String> {
    let options = ScanOptions {
        recursive,
        include_images: true,
        include_videos: true,
        skip_hidden: true,
    };
    scan_directory(&PathBuf::from(path), &options).map_err(|e| e.to_string())
}

#[tauri::command]
fn find_duplicate_groups(items: Vec<MediaItem>) -> Result<Vec<DuplicateGroup>, String> {
    find_duplicates(&items).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_saved_slots(state: State<'_, AppState>) -> Result<Vec<SavedSlot>, String> {
    let saved = load_slots(&state.slots_path);
    let max_slots = state.license.lock().map_err(|e| e.to_string())?.max_slots;
    let mut session = state.session.lock().map_err(|e| e.to_string())?;
    for entry in &saved {
        if entry.slot >= 1 && entry.slot <= max_slots {
            if let Some(dir) = &entry.target_dir {
                let _ = session.set_slot(entry.slot, entry.label.clone(), PathBuf::from(dir));
            }
        }
    }
    Ok(saved)
}

#[tauri::command]
fn save_saved_slots(state: State<'_, AppState>, slots: Vec<SavedSlot>) -> Result<(), String> {
    save_slots(&state.slots_path, &slots)
}

#[tauri::command]
fn set_slot_mapping(
    state: State<'_, AppState>,
    slot: u8,
    label: String,
    target_dir: String,
) -> Result<(), String> {
    let max_slots = state.license.lock().map_err(|e| e.to_string())?.max_slots;
    if slot > max_slots {
        return Err("Your 7-day free trial has ended. Activate KeySort Pro (lifetime license) to continue.".to_string());
    }

    let mut session = state.session.lock().map_err(|e| e.to_string())?;
    session
        .set_slot(slot, label, PathBuf::from(target_dir))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn move_item_to_slot(
    state: State<'_, AppState>,
    slot: u8,
    source_path: String,
) -> Result<MoveRecord, String> {
    let max_slots = state.license.lock().map_err(|e| e.to_string())?.max_slots;
    if slot > max_slots {
        return Err("Your 7-day free trial has ended. Activate KeySort Pro (lifetime license) to continue.".to_string());
    }

    let mut session = state.session.lock().map_err(|e| e.to_string())?;
    session
        .move_to_slot(slot, &PathBuf::from(source_path))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn undo_last_move(state: State<'_, AppState>) -> Result<MoveRecord, String> {
    let mut session = state.session.lock().map_err(|e| e.to_string())?;
    session.undo().map_err(|e| e.to_string())
}

#[tauri::command]
fn redo_last_move(state: State<'_, AppState>) -> Result<MoveRecord, String> {
    let mut session = state.session.lock().map_err(|e| e.to_string())?;
    session.redo().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_history_counts(state: State<'_, AppState>) -> Result<(usize, usize), String> {
    let session = state.session.lock().map_err(|e| e.to_string())?;
    Ok((session.undo_len(), session.redo_len()))
}

#[tauri::command]
fn preview_auto_sort(
    items: Vec<MediaItem>,
    dest_root: String,
    mode: AutoSortMode,
) -> Result<Vec<PlanMove>, String> {
    Ok(plan_auto_sort(&items, &PathBuf::from(dest_root), mode))
}

#[tauri::command]
fn preview_batch_rename(
    items: Vec<MediaItem>,
    prefix: String,
    start_index: usize,
    padding: usize,
) -> Result<Vec<PlanMove>, String> {
    Ok(plan_batch_rename(&items, &prefix, start_index, padding))
}

#[tauri::command]
fn apply_batch_plan(
    state: State<'_, AppState>,
    plan: Vec<PlanMove>,
) -> Result<usize, String> {
    let unlocked = state.license.lock().map_err(|e| e.to_string())?.is_unlocked();
    if !unlocked {
        return Err("Your 7-day free trial has ended. Activate KeySort Pro (lifetime license) to apply Auto-Sort & Batch Rename.".to_string());
    }
    let applied = apply_move_plan(&plan).map_err(|e| e.to_string())?;
    let count = applied.len();
    let mut last = state.last_batch.lock().map_err(|e| e.to_string())?;
    *last = applied;
    Ok(count)
}

#[tauri::command]
fn undo_last_batch(state: State<'_, AppState>) -> Result<usize, String> {
    let mut last = state.last_batch.lock().map_err(|e| e.to_string())?;
    if last.is_empty() {
        return Err("No batch operation to undo.".to_string());
    }
    let undone = undo_batch(&last).map_err(|e| e.to_string())?;
    last.clear();
    Ok(undone)
}

#[tauri::command]
fn trash_file(path: String) -> Result<(), String> {
    trash::delete(&path).map_err(|e| format!("Failed to move file to trash: {e}"))
}

#[tauri::command]
fn trash_files(state: State<'_, AppState>, paths: Vec<String>) -> Result<usize, String> {
    let unlocked = state.license.lock().map_err(|e| e.to_string())?.is_unlocked();
    if !unlocked {
        return Err("Your 7-day free trial has ended. Activate KeySort Pro (lifetime license) for one-click duplicate cleanup.".to_string());
    }
    let mut trashed = 0usize;
    for path in paths {
        if PathBuf::from(&path).exists() {
            trash::delete(&path).map_err(|e| format!("Failed to trash {path}: {e}"))?;
            trashed += 1;
        }
    }
    Ok(trashed)
}

#[tauri::command]
fn get_license_status(state: State<'_, AppState>) -> Result<LicenseState, String> {
    let mut lic = state.license.lock().map_err(|e| e.to_string())?;
    sync_trial_state(&mut lic, &state.trial_path);
    Ok(lic.clone())
}

#[tauri::command]
fn activate_license(state: State<'_, AppState>, key: String) -> Result<LicenseState, String> {
    let updated = activate_license_key(&state.license_path, &state.security_path, &key)?;
    let mut lic = state.license.lock().map_err(|e| e.to_string())?;
    *lic = updated.clone();
    Ok(updated)
}

#[tauri::command]
fn deactivate_pro(state: State<'_, AppState>) -> Result<LicenseState, String> {
    let mut updated = deactivate_license(&state.license_path)?;
    sync_trial_state(&mut updated, &state.trial_path);
    let _ = push_security_event(&state.security_path, "deactivated", "License deactivated on this device.");
    let mut lic = state.license.lock().map_err(|e| e.to_string())?;
    *lic = updated.clone();
    Ok(updated)
}

#[tauri::command]
fn get_security_settings(state: State<'_, AppState>) -> Result<SecurityConfig, String> {
    Ok(load_security_config(&state.security_path))
}

#[tauri::command]
fn save_security_settings(
    state: State<'_, AppState>,
    owner_email: Option<String>,
    relay_api_url: Option<String>,
    alert_on_new_device: bool,
) -> Result<SecurityConfig, String> {
    let mut cfg = load_security_config(&state.security_path);
    cfg.owner_email = owner_email.map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
    cfg.relay_api_url = relay_api_url.map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
    if let Some(ref url) = cfg.relay_api_url {
        if !url.starts_with("https://") {
            return Err("Relay API URL must start with https://".to_string());
        }
    }
    cfg.alert_on_new_device = alert_on_new_device;
    save_security_config(&state.security_path, &cfg)?;
    let updated_cfg = push_security_event(
        &state.security_path,
        "settings",
        "Updated account email / API security settings.",
    )?;
    Ok(updated_cfg)
}

#[tauri::command]
fn reverify_license(state: State<'_, AppState>, key: String) -> Result<LicenseState, String> {
    let updated = reverify_license_key(&state.license_path, &state.security_path, &key)?;
    let mut lic = state.license.lock().map_err(|e| e.to_string())?;
    *lic = updated.clone();
    Ok(updated)
}

#[tauri::command]
fn acknowledge_security_alert(
    state: State<'_, AppState>,
    is_owner: bool,
) -> Result<LicenseState, String> {
    if is_owner {
        let mut lic = state.license.lock().map_err(|e| e.to_string())?;
        lic.suspicious_alert = None;
        save_license(&state.license_path, &lic)?;
        let _ = push_security_event(
            &state.security_path,
            "confirmed",
            "Owner confirmed recent login activity.",
        );
        Ok(lic.clone())
    } else {
        let mut updated = deactivate_license(&state.license_path)?;
        sync_trial_state(&mut updated, &state.trial_path);
        let _ = push_security_event(
            &state.security_path,
            "locked",
            "User flagged unauthorized login — local session disabled.",
        );
        let mut lic = state.license.lock().map_err(|e| e.to_string())?;
        *lic = updated.clone();
        Ok(updated)
    }
}


#[tauri::command]
fn open_local_folder(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() || !target.is_dir() {
        return Err("Folder does not exist.".to_string());
    }
    #[cfg(target_os = "linux")]
    let status = std::process::Command::new("xdg-open").arg(&target).spawn();
    #[cfg(target_os = "windows")]
    let status = std::process::Command::new("explorer").arg(&target).spawn();
    #[cfg(target_os = "macos")]
    let status = std::process::Command::new("open").arg(&target).spawn();
    status.map(|_| ()).map_err(|e| format!("Failed to open folder: {e}"))
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Only https:// links are allowed.".to_string());
    }
    #[cfg(target_os = "linux")]
    let status = std::process::Command::new("xdg-open").arg(&url).spawn();
    #[cfg(target_os = "windows")]
    let status = std::process::Command::new("cmd").args(["/C", "start", "", &url]).spawn();
    #[cfg(target_os = "macos")]
    let status = std::process::Command::new("open").arg(&url).spawn();
    status.map(|_| ()).map_err(|e| format!("Failed to open browser: {e}"))
}

fn resolve_data_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("keysort"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = resolve_data_dir(app.handle());
            let license_path = data_dir.join("license.json");
            let slots_path = data_dir.join("slots.json");
            let security_path = data_dir.join("security.json");
            let trial_path = data_dir.join("trial.json");
            let mut loaded_license = load_license(&license_path);
            sync_trial_state(&mut loaded_license, &trial_path);
            app.manage(AppState {
                session: Mutex::new(SortSession::new()),
                last_batch: Mutex::new(Vec::new()),
                license: Mutex::new(loaded_license),
                license_path,
                slots_path,
                security_path,
                trial_path,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            scan_folder,
            find_duplicate_groups,
            load_saved_slots,
            save_saved_slots,
            set_slot_mapping,
            move_item_to_slot,
            undo_last_move,
            redo_last_move,
            get_history_counts,
            preview_auto_sort,
            preview_batch_rename,
            apply_batch_plan,
            undo_last_batch,
            trash_file,
            trash_files,
            get_license_status,
            activate_license,
            deactivate_pro,
            get_security_settings,
            save_security_settings,
            reverify_license,
            acknowledge_security_alert,
            open_external_url,
            open_local_folder,
        ])
        .run(tauri::generate_context!())
        .expect("error while running KeySort");
}
