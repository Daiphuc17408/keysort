# KeySort v1.2.5

Fast, private, offline keyboard-driven image & video sorter built with **Rust + Tauri v2 + React + Tailwind v4**.

## Key Features
- **7-Day Full Free Trial → Lifetime Pro** (`$19` Global via Gumroad, `100.000đ` Vietnam via MB Bank VietQR auto-checkout)
- **Animated Startup Splash Logo & Welcoming Screen** (synchronized `EN / VI` switcher)
- **Instant `1–9` sorting** with lookahead preload, filmstrip, per-slot counters, hover actions, reusable **Slot Presets**, and source/code folder safety guard
- **Zoom & Pan (`100–400%`), Rotate (`R`), Resolution HUD, Media Filter Pills**
- **Side-by-side Compare mode (`C`)**
- **Visual Duplicate Cleaner** (3-stage exact content hashing + 1-click **Trash All Copies**)
- **Auto-Sort (`YYYY/MM` or `Photos/Videos`) & Batch Rename (`Prefix`)** with live preview and **Undo Batch**
- **Safe soft-delete** to OS Trash / Recycle Bin (`trash` crate)
- **Live License Relay & Security Alerts:** `https://keysort-security-relay.daiphuc-keysort.workers.dev` (verifies both `KS-VN-*` and Gumroad keys, max 3 devices)

## Build & Release
- Audit licenses: `cargo deny check licenses`
- Build Linux `.deb`: `npm run tauri build -- --bundles deb`
- Build Windows `.exe`/`.msi`: push to **private** GitHub repo with tag `v1.2.5` (`.github/workflows/build.yml`)
- Storefront (Global): `https://phucster80.gumroad.com/l/keysort-pro`
