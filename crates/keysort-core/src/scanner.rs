use crate::models::{KeySortError, MediaItem, MediaKind};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::path::Path;
use walkdir::WalkDir;

const IMAGE_EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff", "avif", "heic", "heif",
];

const VIDEO_EXTENSIONS: &[&str] = &["mp4", "mkv", "mov", "avi", "webm", "m4v", "wmv"];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanOptions {
    pub recursive: bool,
    pub include_images: bool,
    pub include_videos: bool,
    pub skip_hidden: bool,
}

impl Default for ScanOptions {
    fn default() -> Self {
        Self {
            recursive: true,
            include_images: true,
            include_videos: true,
            skip_hidden: true,
        }
    }
}

pub fn classify_extension(ext: &str) -> Option<MediaKind> {
    let lower = ext.to_ascii_lowercase();
    if IMAGE_EXTENSIONS.contains(&lower.as_str()) {
        Some(MediaKind::Image)
    } else if VIDEO_EXTENSIONS.contains(&lower.as_str()) {
        Some(MediaKind::Video)
    } else {
        None
    }
}

fn is_hidden(path: &Path) -> bool {
    path.file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.starts_with('.'))
        .unwrap_or(false)
}

pub fn scan_directory(root: &Path, options: &ScanOptions) -> Result<Vec<MediaItem>, KeySortError> {
    if !root.exists() {
        return Err(KeySortError::MissingSource(root.to_path_buf()));
    }

    let max_depth = if options.recursive { usize::MAX } else { 1 };
    let mut items = Vec::new();

    let walker = WalkDir::new(root)
        .min_depth(1)
        .max_depth(max_depth)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            if options.skip_hidden && entry.depth() > 0 && is_hidden(entry.path()) {
                return false;
            }
            true
        });

    for entry in walker.filter_map(Result::ok) {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = match path.extension().and_then(|e| e.to_str()) {
            Some(e) => e.to_ascii_lowercase(),
            None => continue,
        };
        let kind = match classify_extension(&ext) {
            Some(MediaKind::Image) if options.include_images => MediaKind::Image,
            Some(MediaKind::Video) if options.include_videos => MediaKind::Video,
            _ => continue,
        };

        let metadata = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let modified_at = metadata.modified().ok().map(DateTime::<Utc>::from);
        let file_name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();

        items.push(MediaItem {
            path: path.to_path_buf(),
            file_name,
            extension: ext,
            kind,
            size_bytes: metadata.len(),
            modified_at,
        });
    }

    items.sort_by(|a, b| a.file_name.to_lowercase().cmp(&b.file_name.to_lowercase()));
    Ok(items)
}
