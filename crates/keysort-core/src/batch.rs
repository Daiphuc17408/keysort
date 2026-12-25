use crate::models::{KeySortError, MediaItem, MediaKind, MoveRecord};
use crate::organizer::{safe_move_file, unique_destination_path};
use chrono::{Datelike, Utc};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AutoSortMode {
    YearMonth,
    MediaType,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlanMove {
    pub from: PathBuf,
    pub to: PathBuf,
    pub bucket: String,
}

/// Computes a non-destructive preview of where each media item would be moved.
pub fn plan_auto_sort(items: &[MediaItem], dest_root: &Path, mode: AutoSortMode) -> Vec<PlanMove> {
    let mut plan = Vec::with_capacity(items.len());

    for item in items {
        let bucket = match mode {
            AutoSortMode::YearMonth => match item.modified_at {
                Some(dt) => format!("{:04}/{:02}", dt.year(), dt.month()),
                None => "Unknown Date".to_string(),
            },
            AutoSortMode::MediaType => match item.kind {
                MediaKind::Image => "Photos".to_string(),
                MediaKind::Video => "Videos".to_string(),
            },
        };

        let target_dir = dest_root.join(&bucket);
        let to = target_dir.join(&item.file_name);
        if item.path == to {
            continue;
        }
        plan.push(PlanMove {
            from: item.path.clone(),
            to,
            bucket,
        });
    }

    plan
}

/// Computes a non-destructive preview of sequential batch renaming (e.g. `Trip_001.jpg`).
pub fn plan_batch_rename(
    items: &[MediaItem],
    prefix: &str,
    start_index: usize,
    padding: usize,
) -> Vec<PlanMove> {
    let clean_prefix = prefix.trim();
    let safe_padding = padding.clamp(1, 6);
    let mut plan = Vec::with_capacity(items.len());

    for (offset, item) in items.iter().enumerate() {
        let parent = match item.path.parent() {
            Some(p) => p,
            None => continue,
        };
        let num = start_index + offset;
        let new_name = if clean_prefix.is_empty() {
            format!("{num:0safe_padding$}.{}", item.extension)
        } else {
            format!("{clean_prefix}_{num:0safe_padding$}.{}", item.extension)
        };
        let to = parent.join(&new_name);
        if item.path == to {
            continue;
        }
        plan.push(PlanMove {
            from: item.path.clone(),
            to,
            bucket: new_name,
        });
    }

    plan
}

/// Executes a move plan safely with automatic collision renaming (`file (1).ext`).
/// Returns `MoveRecord` entries so the entire batch can be undone in one click.
pub fn apply_move_plan(plan: &[PlanMove]) -> Result<Vec<MoveRecord>, KeySortError> {
    let mut applied = Vec::with_capacity(plan.len());

    for step in plan {
        if !step.from.exists() {
            continue;
        }
        let target_dir = match step.to.parent() {
            Some(p) => p,
            None => continue,
        };
        let dest = if step.to.exists() && step.to != step.from {
            unique_destination_path(target_dir, &step.to)
        } else {
            step.to.clone()
        };

        safe_move_file(&step.from, &dest)?;
        applied.push(MoveRecord {
            id: Uuid::new_v4(),
            slot: None,
            from: step.from.clone(),
            to: dest,
            timestamp: Utc::now(),
        });
    }

    Ok(applied)
}

/// Reverses a previously applied batch in reverse order so collisions unwind cleanly.
pub fn undo_batch(records: &[MoveRecord]) -> Result<usize, KeySortError> {
    let mut undone = 0usize;
    for rec in records.iter().rev() {
        if rec.to.exists() {
            safe_move_file(&rec.to, &rec.from)?;
            undone += 1;
        }
    }
    Ok(undone)
}
