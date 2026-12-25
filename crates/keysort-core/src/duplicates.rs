use crate::models::{DuplicateGroup, KeySortError, MediaItem};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;

const PARTIAL_HASH_BYTES: usize = 64 * 1024;
const CHUNK_SIZE: usize = 64 * 1024;

fn hash_bytes_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    bytes_to_hex(&hasher.finalize())
}

fn bytes_to_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

pub fn partial_file_hash(path: &Path) -> Result<String, KeySortError> {
    let file = File::open(path).map_err(|source| KeySortError::Io {
        path: path.to_path_buf(),
        source,
    })?;
    let mut reader = BufReader::new(file);
    let mut buffer = vec![0u8; PARTIAL_HASH_BYTES];
    let n = reader.read(&mut buffer).map_err(|source| KeySortError::Io {
        path: path.to_path_buf(),
        source,
    })?;
    Ok(hash_bytes_hex(&buffer[..n]))
}

pub fn full_file_hash(path: &Path) -> Result<String, KeySortError> {
    let file = File::open(path).map_err(|source| KeySortError::Io {
        path: path.to_path_buf(),
        source,
    })?;
    let mut reader = BufReader::new(file);
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; CHUNK_SIZE];

    loop {
        let n = reader.read(&mut buffer).map_err(|source| KeySortError::Io {
            path: path.to_path_buf(),
            source,
        })?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
    }
    Ok(bytes_to_hex(&hasher.finalize()))
}

/// Three-stage duplicate detection:
/// 1. Group by exact file size
/// 2. Group size-collisions by first 64 KiB hash
/// 3. Verify partial-hash collisions with full-file SHA-256
pub fn find_duplicates(items: &[MediaItem]) -> Result<Vec<DuplicateGroup>, KeySortError> {
    let mut by_size: HashMap<u64, Vec<&MediaItem>> = HashMap::new();
    for item in items {
        by_size.entry(item.size_bytes).or_default().push(item);
    }

    let mut groups = Vec::new();

    for (size_bytes, same_size) in by_size {
        if same_size.len() < 2 {
            continue;
        }

        let mut by_partial: HashMap<String, Vec<&MediaItem>> = HashMap::new();
        for item in same_size {
            let p_hash = partial_file_hash(&item.path)?;
            by_partial.entry(p_hash).or_default().push(item);
        }

        for (_, same_partial) in by_partial {
            if same_partial.len() < 2 {
                continue;
            }

            let mut by_full: HashMap<String, Vec<MediaItem>> = HashMap::new();
            for item in same_partial {
                let f_hash = full_file_hash(&item.path)?;
                by_full.entry(f_hash).or_default().push(item.clone());
            }

            for (hash_hex, mut files) in by_full {
                if files.len() >= 2 {
                    files.sort_by(|a, b| a.path.cmp(&b.path));
                    groups.push(DuplicateGroup {
                        hash_hex,
                        size_bytes,
                        files,
                    });
                }
            }
        }
    }

    groups.sort_by(|a, b| b.wasted_bytes().cmp(&a.wasted_bytes()));
    Ok(groups)
}
