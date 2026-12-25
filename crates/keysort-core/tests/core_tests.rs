use keysort_core::{
    apply_move_plan, find_duplicates, plan_auto_sort, plan_batch_rename, scan_directory,
    undo_batch, AutoSortMode, KeySortError, MediaKind, ScanOptions, SortSession,
};
use std::fs;
use std::path::PathBuf;
use uuid::Uuid;

struct TempDir(PathBuf);

impl TempDir {
    fn new(prefix: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("{prefix}_{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("create temp dir");
        Self(dir)
    }

    fn path(&self) -> &PathBuf {
        &self.0
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn scans_images_and_videos_including_vietnamese_names() {
    let root = TempDir::new("keysort_scan");
    let sub = root.path().join("Thư mục ảnh");
    fs::create_dir_all(&sub).unwrap();

    fs::write(root.path().join("ảnh đẹp 1.JPG"), b"img1").unwrap();
    fs::write(sub.join("kỷ niệm.webp"), b"img2").unwrap();
    fs::write(sub.join("clip quay thử.mp4"), b"vid1").unwrap();
    fs::write(root.path().join("notes.txt"), b"ignore").unwrap();
    fs::write(root.path().join(".hidden.jpg"), b"ignore").unwrap();

    let items = scan_directory(root.path(), &ScanOptions::default()).unwrap();
    assert_eq!(items.len(), 3);
    assert_eq!(items.iter().filter(|i| i.kind == MediaKind::Image).count(), 2);
    assert_eq!(items.iter().filter(|i| i.kind == MediaKind::Video).count(), 1);
}

#[test]
fn detects_exact_duplicates_and_ignores_same_size_different_content() {
    let root = TempDir::new("keysort_dups");
    fs::write(root.path().join("a.jpg"), b"same-content-12345").unwrap();
    fs::write(root.path().join("a_copy.jpg"), b"same-content-12345").unwrap();
    fs::write(root.path().join("b.jpg"), b"diff-content-12345").unwrap();
    fs::write(root.path().join("c.png"), b"tiny").unwrap();

    let items = scan_directory(root.path(), &ScanOptions::default()).unwrap();
    let groups = find_duplicates(&items).unwrap();

    assert_eq!(groups.len(), 1);
    assert_eq!(groups[0].files.len(), 2);
    assert_eq!(groups[0].wasted_bytes(), b"same-content-12345".len() as u64);
}

#[test]
fn sorts_with_slot_handles_collision_and_undo_redo() {
    let root = TempDir::new("keysort_sort");
    let inbox = root.path().join("inbox");
    let keep = root.path().join("Keep");
    fs::create_dir_all(&inbox).unwrap();
    fs::create_dir_all(&keep).unwrap();

    let existing = keep.join("photo.jpg");
    fs::write(&existing, b"original-keep").unwrap();

    let incoming = inbox.join("photo.jpg");
    fs::write(&incoming, b"new-photo").unwrap();

    let mut session = SortSession::new();
    session.set_slot(1, "Keep", keep.clone()).unwrap();
    assert!(matches!(session.set_slot(0, "Bad", keep.clone()), Err(KeySortError::InvalidSlot(0))));

    let moved = session.move_to_slot(1, &incoming).unwrap();
    assert!(!incoming.exists());
    assert!(moved.to.exists());
    assert_eq!(moved.to.file_name().unwrap().to_string_lossy(), "photo (1).jpg");
    assert_eq!(fs::read(&existing).unwrap(), b"original-keep");
    assert_eq!(session.undo_len(), 1);

    session.undo().unwrap();
    assert!(incoming.exists());
    assert!(!moved.to.exists());
    assert_eq!(session.redo_len(), 1);

    session.redo().unwrap();
    assert!(!incoming.exists());
    assert!(moved.to.exists());
}

#[test]
fn plans_applies_and_undoes_auto_sort_by_media_type() {
    let root = TempDir::new("keysort_autosort");
    let dest = TempDir::new("keysort_autosort_dest");
    fs::write(root.path().join("pic.png"), b"png").unwrap();
    fs::write(root.path().join("vid.mp4"), b"mp4").unwrap();

    let items = scan_directory(root.path(), &ScanOptions::default()).unwrap();
    let plan = plan_auto_sort(&items, dest.path(), AutoSortMode::MediaType);
    assert_eq!(plan.len(), 2);

    let applied = apply_move_plan(&plan).unwrap();
    assert_eq!(applied.len(), 2);
    assert!(dest.path().join("Photos").join("pic.png").exists());
    assert!(dest.path().join("Videos").join("vid.mp4").exists());

    let undone = undo_batch(&applied).unwrap();
    assert_eq!(undone, 2);
    assert!(root.path().join("pic.png").exists());
    assert!(root.path().join("vid.mp4").exists());
}

#[test]
fn plans_and_applies_batch_rename_with_undo() {
    let root = TempDir::new("keysort_rename");
    fs::write(root.path().join("a.jpg"), b"1").unwrap();
    fs::write(root.path().join("b.jpg"), b"2").unwrap();

    let items = scan_directory(root.path(), &ScanOptions::default()).unwrap();
    let plan = plan_batch_rename(&items, "DaLat", 1, 3);
    assert_eq!(plan.len(), 2);
    assert_eq!(plan[0].bucket, "DaLat_001.jpg");
    assert_eq!(plan[1].bucket, "DaLat_002.jpg");

    let applied = apply_move_plan(&plan).unwrap();
    assert!(root.path().join("DaLat_001.jpg").exists());
    assert!(root.path().join("DaLat_002.jpg").exists());

    undo_batch(&applied).unwrap();
    assert!(root.path().join("a.jpg").exists());
    assert!(root.path().join("b.jpg").exists());
}
