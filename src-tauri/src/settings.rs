use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedSlot {
    pub slot: u8,
    pub label: String,
    pub target_dir: Option<String>,
}

pub fn load_slots(path: &Path) -> Vec<SavedSlot> {
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<SavedSlot>>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_slots(path: &Path, slots: &[SavedSlot]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create config dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(slots)
        .map_err(|e| format!("Failed to serialize slot config: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Failed to write slot config: {e}"))
}
