import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  CopyCheck,
  ExternalLink,
  FolderOpen,
  Images,
  KeyRound,
  Lock,
  Pencil,
  Redo2,
  RefreshCw,
  RotateCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  AutoSortMode,
  DuplicateGroup,
  LicenseState,
  MediaItem,
  MoveRecord,
  PlanMove,
  SecurityConfig,
  SlotConfig,
} from "./types";

const CHECKOUT_URL = "https://phucster80.gumroad.com/l/keysort-pro";

const INITIAL_SLOTS: SlotConfig[] = Array.from({ length: 9 }, (_, i) => ({
  slot: i + 1,
  label: i === 0 ? "Keep" : i === 1 ? "Best" : i === 2 ? "Review" : `Folder ${i + 1}`,
  targetDir: null,
}));

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function folderBaseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

function pickKeepFile(group: DuplicateGroup, rule: "oldest" | "first"): string {
  if (rule === "oldest") {
    const sorted = [...group.files].sort((a, b) => {
      const ta = a.modified_at ? Date.parse(a.modified_at) : Number.MAX_SAFE_INTEGER;
      const tb = b.modified_at ? Date.parse(b.modified_at) : Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });
    return sorted[0]?.path ?? group.files[0].path;
  }
  return group.files[0].path;
}

type Lang = "en" | "vi";

const UI_TEXT = {
  en: {
    openFolder: "Open Folder",
    sort: "Sort",
    duplicates: "Duplicates",
    autoSort: "Auto-Sort",
    setFolder: "Set folder",
    upgrade: "Upgrade",
    pro: "Pro",
    trialLabel: "Trial",
    daysLeft: "d left",
    trialEnded: "Trial ended",
    language: "Language",
    openDest: "Open Destination Folder",
    settingsTitle: "Account, API & Security",
    settingsSub: "Manage owner email, active device, relay API, and login alerts",
    saveSettings: "Save Settings",
    checkNow: "Check",
    unsafeFolder: "Safety warning: don't choose your source folder or a code folder (src-tauri / node_modules).",
    keysLabel: "Keys 1–9",
    loadPreset: "Load preset…",
    savePreset: "+ Save Preset",
    deletePreset: "Delete preset",
    promptPreset: "Save current 1–9 folders as preset name:",
    shortcutsHint: "C: Compare • R: Rotate • +/-/0: Zoom • Del: Trash • Ctrl+Z: Undo",
    all: "All",
    photos: "Photos",
    videos: "Videos",
    emptyTitle: "Sort, compare & clean thousands of photos offline",
    emptySub: "Keys 1–9 sorting • Visual duplicate cleaner • Auto-Sort by Date • Batch Rename • Undo/Redo",
    openMediaBtn: "Open Media Folder",
    thisDevice: "This Device & License",
    emailApi: "Email & Verification API",
    checkTitle: "Check License Status Now",
    checkSub: "Re-checks Gumroad/Relay without consuming an activation slot.",
    activityTitle: "Recent Security Activity",
    noActivity: "No security events recorded yet.",
    deactivateDevice: "Deactivate & Sign Out This Device",
    buyOnline: "Buy Key Online — Lifetime",
    activate: "Activate",
    splashWelcome: "Welcome to KeySort",
    splashTagline: "Your fast, private, offline photo & video sorter",
    splashHint: "Click anywhere to continue",
    welcomeBadge: "Welcome • Offline & Private",
    step1Title: "Keys 1–9 Sort",
    step1Desc: "Move files straight to your folders",
    step2Title: "Duplicate Cleaner",
    step2Desc: "Find & trash exact copies safely",
    step3Title: "Auto-Sort",
    step3Desc: "Group by date or batch rename",
  },
  vi: {
    openFolder: "Mở thư mục",
    sort: "Phân loại",
    duplicates: "Trùng lặp",
    autoSort: "Tự sắp xếp",
    setFolder: "Chọn chỗ lưu",
    upgrade: "Nâng cấp",
    pro: "Pro",
    trialLabel: "Dùng thử",
    daysLeft: " ngày",
    trialEnded: "Hết hạn",
    language: "Ngôn ngữ",
    openDest: "Mở thư mục đích",
    settingsTitle: "Tài khoản, API & Bảo mật",
    settingsSub: "Quản lý email, thiết bị đang dùng, Relay API và cảnh báo đăng nhập",
    saveSettings: "Lưu cài đặt",
    checkNow: "Kiểm tra",
    unsafeFolder: "Cảnh báo an toàn: không chọn trùng thư mục nguồn hoặc thư mục code (src-tauri / node_modules).",
    keysLabel: "Phím 1–9",
    loadPreset: "Chọn bộ phím…",
    savePreset: "+ Lưu bộ phím",
    deletePreset: "Xóa bộ phím",
    promptPreset: "Đặt tên cho bộ 9 thư mục hiện tại:",
    shortcutsHint: "C: So sánh • R: Xoay • +/-/0: Phóng to • Del: Thùng rác • Ctrl+Z: Hoàn tác",
    all: "Tất cả",
    photos: "Ảnh",
    videos: "Video",
    emptyTitle: "Phân loại, so sánh & dọn hàng nghìn ảnh offline",
    emptySub: "Phím tắt 1–9 • Dọn ảnh trùng • Tự sắp xếp theo ngày • Đổi tên hàng loạt • Hoàn tác",
    openMediaBtn: "Mở thư mục ảnh/video",
    thisDevice: "Thiết bị & Bản quyền",
    emailApi: "Email & API xác thực",
    checkTitle: "Kiểm tra trạng thái key",
    checkSub: "Đối chiếu lại với Gumroad/Relay mà không tốn lượt kích hoạt.",
    activityTitle: "Nhật ký bảo mật gần đây",
    noActivity: "Chưa có sự kiện bảo mật nào.",
    deactivateDevice: "Đăng xuất & gỡ bản quyền máy này",
    buyOnline: "Mua Key — Bản quyền trọn đời",
    activate: "Kích hoạt",
    splashWelcome: "Chào mừng bạn đến với KeySort",
    splashTagline: "Trình phân loại ảnh & video offline — nhanh gọn & riêng tư",
    splashHint: "Nhấp bất kỳ đâu để tiếp tục",
    welcomeBadge: "Chào mừng • Offline & Riêng tư",
    step1Title: "Phím 1–9 siêu nhanh",
    step1Desc: "Chuyển ảnh thẳng vào thư mục đích",
    step2Title: "Dọn ảnh trùng",
    step2Desc: "Tìm & đưa bản trùng vào thùng rác an toàn",
    step3Title: "Tự sắp xếp",
    step3Desc: "Chia theo năm/tháng & đổi tên hàng loạt",
  },
} as const;

export default function App() {
  const [view, setView] = useState<"sort" | "duplicates" | "organize">("sort");
  const [sourceFolder, setSourceFolder] = useState<string | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [compareMode, setCompareMode] = useState(false);
  const [mediaFilter, setMediaFilter] = useState<"all" | "image" | "video">("all");
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [imageDim, setImageDim] = useState<{ w: number; h: number } | null>(null);
  const [activePresetName, setActivePresetName] = useState<string>("");
  const [presets, setPresets] = useState<Array<{ name: string; slots: SlotConfig[] }>>(() => {
    try {
      const raw = localStorage.getItem("keysort_slot_presets");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [slots, setSlots] = useState<SlotConfig[]>(INITIAL_SLOTS);
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([]);
  const [keepRule, setKeepRule] = useState<"oldest" | "first">("oldest");
  const [scanningDups, setScanningDups] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [hasBatchUndo, setHasBatchUndo] = useState(false);
  const [lastBatchDest, setLastBatchDest] = useState<string | null>(null);
  const [slotCounts, setSlotCounts] = useState<Record<number, number>>({});
  const [lang, setLang] = useState<Lang>(() => {
    try {
      return localStorage.getItem("keysort_lang") === "vi" ? "vi" : "en";
    } catch {
      return "en";
    }
  });
  const t = UI_TEXT[lang];
  const toggleLang = useCallback((next: Lang) => {
    setLang(next);
    try {
      localStorage.setItem("keysort_lang", next);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Organize / Auto-Sort / Batch Rename state
  const [organizeTool, setOrganizeTool] = useState<"auto_sort" | "rename">("auto_sort");
  const [autoSortMode, setAutoSortMode] = useState<AutoSortMode>("year_month");
  const [autoSortDest, setAutoSortDest] = useState<string | null>(null);
  const [renamePrefix, setRenamePrefix] = useState("Trip");
  const [renameStart, setRenameStart] = useState(1);
  const [renamePadding, setRenamePadding] = useState(3);
  const [previewPlan, setPreviewPlan] = useState<PlanMove[]>([]);

  const [license, setLicense] = useState<LicenseState>({
    is_pro: false,
    masked_key: null,
    email: null,
    device_id: "",
    device_name: "",
    uses_count: null,
    last_location: null,
    last_ip: null,
    activated_at: null,
    last_verified_at: null,
    suspicious_alert: null,
    max_slots: 9,
    trial_active: true,
    trial_days_left: 7,
    trial_expired: false,
    trial_ends_at: null,
  });
  const hasAccess = license.is_pro || license.trial_active;
  const [security, setSecurity] = useState<SecurityConfig>({
    owner_email: null,
    relay_api_url: null,
    alert_on_new_device: true,
    security_log: [],
  });
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [ownerEmailInput, setOwnerEmailInput] = useState("");
  const [relayUrlInput, setRelayUrlInput] = useState("");
  const [alertToggle, setAlertToggle] = useState(true);
  const [reverifyKeyInput, setReverifyKeyInput] = useState("");
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [licenseInput, setLicenseInput] = useState("");
  const [licenseError, setLicenseError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [splashFading, setSplashFading] = useState(false);
  const actionBusyRef = useRef(false);

  const dismissSplash = useCallback(() => {
    setSplashFading((already) => {
      if (already) return true;
      window.setTimeout(() => setShowSplash(false), 360);
      return true;
    });
  }, []);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      dismissSplash();
    }, 1500);
    return () => window.clearTimeout(fadeTimer);
  }, [dismissSplash]);

  // Always keep currentIndex inside [0, items.length - 1]
  useEffect(() => {
    if (items.length === 0) {
      if (currentIndex !== 0) setCurrentIndex(0);
    } else if (currentIndex >= items.length) {
      setCurrentIndex(items.length - 1);
    }
  }, [items.length, currentIndex]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  const refreshHistory = useCallback(async () => {
    try {
      const [u, r] = await invoke<[number, number]>("get_history_counts");
      setUndoCount(u);
      setRedoCount(r);
    } catch {
      // Ignore outside Tauri runtime
    }
  }, []);

  const reloadFolder = useCallback(
    async (folder: string) => {
      const found = await invoke<MediaItem[]>("scan_folder", {
        path: folder,
        recursive: true,
      });
      setItems(found);
      setCurrentIndex(0);
      setDuplicates([]);
      setPreviewPlan([]);
    },
    []
  );

  useEffect(() => {
    invoke<LicenseState>("get_license_status")
      .then(setLicense)
      .catch(() => {});
    invoke<SecurityConfig>("get_security_settings")
      .then((cfg) => {
        setSecurity(cfg);
        setOwnerEmailInput(cfg.owner_email ?? "");
        setRelayUrlInput(cfg.relay_api_url ?? "");
        setAlertToggle(cfg.alert_on_new_device);
      })
      .catch(() => {});
    invoke<Array<{ slot: number; label: string; target_dir: string | null }>>("load_saved_slots")
      .then((saved) => {
        if (saved.length === 0) return;
        setSlots((prev) =>
          prev.map((s) => {
            const match = saved.find((x) => x.slot === s.slot);
            return match ? { slot: s.slot, label: match.label, targetDir: match.target_dir } : s;
          })
        );
      })
      .catch(() => {});
  }, []);

  const visibleItems = useMemo(() => {
    if (mediaFilter === "all") return items;
    return items.filter((item) => item.kind === mediaFilter);
  }, [items, mediaFilter]);
  const safeIndex = Math.min(currentIndex, Math.max(visibleItems.length - 1, 0));
  const currentItem = visibleItems[safeIndex] ?? null;
  const nextItem = visibleItems[safeIndex + 1] ?? null;

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setImageDim(null);
  }, [currentItem?.path]);

  // Preload next 3 images for zero-latency stepping.
  useEffect(() => {
    for (let offset = 1; offset <= 3; offset += 1) {
      const next = items[currentIndex + offset];
      if (next && next.kind === "image") {
        const img = new Image();
        img.src = convertFileSrc(next.path);
      }
    }
  }, [items, currentIndex]);

  const handleOpenFolder = useCallback(async () => {
    const selected = await open({ directory: true, multiple: false });
    if (!selected || typeof selected !== "string") return;

    try {
      const found = await invoke<MediaItem[]>("scan_folder", {
        path: selected,
        recursive: true,
      });
      setSourceFolder(selected);
      setAutoSortDest(selected);
      setItems(found);
      setCurrentIndex(0);
      setDuplicates([]);
      setPreviewPlan([]);
      setView("sort");
      showToast(`Loaded ${found.length} media files`);
    } catch (err) {
      showToast(`Scan failed: ${String(err)}`);
    }
  }, [showToast]);

  const handleAssignSlot = useCallback(
    async (slotNum: number) => {
      if (slotNum > license.max_slots) {
        setShowLicenseModal(true);
        return;
      }
      const selected = await open({ directory: true, multiple: false });
      if (!selected || typeof selected !== "string") return;

      const normSel = selected.replace(/\\/g, "/").replace(/\/+$/, "");
      const normSrc = sourceFolder ? sourceFolder.replace(/\\/g, "/").replace(/\/+$/, "") : "";
      if (
        (normSrc && normSel === normSrc) ||
        /(^|\/)(src-tauri|node_modules)(\/|$)/.test(normSel)
      ) {
        showToast(t.unsafeFolder);
        return;
      }

      const label = folderBaseName(selected);
      try {
        await invoke("set_slot_mapping", {
          slot: slotNum,
          label,
          targetDir: selected,
        });
        setSlots((prev) => {
          const updated = prev.map((s) =>
            s.slot === slotNum ? { ...s, label, targetDir: selected } : s
          );
          void invoke("save_saved_slots", {
            slots: updated.map((u) => ({
              slot: u.slot,
              label: u.label,
              target_dir: u.targetDir,
            })),
          }).catch(() => {});
          return updated;
        });
        showToast(`Key ${slotNum} -> ${label}`);
      } catch (err) {
        showToast(String(err));
      }
    },
    [license.max_slots, showToast, sourceFolder, t.unsafeFolder]
  );


  const handleClearSlot = useCallback(
    (slotNum: number) => {
      setSlots((prev) => {
        const updated = prev.map((s) =>
          s.slot === slotNum
            ? {
                ...s,
                label:
                  slotNum === 1
                    ? "Keep"
                    : slotNum === 2
                    ? "Best"
                    : slotNum === 3
                    ? "Review"
                    : `Folder ${slotNum}`,
                targetDir: null,
              }
            : s
        );
        void invoke("save_saved_slots", {
          slots: updated.map((u) => ({
            slot: u.slot,
            label: u.label,
            target_dir: u.targetDir,
          })),
        }).catch(() => {});
        return updated;
      });
      setSlotCounts((prev) => ({ ...prev, [slotNum]: 0 }));
      showToast(`Cleared key ${slotNum}`);
    },
    [showToast]
  );

  const handleMoveToSlot = useCallback(
    async (slotNum: number) => {
      if (!currentItem) return;
      if (slotNum > license.max_slots) {
        setShowLicenseModal(true);
        return;
      }
      const cfg = slots.find((s) => s.slot === slotNum);
      if (!cfg?.targetDir) {
        await handleAssignSlot(slotNum);
        return;
      }

      if (actionBusyRef.current) return;
      actionBusyRef.current = true;
      const movedPath = currentItem.path;
      try {
        await invoke<MoveRecord>("move_item_to_slot", {
          slot: slotNum,
          sourcePath: movedPath,
        });
        setItems((prev) => prev.filter((item) => item.path !== movedPath));
        setSlotCounts((prev) => ({ ...prev, [slotNum]: (prev[slotNum] ?? 0) + 1 }));
        await refreshHistory();
        showToast(`Moved to ${cfg.label} [${slotNum}]`);
      } catch (err) {
        showToast(`Move failed: ${String(err)}`);
      } finally {
        actionBusyRef.current = false;
      }
    },
    [
      currentItem,
      currentIndex,
      handleAssignSlot,
      license.max_slots,
      refreshHistory,
      showToast,
      slots,
    ]
  );

  const handleUndo = useCallback(async () => {
    try {
      const rec = await invoke<MoveRecord>("undo_last_move");
      const name = rec.from.split(/[\\/]/).pop() ?? rec.from;
      const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
      const isVideo = ["mp4", "mkv", "mov", "avi", "webm", "m4v", "wmv"].includes(ext);
      const restored: MediaItem = {
        path: rec.from,
        file_name: name,
        extension: ext,
        kind: isVideo ? "video" : "image",
        size_bytes: 0,
        modified_at: null,
      };
      setItems((prev) => {
        if (prev.some((item) => item.path === restored.path)) return prev;
        const copy = [...prev];
        const insertAt = Math.min(Math.max(currentIndex, 0), copy.length);
        copy.splice(insertAt, 0, restored);
        return copy;
      });
      await refreshHistory();
      showToast(`Undid move: ${name}`);
    } catch (err) {
      showToast(String(err));
    }
  }, [currentIndex, refreshHistory, showToast]);

  const handleRedo = useCallback(async () => {
    try {
      const rec = await invoke<MoveRecord>("redo_last_move");
      setItems((prev) => prev.filter((item) => item.path !== rec.from));
      await refreshHistory();
      showToast("Redid last move");
    } catch (err) {
      showToast(String(err));
    }
  }, [refreshHistory, showToast]);

  const handleTrashCurrent = useCallback(async () => {
    if (!currentItem || actionBusyRef.current) return;
    actionBusyRef.current = true;
    const targetPath = currentItem.path;
    const targetName = currentItem.file_name;
    try {
      await invoke("trash_file", { path: targetPath });
      setItems((prev) => prev.filter((item) => item.path !== targetPath));
      showToast(`Moved to Trash: ${targetName}`);
    } catch (err) {
      showToast(`Trash failed: ${String(err)}`);
    } finally {
      actionBusyRef.current = false;
    }
  }, [currentItem, showToast]);

  const handleScanDuplicates = useCallback(async () => {
    setView("duplicates");
    if (items.length === 0) return;
    setScanningDups(true);
    try {
      const groups = await invoke<DuplicateGroup[]>("find_duplicate_groups", { items });
      setDuplicates(groups);
    } catch (err) {
      showToast(`Duplicate scan failed: ${String(err)}`);
    } finally {
      setScanningDups(false);
    }
  }, [items, showToast]);

  const handleTrashDuplicate = useCallback(
    async (groupHash: string, filePath: string) => {
      if (!hasAccess) {
        setShowLicenseModal(true);
        return;
      }
      try {
        await invoke("trash_file", { path: filePath });
        setItems((prev) => prev.filter((i) => i.path !== filePath));
        setDuplicates((prev) =>
          prev
            .map((g) =>
              g.hash_hex === groupHash
                ? { ...g, files: g.files.filter((f) => f.path !== filePath) }
                : g
            )
            .filter((g) => g.files.length >= 2)
        );
        showToast("Duplicate moved to Trash");
      } catch (err) {
        showToast(String(err));
      }
    },
    [hasAccess, showToast]
  );

  const handleTrashAllCopies = useCallback(async () => {
    if (!hasAccess) {
      setShowLicenseModal(true);
      return;
    }
    const pathsToTrash: string[] = [];
    let reclaimed = 0;
    for (const group of duplicates) {
      const keepPath = pickKeepFile(group, keepRule);
      for (const f of group.files) {
        if (f.path !== keepPath) {
          pathsToTrash.push(f.path);
          reclaimed += f.size_bytes;
        }
      }
    }
    if (pathsToTrash.length === 0) return;

    try {
      const count = await invoke<number>("trash_files", { paths: pathsToTrash });
      const removedSet = new Set(pathsToTrash);
      setItems((prev) => prev.filter((i) => !removedSet.has(i.path)));
      setDuplicates([]);
      showToast(`Trashed ${count} copies • Reclaimed ${formatBytes(reclaimed)}`);
    } catch (err) {
      showToast(String(err));
    }
  }, [duplicates, keepRule, hasAccess, showToast]);

  const handlePreviewOrganize = useCallback(async () => {
    if (items.length === 0) {
      showToast("Open a media folder first");
      return;
    }
    try {
      if (organizeTool === "auto_sort") {
        const dest = autoSortDest ?? sourceFolder;
        if (!dest) return;
        const plan = await invoke<PlanMove[]>("preview_auto_sort", {
          items,
          destRoot: dest,
          mode: autoSortMode,
        });
        setPreviewPlan(plan);
      } else {
        const plan = await invoke<PlanMove[]>("preview_batch_rename", {
          items,
          prefix: renamePrefix,
          startIndex: renameStart,
          padding: renamePadding,
        });
        setPreviewPlan(plan);
      }
    } catch (err) {
      showToast(String(err));
    }
  }, [
    autoSortDest,
    autoSortMode,
    items,
    organizeTool,
    renamePadding,
    renamePrefix,
    renameStart,
    showToast,
    sourceFolder,
  ]);

  const handleApplyBatch = useCallback(async () => {
    if (!hasAccess) {
      setShowLicenseModal(true);
      return;
    }
    if (previewPlan.length === 0) return;
    if (actionBusyRef.current) return;
    actionBusyRef.current = true;
    try {
      const count = await invoke<number>("apply_batch_plan", { plan: previewPlan });
      setHasBatchUndo(true);
      setLastBatchDest(organizeTool === "auto_sort" ? autoSortDest : sourceFolder);
      setPreviewPlan([]);
      if (sourceFolder) await reloadFolder(sourceFolder);
      const destLabel = autoSortDest ? folderBaseName(autoSortDest) : "destination folder";
      showToast(
        organizeTool === "auto_sort"
          ? `Moved ${count} files → ${destLabel} (click Undo Last Batch to restore)`
          : `Renamed ${count} files (click Undo Last Batch to restore)`
      );
    } catch (err) {
      showToast(`Batch failed: ${String(err)}`);
    } finally {
      actionBusyRef.current = false;
    }
  }, [autoSortDest, hasAccess, organizeTool, previewPlan, reloadFolder, showToast, sourceFolder]);

  const handleUndoBatch = useCallback(async () => {
    try {
      const undone = await invoke<number>("undo_last_batch");
      setHasBatchUndo(false);
      if (sourceFolder) await reloadFolder(sourceFolder);
      showToast(`Undid batch (${undone} files restored)`);
    } catch (err) {
      showToast(String(err));
    }
  }, [reloadFolder, showToast, sourceFolder]);

  // Global keyboard sorting controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!import.meta.env.DEV) {
        const k = e.key.toLowerCase();
        if (
          e.key === "F12" ||
          ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === "i" || k === "j" || k === "c")) ||
          ((e.ctrlKey || e.metaKey) && k === "u")
        ) {
          e.preventDefault();
          return;
        }
      }
      if (showLicenseModal || showSettingsModal) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) void handleRedo();
        else void handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        void handleRedo();
        return;
      }
      if (view !== "sort") return;

      if (e.key.toLowerCase() === "c") {
        setCompareMode((v) => !v);
      } else if (e.key.toLowerCase() === "r") {
        setRotation((deg) => (deg + (e.shiftKey ? 270 : 90)) % 360);
      } else if (e.key === "+" || e.key === "=") {
        setZoom((z) => Math.min(Number((z + 0.5).toFixed(1)), 4));
      } else if (e.key === "-") {
        setZoom((z) => Math.max(Number((z - 0.5).toFixed(1)), 1));
      } else if (e.key === "0") {
        setZoom(1);
        setRotation(0);
      } else if (e.key === "ArrowRight") {
        setCurrentIndex((i) => Math.min(i + 1, Math.max(items.length - 1, 0)));
      } else if (e.key === "ArrowLeft") {
        setCurrentIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Delete") {
        e.preventDefault();
        void handleTrashCurrent();
      } else if (/^[1-9]$/.test(e.key)) {
        e.preventDefault();
        void handleMoveToSlot(Number(e.key));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handleMoveToSlot,
    handleRedo,
    handleTrashCurrent,
    handleUndo,
    items.length,
    showLicenseModal,
    showSettingsModal,
    view,
  ]);

  const totalWastedBytes = useMemo(
    () =>
      duplicates.reduce(
        (acc, g) => acc + g.size_bytes * Math.max(g.files.length - 1, 0),
        0
      ),
    [duplicates]
  );

  const handleActivate = async () => {
    setLicenseError(null);
    try {
      const updated = await invoke<LicenseState>("activate_license", {
        key: licenseInput,
      });
      setLicense(updated);
      setLicenseInput("");
      setShowLicenseModal(false);
      invoke<SecurityConfig>("get_security_settings").then((cfg) => { setSecurity(cfg); if (!ownerEmailInput && cfg.owner_email) setOwnerEmailInput(cfg.owner_email); }).catch(() => {});
      showToast("KeySort Pro activated!");
    } catch (err) {
      setLicenseError(String(err));
    }
  };

  return (
    <div onContextMenu={(e) => { if (!import.meta.env.DEV) e.preventDefault(); }} className="relative flex h-screen flex-col bg-[#0b0d12] text-zinc-100 select-none">
      {/* Startup Logo & Welcome Splash */}
      {showSplash && (
        <div
          onClick={dismissSplash}
          role="dialog"
          aria-label="KeySort Startup Welcome"
          className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-[#090c12] transition-opacity duration-300 ${
            splashFading ? "pointer-events-none opacity-0" : "opacity-100"
          }`}
        >
          <div className="relative flex flex-col items-center gap-5 px-6 text-center">
            <div className="relative flex items-center justify-center">
              <div className="ks-glow absolute h-36 w-36 rounded-full bg-amber-400/20 blur-3xl" />
              <img
                src="/keysort-logo.png"
                alt="KeySort"
                className="ks-pop-in relative h-24 w-24 rounded-3xl object-cover shadow-2xl shadow-black/60 ring-1 ring-amber-400/30"
              />
            </div>

            <div className="ks-fade-up space-y-2">
              <div className="flex items-center justify-center gap-2">
                <h1 className="text-3xl font-bold tracking-tight text-white">
                  KeySort
                </h1>
                <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-400/30">
                  v1.2.5
                </span>
              </div>
              <p className="text-base font-medium text-amber-200/90">
                {t.splashWelcome}
              </p>
              <p className="max-w-sm text-xs text-zinc-400">
                {t.splashTagline}
              </p>
            </div>

            <div className="ks-fade-up-late mt-1 flex flex-col items-center gap-3">
              <div className="h-1 w-48 overflow-hidden rounded-full bg-zinc-800/90">
                <div className="ks-progress h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300" />
              </div>
              <span className="text-[11px] text-zinc-500">
                {t.splashHint}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Top Toolbar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 whitespace-nowrap border-b border-zinc-800/80 bg-[#0f1219] px-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-semibold tracking-tight text-white">
            <img
              src="/keysort-logo.png"
              alt="KeySort"
              className="h-7 w-7 rounded-md object-cover"
            />
            <span>KeySort</span>
            <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
              v1.2.5
            </span>
          </div>
          <button
            onClick={handleOpenFolder}
            className="flex items-center gap-2 rounded-md bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
          >
            <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
            {t.openFolder}
          </button>
          {sourceFolder && (
            <span className="max-w-[160px] truncate text-xs text-zinc-400">
              {folderBaseName(sourceFolder)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-zinc-900 p-1">
          <button
            onClick={() => setView("sort")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
              view === "sort"
                ? "bg-zinc-700 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Images className="h-3.5 w-3.5" />
            {t.sort} ({items.length})
          </button>
          <button
            onClick={handleScanDuplicates}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
              view === "duplicates"
                ? "bg-zinc-700 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <CopyCheck className="h-3.5 w-3.5" />
            {t.duplicates} ({duplicates.length})
          </button>
          <button
            onClick={() => {
              setView("organize");
              setPreviewPlan([]);
            }}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
              view === "organize"
                ? "bg-zinc-700 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" />
            {t.autoSort}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {view === "sort" && items.length >= 2 && (
            <button
              onClick={() => setCompareMode((v) => !v)}
              title="Compare side-by-side (C)"
              className={`rounded-md p-1.5 transition ${
                compareMode
                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                  : "text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              <Columns2 className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={handleUndo}
            disabled={undoCount === 0}
            title="Undo (Ctrl+Z)"
            className="rounded-md p-1.5 text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-30"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={redoCount === 0}
            title="Redo (Ctrl+Shift+Z)"
            className="rounded-md p-1.5 text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-30"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            onClick={() => setShowLicenseModal(true)}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              license.is_pro
                ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                : license.trial_expired
                ? "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/25"
                : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            {license.is_pro
              ? t.pro
              : license.trial_expired
              ? t.trialEnded
              : `${t.trialLabel}: ${license.trial_days_left}${t.daysLeft}`}
          </button>
          <button
            onClick={() => {
              invoke<SecurityConfig>("get_security_settings")
                .then((cfg) => {
                  setSecurity(cfg);
                  setOwnerEmailInput(cfg.owner_email ?? "");
                  setRelayUrlInput(cfg.relay_api_url ?? "");
                  setAlertToggle(cfg.alert_on_new_device);
                })
                .catch(() => {});
              setShowSettingsModal(true);
            }}
            title="Account, API & Security Settings"
            className={`rounded-md p-1.5 transition ${
              license.suspicious_alert
                ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
                : "text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {license.suspicious_alert && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-500/40 bg-rose-950/60 px-4 py-2 text-xs text-rose-100">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
            <span>
              <strong className="font-semibold">Security Alert:</strong> {license.suspicious_alert} Was this you?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                try {
                  const updated = await invoke<LicenseState>("acknowledge_security_alert", { isOwner: true });
                  setLicense(updated);
                  invoke<SecurityConfig>("get_security_settings").then(setSecurity).catch(() => {});
                  showToast("Login confirmed");
                } catch (err) {
                  showToast(String(err));
                }
              }}
              className="rounded-md bg-emerald-500/20 px-2.5 py-1 font-medium text-emerald-200 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30"
            >
              Yes, it's me
            </button>
            <button
              onClick={async () => {
                try {
                  const updated = await invoke<LicenseState>("acknowledge_security_alert", { isOwner: false });
                  setLicense(updated);
                  invoke<SecurityConfig>("get_security_settings").then(setSecurity).catch(() => {});
                  showToast("Unauthorized login blocked — device deactivated");
                } catch (err) {
                  showToast(String(err));
                }
              }}
              className="rounded-md bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-500"
            >
              Not me — Disable Login
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="relative flex flex-1 items-center justify-center overflow-hidden p-4">
        {view === "sort" ? (
          currentItem ? (
            <>
              <button
                onClick={() => setCurrentIndex((i) => Math.max(i - 1, 0))}
                disabled={currentIndex === 0}
                className="absolute left-4 z-10 rounded-full bg-zinc-900/80 p-2 text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-20"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <div className="flex h-full w-full flex-col items-center justify-center gap-3">
                {compareMode && nextItem ? (
                  <div className="grid h-[calc(100%-36px)] w-full max-w-6xl grid-cols-2 gap-3 px-10">
                    {[currentItem, nextItem].map((media, idx) => (
                      <div
                        key={media.path}
                        className={`flex flex-col items-center justify-center overflow-hidden rounded-xl border p-2 ${
                          idx === 0
                            ? "border-amber-500/50 bg-zinc-900/60"
                            : "border-zinc-800 bg-zinc-900/40"
                        }`}
                      >
                        <div className="mb-1.5 flex w-full items-center justify-between px-1 text-[11px]">
                          <span
                            className={`font-semibold ${
                              idx === 0 ? "text-amber-400" : "text-zinc-400"
                            }`}
                          >
                            {idx === 0 ? "Current (active)" : "Next"}
                          </span>
                          <span className="max-w-[200px] truncate text-zinc-400">
                            {media.file_name}
                          </span>
                        </div>
                        {media.kind === "image" ? (
                          <img
                            src={convertFileSrc(media.path)}
                            alt={media.file_name}
                            className="max-h-[calc(100vh-270px)] max-w-full rounded-lg object-contain"
                          />
                        ) : (
                          <video
                            src={convertFileSrc(media.path)}
                            controls
                            className="max-h-[calc(100vh-270px)] max-w-full rounded-lg"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    onWheel={(e) => {
                      if (currentItem.kind !== "image") return;
                      e.preventDefault();
                      setZoom((z) =>
                        e.deltaY < 0
                          ? Math.min(Number((z + 0.25).toFixed(2)), 4)
                          : Math.max(Number((z - 0.25).toFixed(2)), 1)
                      );
                    }}
                    onDoubleClick={() => {
                      if (currentItem.kind === "image") setZoom((z) => (z > 1 ? 1 : 2));
                    }}
                    className="flex max-h-[calc(100%-40px)] max-w-full items-center justify-center overflow-hidden rounded-lg"
                  >
                    {currentItem.kind === "image" ? (
                      <img
                        key={currentItem.path}
                        src={convertFileSrc(currentItem.path)}
                        alt={currentItem.file_name}
                        onLoad={(e) => {
                          const img = e.currentTarget;
                          if (img.naturalWidth && img.naturalHeight) {
                            setImageDim({ w: img.naturalWidth, h: img.naturalHeight });
                          }
                        }}
                        style={{
                          transform: `scale(${zoom}) rotate(${rotation}deg)`,
                          transition: "transform 160ms ease",
                        }}
                        className="max-h-[calc(100vh-250px)] max-w-full cursor-zoom-in rounded-lg object-contain shadow-2xl"
                      />
                    ) : (
                      <video
                        key={currentItem.path}
                        src={convertFileSrc(currentItem.path)}
                        controls
                        className="max-h-[calc(100vh-220px)] max-w-full rounded-lg shadow-2xl"
                      />
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-full bg-zinc-900/95 px-4 py-1.5 text-xs text-zinc-300 ring-1 ring-zinc-800">
                  <div className="flex items-center gap-0.5 rounded-full bg-zinc-950 p-0.5 text-[10px]">
                    {(["all", "image", "video"] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => {
                          setMediaFilter(f);
                          setCurrentIndex(0);
                        }}
                        className={`rounded-full px-2 py-0.5 font-semibold capitalize transition ${
                          mediaFilter === f
                            ? "bg-amber-400 text-zinc-950"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        {f === "all" ? t.all : f === "image" ? t.photos : t.videos}
                      </button>
                    ))}
                  </div>
                  <span className="font-semibold tabular-nums text-white">
                    {safeIndex + 1} / {visibleItems.length}
                  </span>
                  <span className="max-w-[260px] truncate">{currentItem.file_name}</span>
                  {imageDim && (
                    <span className="tabular-nums text-zinc-400">
                      {imageDim.w}×{imageDim.h}
                    </span>
                  )}
                  {currentItem.size_bytes > 0 && (
                    <span className="tabular-nums text-zinc-500">
                      {formatBytes(currentItem.size_bytes)}
                    </span>
                  )}
                  {currentItem.kind === "image" && (
                    <div className="flex items-center gap-1 border-l border-zinc-800 pl-2">
                      <button
                        onClick={() => setZoom((z) => Math.max(Number((z - 0.5).toFixed(1)), 1))}
                        title="Zoom out (-)"
                        className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => { setZoom(1); setRotation(0); }}
                        title="Reset zoom/rotation (0)"
                        className="min-w-[38px] text-[10px] font-semibold tabular-nums text-zinc-300 hover:text-amber-300"
                      >
                        {Math.round(zoom * 100)}%
                      </button>
                      <button
                        onClick={() => setZoom((z) => Math.min(Number((z + 0.5).toFixed(1)), 4))}
                        title="Zoom in (+)"
                        className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setRotation((deg) => (deg + 90) % 360)}
                        title="Rotate preview (R)"
                        className="ml-0.5 rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-amber-300"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  <button
                    onClick={handleTrashCurrent}
                    title="Move to Trash (Delete)"
                    className="ml-0.5 text-rose-400 transition hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <button
                onClick={() =>
                  setCurrentIndex((i) => Math.min(i + 1, items.length - 1))
                }
                disabled={currentIndex >= items.length - 1}
                className="absolute right-4 z-10 rounded-full bg-zinc-900/80 p-2 text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-20"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          ) : (
            <div className="flex max-w-2xl flex-col items-center gap-5 px-4 text-center">
              <div className="relative flex items-center justify-center">
                <div className="absolute h-28 w-28 rounded-full bg-amber-400/15 blur-2xl" />
                <img
                  src="/keysort-logo.png"
                  alt="KeySort"
                  className="relative h-20 w-20 rounded-2xl object-cover shadow-2xl shadow-black/50 ring-1 ring-amber-400/25"
                />
              </div>

              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-[11px] font-medium text-amber-300 ring-1 ring-amber-500/25">
                  <Sparkles className="h-3 w-3" />
                  {t.welcomeBadge}
                </span>
                <h1 className="text-xl font-semibold tracking-tight text-white">
                  {t.emptyTitle}
                </h1>
                <p className="text-sm text-zinc-400">
                  {t.emptySub}
                </p>
              </div>

              <button
                onClick={handleOpenFolder}
                className="flex items-center gap-2 rounded-lg bg-amber-400 px-6 py-2.5 text-sm font-semibold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300"
              >
                <FolderOpen className="h-4 w-4" />
                {t.openMediaBtn}
              </button>

              <div className="mt-1 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3 text-left">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                    <Images className="h-3.5 w-3.5 text-amber-400" />
                    {t.step1Title}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                    {t.step1Desc}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3 text-left">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                    <CopyCheck className="h-3.5 w-3.5 text-amber-400" />
                    {t.step2Title}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                    {t.step2Desc}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3 text-left">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                    <Wand2 className="h-3.5 w-3.5 text-amber-400" />
                    {t.step3Title}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                    {t.step3Desc}
                  </p>
                </div>
              </div>
            </div>
          )
        ) : view === "duplicates" ? (
          <div className="flex h-full w-full max-w-5xl flex-col gap-4 overflow-y-auto px-2 py-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Visual Duplicate Cleaner
                </h2>
                <p className="text-xs text-zinc-400">
                  {scanningDups
                    ? "Scanning exact hashes..."
                    : `${duplicates.length} duplicate groups • ${formatBytes(totalWastedBytes)} recoverable`}
                </p>
              </div>

              {duplicates.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    value={keepRule}
                    onChange={(e) =>
                      setKeepRule(e.target.value as "oldest" | "first")
                    }
                    className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
                  >
                    <option className="bg-zinc-900 text-zinc-100" value="oldest">Auto-keep: Oldest</option>
                    <option className="bg-zinc-900 text-zinc-100" value="first">Auto-keep: First path</option>
                  </select>
                  <button
                    onClick={handleTrashAllCopies}
                    className="flex items-center gap-1.5 rounded-md bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-400"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Trash All Copies ({formatBytes(totalWastedBytes)})
                  </button>
                </div>
              )}
            </div>

            {duplicates.length === 0 && !scanningDups ? (
              <p className="py-12 text-center text-sm text-zinc-500">
                No exact duplicates found in the current folder.
              </p>
            ) : (
              duplicates.map((group) => {
                const keepPath = pickKeepFile(group, keepRule);
                return (
                  <div
                    key={group.hash_hex}
                    className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3"
                  >
                    <div className="mb-2.5 flex items-center justify-between text-xs text-zinc-400">
                      <span className="font-mono">
                        {group.hash_hex.slice(0, 12)}...
                      </span>
                      <span>
                        {group.files.length} copies • {formatBytes(group.size_bytes)} each
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                      {group.files.map((file) => {
                        const isKeep = file.path === keepPath;
                        return (
                          <div
                            key={file.path}
                            className={`flex flex-col overflow-hidden rounded-lg border ${
                              isKeep
                                ? "border-emerald-500/40 bg-emerald-950/15"
                                : "border-zinc-800 bg-zinc-950/60"
                            }`}
                          >
                            <div className="flex h-32 items-center justify-center bg-black/40 p-1">
                              {file.kind === "image" ? (
                                <img
                                  src={convertFileSrc(file.path)}
                                  alt={file.file_name}
                                  className="max-h-full max-w-full rounded object-contain"
                                />
                              ) : (
                                <span className="text-xs uppercase text-zinc-500">
                                  {file.extension} video
                                </span>
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-2 p-2 text-xs">
                              <div className="min-w-0">
                                <span
                                  className={`mb-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    isKeep
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : "bg-zinc-800 text-zinc-400"
                                  }`}
                                >
                                  {isKeep ? "Keep" : "Copy"}
                                </span>
                                <p
                                  className="truncate text-zinc-300"
                                  title={file.path}
                                >
                                  {file.file_name}
                                </p>
                              </div>
                              <button
                                onClick={() =>
                                  handleTrashDuplicate(group.hash_hex, file.path)
                                }
                                title="Move to Trash"
                                className="shrink-0 rounded p-1.5 text-rose-400 transition hover:bg-rose-500/15"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          /* Organize Tab: Auto-Sort + Batch Rename */
          <div className="flex h-full w-full max-w-4xl flex-col gap-4 overflow-y-auto px-2 py-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 rounded-lg bg-zinc-900 p-1">
                <button
                  onClick={() => {
                    setOrganizeTool("auto_sort");
                    setPreviewPlan([]);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    organizeTool === "auto_sort"
                      ? "bg-zinc-700 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Auto-Sort Folders
                </button>
                <button
                  onClick={() => {
                    setOrganizeTool("rename");
                    setPreviewPlan([]);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    organizeTool === "rename"
                      ? "bg-zinc-700 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Batch Rename
                </button>
              </div>
              {hasBatchUndo && (
                <button
                  onClick={handleUndoBatch}
                  className="flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo Last Batch
                </button>
              )}
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
              {organizeTool === "auto_sort" ? (
                <div className="flex flex-wrap items-end gap-4">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-400">
                      Organize By
                    </label>
                    <select
                      value={autoSortMode}
                      onChange={(e) =>
                        setAutoSortMode(e.target.value as AutoSortMode)
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white outline-none"
                    >
                      <option className="bg-zinc-900 text-zinc-100" value="year_month">Year / Month (YYYY/MM)</option>
                      <option className="bg-zinc-900 text-zinc-100" value="media_type">Media Type (Photos / Videos)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-400">
                      Destination Folder
                    </label>
                    <button
                      onClick={async () => {
                        const sel = await open({ directory: true, multiple: false });
                        if (typeof sel === "string") setAutoSortDest(sel);
                      }}
                      className="flex items-center gap-2 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 hover:border-zinc-500"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
                      {autoSortDest ? folderBaseName(autoSortDest) : "Choose destination"}
                    </button>
                  </div>
                  <button
                    onClick={handlePreviewOrganize}
                    className="rounded-md bg-zinc-800 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-700"
                  >
                    Preview Plan
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-end gap-4">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-400">
                      Prefix
                    </label>
                    <input
                      type="text"
                      value={renamePrefix}
                      onChange={(e) => setRenamePrefix(e.target.value)}
                      className="w-40 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-400">
                      Start #
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={renameStart}
                      onChange={(e) => setRenameStart(Math.max(1, Number(e.target.value)))}
                      className="w-20 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-400">
                      Digits
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={renamePadding}
                      onChange={(e) =>
                        setRenamePadding(Math.min(6, Math.max(1, Number(e.target.value))))
                      }
                      className="w-20 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                  <button
                    onClick={handlePreviewOrganize}
                    className="rounded-md bg-zinc-800 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-700"
                  >
                    Preview Names
                  </button>
                </div>
              )}
            </div>

            {hasBatchUndo && lastBatchDest && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
                <span>
                  Last batch saved to <strong className="font-semibold text-white">{folderBaseName(lastBatchDest)}</strong>
                </span>
                <button
                  onClick={() => void invoke("open_local_folder", { path: lastBatchDest }).catch((e) => showToast(String(e)))}
                  className="flex items-center gap-1.5 rounded-md bg-emerald-500/20 px-3 py-1 font-semibold text-emerald-100 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  {t.openDest}
                </button>
              </div>
            )}
            {previewPlan.length > 0 && (
              <div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-300">
                    Previewing {previewPlan.length} file changes (showing first 30)
                  </span>
                  <button
                    onClick={handleApplyBatch}
                    className="rounded-md bg-amber-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                  >
                    {hasAccess ? "Apply Changes" : "Pro Required to Apply"}
                  </button>
                </div>
                <div className="max-h-72 space-y-1 overflow-y-auto text-xs">
                  {previewPlan.slice(0, 30).map((step) => (
                    <div
                      key={step.from}
                      className="flex items-center justify-between gap-3 rounded bg-zinc-950/60 px-3 py-1.5"
                    >
                      <span className="flex-1 truncate text-zinc-300">
                        {folderBaseName(step.from)}
                      </span>
                      <span className="shrink-0 px-3 text-amber-400">→</span>
                      <span className="w-44 shrink-0 truncate text-right font-medium text-emerald-300">
                        {step.bucket}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {toast && (
          <div className="pointer-events-none absolute right-4 top-4 rounded-lg bg-zinc-900/95 px-3.5 py-2 text-xs font-medium text-white shadow-lg ring-1 ring-zinc-700">
            {toast}
          </div>
        )}
      </main>

      {/* Filmstrip Thumbnail Bar */}
      {view === "sort" && items.length > 1 && (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-t border-zinc-800/70 bg-[#0d1017] px-4 py-2">
          {items.slice(Math.max(0, currentIndex - 6), Math.min(items.length, currentIndex + 10)).map((thumb, offset) => {
            const realIdx = Math.max(0, currentIndex - 6) + offset;
            const active = realIdx === currentIndex;
            return (
              <button
                key={thumb.path}
                onClick={() => setCurrentIndex(realIdx)}
                title={thumb.file_name}
                className={`relative h-12 w-16 shrink-0 overflow-hidden rounded-md border transition ${
                  active
                    ? "scale-105 border-amber-400 ring-2 ring-amber-400/40"
                    : "border-zinc-800 opacity-65 hover:opacity-100"
                }`}
              >
                {thumb.kind === "image" ? (
                  <img
                    src={convertFileSrc(thumb.path)}
                    alt={thumb.file_name}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-zinc-900 text-[9px] font-semibold text-amber-300">
                    VIDEO
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Bottom 1-9 Slot Bar */}
      <footer className="shrink-0 border-t border-zinc-800/80 bg-[#0f1219] px-4 py-2">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-zinc-400">
          <div className="flex items-center gap-2">
            <span className="font-medium text-zinc-300">{t.keysLabel}</span>
            {presets.length > 0 && (
              <>
                <select
                  value={activePresetName}
                  onChange={(e) => {
                    const name = e.target.value;
                    setActivePresetName(name);
                    const chosen = presets.find((pr) => pr.name === name);
                    if (!chosen) return;
                    setSlots(chosen.slots);
                    void invoke("save_saved_slots", {
                      slots: chosen.slots.map((u) => ({
                        slot: u.slot,
                        label: u.label,
                        target_dir: u.targetDir,
                      })),
                    }).catch(() => {});
                    showToast(`${t.loadPreset.replace("…", "")}: ${chosen.name}`);
                  }}
                  className="h-6 rounded border border-zinc-700 bg-zinc-900 px-2 text-[10px] text-zinc-200 outline-none"
                >
                  <option className="bg-zinc-900 text-zinc-300" value="">{t.loadPreset}</option>
                  {presets.map((pr) => (
                    <option className="bg-zinc-900 text-zinc-100" key={pr.name} value={pr.name}>
                      {pr.name}
                    </option>
                  ))}
                </select>

              </>
            )}
            <button
              type="button"
              onClick={() => {
                const name = window.prompt(t.promptPreset);
                if (!name || !name.trim()) return;
                const clean = name.trim();
                const next = [
                  ...presets.filter((pr) => pr.name !== clean),
                  { name: clean, slots },
                ];
                setPresets(next);
                setActivePresetName(clean);
                try {
                  localStorage.setItem("keysort_slot_presets", JSON.stringify(next));
                } catch {
                  // ignore storage errors
                }
                showToast(`${t.savePreset.replace("+ ", "")}: ${clean}`);
              }}
              className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-amber-400/50 hover:text-white"
            >
              {t.savePreset}
            </button>
            <button
              type="button"
              disabled={!activePresetName}
              title={t.deletePreset}
              onClick={() => {
                if (!activePresetName) return;
                const removed = activePresetName;
                const next = presets.filter((pr) => pr.name !== removed);
                setPresets(next);
                setActivePresetName("");
                try {
                  localStorage.setItem("keysort_slot_presets", JSON.stringify(next));
                } catch {
                  // ignore storage errors
                }
                showToast(`${t.deletePreset}: ${removed}`);
              }}
              className="inline-flex h-6 items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 text-[10px] font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Trash2 className="h-3 w-3" />
              {t.deletePreset}
            </button>
          </div>
          <span className="hidden text-[10px] text-zinc-500 sm:inline">
            {t.shortcutsHint}
          </span>
        </div>
        <div className="grid grid-cols-9 gap-2">
          {slots.map((slot) => {
            const locked = slot.slot > license.max_slots;
            const movedCount = slotCounts[slot.slot] ?? 0;
            return (
              <div
                key={slot.slot}
                onClick={() =>
                  slot.targetDir
                    ? void handleMoveToSlot(slot.slot)
                    : void handleAssignSlot(slot.slot)
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  void handleAssignSlot(slot.slot);
                }}
                role="button"
                tabIndex={0}
                title={
                  locked
                    ? "KeySort Pro unlocks keys 4–9"
                    : slot.targetDir
                    ? `${slot.targetDir}`
                    : "Click to assign target folder"
                }
                className={`group flex cursor-pointer flex-col items-start rounded-lg border px-2.5 py-2 text-left transition ${
                  locked
                    ? "border-zinc-800/70 bg-zinc-900/30 text-zinc-600 hover:border-amber-500/40"
                    : slot.targetDir
                    ? "border-amber-500/40 bg-zinc-900/90 text-zinc-100 hover:bg-zinc-800"
                    : "border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-zinc-800 text-[11px] font-bold text-amber-400">
                      {slot.slot}
                    </span>
                    {movedCount > 0 && (
                      <span className="rounded-full bg-amber-400/20 px-1.5 text-[10px] font-bold tabular-nums text-amber-300">
                        +{movedCount}
                      </span>
                    )}
                  </div>
                  {locked ? (
                    <Lock className="h-3 w-3 text-zinc-600" />
                  ) : slot.targetDir ? (
                    <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                      <button
                        type="button"
                        title="Open folder"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (slot.targetDir) {
                            void invoke("open_local_folder", { path: slot.targetDir }).catch((err) => showToast(String(err)));
                          }
                        }}
                        className="rounded p-0.5 text-zinc-400 hover:bg-zinc-700 hover:text-amber-300"
                      >
                        <FolderOpen className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Change folder"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleAssignSlot(slot.slot);
                        }}
                        className="rounded p-0.5 text-zinc-400 hover:bg-zinc-700 hover:text-white"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Clear slot"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleClearSlot(slot.slot);
                        }}
                        className="rounded p-0.5 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : null}
                </div>
                <span className="mt-1.5 w-full truncate text-xs font-medium">
                  {slot.targetDir ? slot.label : t.setFolder}
                </span>
              </div>
            );
          })}
        </div>
      </footer>


      {/* Settings & Security Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-2xl border border-zinc-700/80 bg-[#0e131d] p-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-amber-400" />
                <div>
                  <h2 className="text-base font-semibold text-white">{t.settingsTitle}</h2>
                  <p className="text-[11px] text-zinc-400">
                    {t.settingsSub}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1 text-xs">
              {/* Language Switcher */}
              <div className="flex items-center justify-between rounded-xl border border-zinc-800/90 bg-zinc-900/70 px-4 py-2.5">
                <span className="text-xs font-semibold text-zinc-200">{t.language}</span>
                <div className="flex items-center gap-1 rounded-lg bg-zinc-950 p-0.5 ring-1 ring-zinc-800">
                  <button
                    type="button"
                    onClick={() => toggleLang("en")}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      lang === "en" ? "bg-amber-400 text-zinc-950" : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleLang("vi")}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      lang === "vi" ? "bg-amber-400 text-zinc-950" : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    VI
                  </button>
                </div>
              </div>

              {/* Current Device & License */}
              <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200">{t.thisDevice}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      license.is_pro
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {license.is_pro ? "Pro Active" : license.trial_expired ? "Trial Expired" : `7-Day Trial (${license.trial_days_left}d left)`}
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-[116px_1fr] items-center gap-x-3 gap-y-2 border-t border-zinc-800/80 pt-3 text-[11px]">
                  <dt className="text-zinc-500">Device</dt>
                  <dd className="truncate font-medium text-zinc-200">{license.device_name || "Local device"}</dd>
                  <dt className="text-zinc-500">Device ID</dt>
                  <dd className="font-mono text-zinc-300">{license.device_id || "—"}</dd>
                  <dt className="text-zinc-500">License Key</dt>
                  <dd className="font-mono text-zinc-300">{license.masked_key ?? "Not activated"}</dd>
                  <dt className="text-zinc-500">Email</dt>
                  <dd className="truncate text-zinc-200">{license.email ?? security.owner_email ?? "Not set"}</dd>
                  <dt className="text-zinc-400">Devices Used</dt>
                  <dd className="tabular-nums text-zinc-200">{license.uses_count != null ? `${license.uses_count} / 3` : "—"}</dd>
                  <dt className="text-zinc-400">Location / IP</dt>
                  <dd className="tabular-nums text-zinc-200">
                    {license.last_location || license.last_ip
                      ? `${license.last_location ?? "Unknown"}${license.last_ip ? ` • ${license.last_ip}` : ""}`
                      : "—"}
                  </dd>
                  <dt className="text-zinc-500">Last Verified</dt>
                  <dd className="text-zinc-400">
                    {license.last_verified_at ? new Date(license.last_verified_at).toLocaleString() : "—"}
                  </dd>
                </dl>
                {license.is_pro && (
                  <button
                    onClick={async () => {
                      try {
                        const updated = await invoke<LicenseState>("deactivate_pro");
                        setLicense(updated);
                        invoke<SecurityConfig>("get_security_settings").then(setSecurity).catch(() => {});
                        showToast("Deactivated Pro on this device");
                      } catch (err) {
                        showToast(String(err));
                      }
                    }}
                    className="mt-3 w-full rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/20"
                  >
                    {t.deactivateDevice}
                  </button>
                )}
              </div>

              {/* Email & API Settings */}
              <div className="space-y-3 rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-4">
                <div className="font-semibold text-zinc-200">{t.emailApi}</div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">
                    Owner / Alert Email
                  </label>
                  <input
                    type="email"
                    value={ownerEmailInput}
                    onChange={(e) => setOwnerEmailInput(e.target.value)}
                    placeholder="you@example.com"
                    className="h-9 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">
                    Optional Security Relay API URL (HTTPS)
                  </label>
                  <input
                    type="url"
                    value={relayUrlInput}
                    onChange={(e) => setRelayUrlInput(e.target.value)}
                    placeholder="https://keysort-security-relay.daiphuc-keysort.workers.dev/verify (default)"
                    className="h-9 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white outline-none focus:border-amber-400"
                  />
                  <p className="mt-1 text-[10px] text-zinc-500">
                    Secret admin tokens are never stored in this desktop app. Use the included Cloudflare Worker for email alerts &amp; remote revocation.
                  </p>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={alertToggle}
                    onChange={(e) => setAlertToggle(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-950 accent-amber-500"
                  />
                  Warn me on new device, different location/IP, or email mismatch
                </label>
                <button
                  disabled={settingsBusy}
                  onClick={async () => {
                    setSettingsBusy(true);
                    try {
                      const updated = await invoke<SecurityConfig>("save_security_settings", {
                        ownerEmail: ownerEmailInput || null,
                        relayApiUrl: relayUrlInput || null,
                        alertOnNewDevice: alertToggle,
                      });
                      setSecurity(updated);
                      showToast("Settings saved");
                    } catch (err) {
                      showToast(String(err));
                    } finally {
                      setSettingsBusy(false);
                    }
                  }}
                  className="h-9 w-full rounded-lg bg-amber-400 px-3 text-xs font-bold tracking-wide text-zinc-950 shadow-sm transition hover:bg-amber-300 active:scale-[0.99] disabled:opacity-50"
                >
                  {t.saveSettings}
                </button>
              </div>

              {/* Manual Re-Verify */}
              <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-4">
                <div className="font-semibold text-zinc-200">{t.checkTitle}</div>
                <p className="mt-0.5 text-[10px] text-zinc-500">
                  {t.checkSub}
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={reverifyKeyInput}
                    onChange={(e) => setReverifyKeyInput(e.target.value)}
                    placeholder="Paste full license key to check"
                    className="h-9 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white outline-none focus:border-amber-400"
                  />
                  <button
                    disabled={settingsBusy || reverifyKeyInput.trim().length < 8}
                    onClick={async () => {
                      setSettingsBusy(true);
                      try {
                        const updated = await invoke<LicenseState>("reverify_license", { key: reverifyKeyInput });
                        setLicense(updated);
                        const cfg = await invoke<SecurityConfig>("get_security_settings");
                        setSecurity(cfg);
                        showToast(updated.suspicious_alert ? "Alert: check unusual activity!" : "License check complete");
                      } catch (err) {
                        showToast(String(err));
                      } finally {
                        setSettingsBusy(false);
                      }
                    }}
                    className="flex h-9 min-w-[92px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-zinc-600 bg-zinc-800 px-3.5 text-xs font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-45"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {t.checkNow}
                  </button>
                </div>
              </div>

              {/* Local Security Event Log */}
              <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-4">
                <div className="font-semibold text-zinc-200">{t.activityTitle}</div>
                {security.security_log.length === 0 ? (
                  <p className="mt-2 text-[11px] text-zinc-500">{t.noActivity}</p>
                ) : (
                  <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto text-[11px]">
                    {security.security_log.map((ev, idx) => (
                      <li key={idx} className="rounded-md bg-zinc-950/70 px-2.5 py-1.5">
                        <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500">
                          <span className="uppercase tracking-wider text-amber-400/90">{ev.kind}</span>
                          <span>{new Date(ev.timestamp).toLocaleString()}</span>
                        </div>
                        <p className="mt-0.5 text-zinc-300">{ev.message}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* License Modal */}
      {showLicenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-zinc-700/80 bg-[#0e131d] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-white">KeySort Pro</h2>
                <p className="mt-1 text-xs text-zinc-400">
                  One-time lifetime license • Offline activation
                </p>
              </div>
              <button
                onClick={() => setShowLicenseModal(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {license.is_pro ? (
              <div className="mt-5 space-y-3">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
                  Active license: <span className="font-mono">{license.masked_key}</span>
                  <p className="mt-1 text-emerald-300/80">
                    All 9 shortcut slots, one-click duplicate cleanup, Auto-Sort, and Batch Rename are unlocked.
                  </p>
                </div>
                <button
                  onClick={async () => {
                    try {
                      const updated = await invoke<LicenseState>("deactivate_pro");
                      setLicense(updated);
                      showToast("Deactivated Pro on this device");
                    } catch (err) {
                      showToast(String(err));
                    }
                  }}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
                >
                  Deactivate on this device
                </button>
              </div>
            ) : (
              <>
                <div
                  className={`mt-4 rounded-xl border p-3 text-xs ${
                    license.trial_expired
                      ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  {license.trial_expired ? (
                    <span>
                      <strong>Your 7-day free trial has ended.</strong> Activate KeySort Pro (one-time lifetime license) to keep sorting, cleaning duplicates, and auto-organizing. Your past moves can still be undone.
                    </span>
                  ) : (
                    <span>
                      <strong>7-Day Full Free Trial:</strong> {license.trial_days_left} day(s) remaining with all features unlocked. Upgrade anytime for a lifetime key (max 3 devices).
                    </span>
                  )}
                </div>
                <ul className="mt-4 space-y-1.5 text-xs text-zinc-300">
                  <li>• Unlock shortcut slots 4–9 for complex sorting</li>
                  <li>• Visual Duplicate Cleaner + 1-click Trash All Copies</li>
                  <li>• Auto-Sort by Year/Month or Media Type with Undo</li>
                  <li>• Batch Rename with live preview & Undo</li>
                </ul>
                <button
                  onClick={() => void invoke("open_external_url", { url: CHECKOUT_URL }).catch(() => {})}
                  className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 text-xs font-bold tracking-wide text-zinc-950 shadow-sm transition hover:bg-amber-300 active:scale-[0.99]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {t.buyOnline}
                </button>
                <p className="mt-3 text-[11px] text-zinc-500">
                  Already purchased? Paste the key from your email to activate offline:
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={licenseInput}
                    onChange={(e) => setLicenseInput(e.target.value)}
                    placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX"
                    className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
                  />
                  <button
                    onClick={handleActivate}
                    className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-zinc-700"
                  >
                    {t.activate}
                  </button>
                </div>
                {licenseError && (
                  <p className="mt-2 text-xs text-rose-400">{licenseError}</p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
