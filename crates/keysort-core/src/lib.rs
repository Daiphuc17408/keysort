pub mod batch;
pub mod duplicates;
pub mod models;
pub mod organizer;
pub mod scanner;

pub use batch::{apply_move_plan, plan_auto_sort, plan_batch_rename, undo_batch, AutoSortMode, PlanMove};
pub use duplicates::{find_duplicates, full_file_hash, partial_file_hash};
pub use models::{DuplicateGroup, KeySortError, MediaItem, MediaKind, MoveRecord, SlotMapping};
pub use organizer::{safe_move_file, unique_destination_path, SortSession};
pub use scanner::{classify_extension, scan_directory, ScanOptions};
