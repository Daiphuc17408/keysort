use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum KeySortError {
    #[error("I/O error at {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("Source file does not exist: {0}")]
    MissingSource(PathBuf),
    #[error("Invalid slot number {0}: must be between 1 and 9")]
    InvalidSlot(u8),
    #[error("Slot {0} is not mapped to any target folder")]
    UnmappedSlot(u8),
    #[error("Nothing to undo")]
    EmptyUndoStack,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MediaKind {
    Image,
    Video,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MediaItem {
    pub path: PathBuf,
    pub file_name: String,
    pub extension: String,
    pub kind: MediaKind,
    pub size_bytes: u64,
    pub modified_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DuplicateGroup {
    pub hash_hex: String,
    pub size_bytes: u64,
    pub files: Vec<MediaItem>,
}

impl DuplicateGroup {
    pub fn wasted_bytes(&self) -> u64 {
        if self.files.len() <= 1 {
            0
        } else {
            self.size_bytes.saturating_mul((self.files.len() - 1) as u64)
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SlotMapping {
    pub slot: u8,
    pub label: String,
    pub target_dir: PathBuf,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MoveRecord {
    pub id: Uuid,
    pub slot: Option<u8>,
    pub from: PathBuf,
    pub to: PathBuf,
    pub timestamp: DateTime<Utc>,
}
