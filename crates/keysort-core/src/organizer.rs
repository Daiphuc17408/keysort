use crate::models::{KeySortError, MoveRecord, SlotMapping};
use chrono::Utc;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

/// Generates a non-colliding path inside `target_dir`, e.g. `photo (1).jpg`.
pub fn unique_destination_path(target_dir: &Path, source_file: &Path) -> PathBuf {
    let file_name = source_file
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "file".to_string());

    let candidate = target_dir.join(&file_name);
    if !candidate.exists() {
        return candidate;
    }

    let stem = source_file
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "file".to_string());
    let ext = source_file
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()));

    let mut counter = 1u32;
    loop {
        let next_name = match &ext {
            Some(e) => format!("{stem} ({counter}){e}"),
            None => format!("{stem} ({counter})"),
        };
        let next_path = target_dir.join(next_name);
        if !next_path.exists() {
            return next_path;
        }
        counter += 1;
    }
}

/// Moves a file safely across directories and filesystems.
/// Falls back to copy + remove if rename fails across different drives/mount points.
pub fn safe_move_file(from: &Path, to: &Path) -> Result<(), KeySortError> {
    if !from.exists() {
        return Err(KeySortError::MissingSource(from.to_path_buf()));
    }
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|source| KeySortError::Io {
            path: parent.to_path_buf(),
            source,
        })?;
    }

    match fs::rename(from, to) {
        Ok(()) => Ok(()),
        Err(_) => {
            fs::copy(from, to).map_err(|source| KeySortError::Io {
                path: to.to_path_buf(),
                source,
            })?;
            fs::remove_file(from).map_err(|source| KeySortError::Io {
                path: from.to_path_buf(),
                source,
            })?;
            Ok(())
        }
    }
}

#[derive(Debug, Default)]
pub struct SortSession {
    slots: HashMap<u8, SlotMapping>,
    undo_stack: Vec<MoveRecord>,
    redo_stack: Vec<MoveRecord>,
}

impl SortSession {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set_slot(&mut self, slot: u8, label: impl Into<String>, target_dir: PathBuf) -> Result<(), KeySortError> {
        if !(1..=9).contains(&slot) {
            return Err(KeySortError::InvalidSlot(slot));
        }
        self.slots.insert(
            slot,
            SlotMapping {
                slot,
                label: label.into(),
                target_dir,
            },
        );
        Ok(())
    }

    pub fn get_slot(&self, slot: u8) -> Option<&SlotMapping> {
        self.slots.get(&slot)
    }

    pub fn move_to_slot(&mut self, slot: u8, source: &Path) -> Result<MoveRecord, KeySortError> {
        let mapping = self.slots.get(&slot).ok_or(KeySortError::UnmappedSlot(slot))?;
        let target_dir = mapping.target_dir.clone();
        fs::create_dir_all(&target_dir).map_err(|source_err| KeySortError::Io {
            path: target_dir.clone(),
            source: source_err,
        })?;

        let dest = unique_destination_path(&target_dir, source);
        safe_move_file(source, &dest)?;

        let record = MoveRecord {
            id: Uuid::new_v4(),
            slot: Some(slot),
            from: source.to_path_buf(),
            to: dest,
            timestamp: Utc::now(),
        };

        self.undo_stack.push(record.clone());
        self.redo_stack.clear();
        Ok(record)
    }

    pub fn undo(&mut self) -> Result<MoveRecord, KeySortError> {
        let last = self.undo_stack.pop().ok_or(KeySortError::EmptyUndoStack)?;
        safe_move_file(&last.to, &last.from)?;
        self.redo_stack.push(last.clone());
        Ok(last)
    }

    pub fn redo(&mut self) -> Result<MoveRecord, KeySortError> {
        let next = self.redo_stack.pop().ok_or(KeySortError::EmptyUndoStack)?;
        safe_move_file(&next.from, &next.to)?;
        self.undo_stack.push(next.clone());
        Ok(next)
    }

    pub fn undo_len(&self) -> usize {
        self.undo_stack.len()
    }

    pub fn redo_len(&self) -> usize {
        self.redo_stack.len()
    }
}
