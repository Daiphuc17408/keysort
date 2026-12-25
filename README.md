# KeySort

Fast, private, offline keyboard-driven image and video sorter built with **Rust**, **Tauri v2**, **React**, and **Tailwind CSS v4**.

Sort thousands of photos and videos in minutes using keys `1–9`, compare burst shots side-by-side, clean exact duplicates in one click, and auto-organize entire folders by date or media type — with zero cloud uploads and full Undo/Redo safety.

> **Version:** `v1.2.5`  
> **Platforms:** Windows (10/11, 64-bit) & Linux (Ubuntu/Debian `.deb`)  
> **Repository Visibility:** Private (commercial desktop application)

## Features

- **7-Day Full Free Trial → Lifetime License:** Every feature (all 9 shortcut slots, Auto-Sort, Batch Rename, and Visual Duplicate Cleaner) is unlocked during the 7-day trial persisted locally in `trial.json` with anti-clock-rollback protection. No account required.
- **Instant Keyboard Sorting (`1–9`):** Assign up to 9 destination folders, save reusable **Slot Presets**, view per-slot move counters, preload upcoming items for zero-lag browsing, and prevent accidental selection of source or code directories.
- **Side-by-Side Compare Mode (`C`):** Place the active image next to the upcoming item with native resolution HUD, `100–400%` zoom/pan, rotation (`R`), and media filter pills (`All`, `Photos`, `Videos`).
- **Visual Duplicate Cleaner:** 3-stage exact content hashing groups identical files, automatically selects the oldest original to keep, and moves redundant copies to the OS Trash / Recycle Bin in one click (`trash` crate).
- **Auto-Sort & Batch Rename:** Preview every file move before applying changes. Supports `Year / Month (YYYY/MM)` (with `Unknown Date` fallback), `Media Type` (`Photos/`, `Videos/`), and in-place `Prefix` batch renaming with zero-padded counters and **Undo Batch**.
- **Safe File Operations:** Soft-deletes go to system Trash / Recycle Bin instead of permanent deletion. Undo/Redo remains available even after the trial expires.
- **Bilingual UI & Startup Polish:** Synchronized **English / Vietnamese** switcher across the animated startup splash screen, welcoming empty state, and settings.
- **Dual-Region Licensing:** Verifies both international **Gumroad** licenses and automated **Vietnam MB Bank VietQR** keys (`KS-VN-*`) through a unified Cloudflare Worker relay (max **3 devices** per key).

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `1–9` | Move current item to assigned slot folder |
| `C` | Toggle side-by-side Compare mode |
| `R` | Rotate current image 90° |
| `+` / `-` | Zoom in / zoom out (`100–400%`) |
| `Delete` | Send current item to OS Trash / Recycle Bin |
| `Ctrl+Z` | Undo last move |
| `←` / `→` | Previous / next item |

## Project Structure

```text
keysort/
├── crates/
│   ├── keysort-core/          # Core scanning, 3-stage duplicate hashing, auto-sort logic & tests
│   ├── keysort-db/            # Local persistence helpers
│   └── keysort-thumb/         # Thumbnail helpers
├── src/                       # React + Tailwind v4 frontend (App.tsx, types.ts, styles)
├── src-tauri/                 # Tauri v2 desktop backend (Rust)
│   ├── src/
│   │   ├── lib.rs             # IPC commands, trial/license guards, file ops
│   │   ├── license.rs         # Trial tracking, offline caching & Worker /verify integration
│   │   ├── settings.rs        # User preferences & saved slot presets
│   │   └── main.rs            # Desktop entry point
│   ├── capabilities/          # Tauri v2 capability permissions
│   ├── icons/                 # App icons (keep committed for Windows & Linux CI builds)
│   └── tauri.conf.json        # Product metadata & bundling config
├── security-worker/           # Cloudflare Worker (verify, geo, VietQR orders, SePay webhook, Resend email)
├── landing/
│   └── index.html             # Static bilingual SPA landing page (Header + Sidebar + Country Selector)
├── .github/workflows/
│   └── build.yml              # CI matrix building Linux (.deb) and Windows (.exe/.msi) on v* tags
├── Cargo.toml                 # Workspace root (shared version & release hardening profile)
├── deny.toml                  # Dependency license policy (permissive licenses only)
└── package.json               # Frontend scripts & dependencies
```

## Development Prerequisites

- **Rust** (stable toolchain via `rustup`)
- **Node.js** `22+` and `npm`
- **Linux (Ubuntu/Debian):**
  ```bash
  sudo apt-get update
  sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
  ```
- **Windows:** Visual Studio Build Tools (C++ workload) and Microsoft Edge **WebView2 Runtime**

## Local Development

```bash
npm install
npm run tauri dev
```

In **debug builds only** (`#[cfg(debug_assertions)]`), local development testing accepts keys prefixed with `KEYSORT-DEV-` (for example, `KEYSORT-DEV-TEST1234`). This bypass is compiled out of all release builds.

Run core Rust unit tests:

```bash
cargo test -p keysort-core
```

Audit dependency licenses (strictly permissive `MIT`, `Apache-2.0`, `BSD`, `ISC`, `Unlicense`):

```bash
cargo deny check licenses
```

## Production Builds

Release builds apply symbol stripping, LTO, single codegen unit, `panic = "abort"`, `opt-level = 3`, disabled frontend sourcemaps (`sourcemap: false`), and disabled release DevTools.

### Linux (`.deb`)

```bash
npm run tauri build -- --bundles deb
```

Because this repository uses a root Cargo workspace, compiled installers are placed under **`target/release/bundle/deb/`** (for example, `KeySort_1.2.5_amd64.deb`).

Install locally on Ubuntu/Debian:

```bash
sudo dpkg -i target/release/bundle/deb/KeySort_1.2.5_amd64.deb
```

### Windows (`.exe` / `.msi`) via GitHub Actions

Tagging and pushing a version tag (`v*`) triggers `.github/workflows/build.yml` on both `ubuntu-24.04` and `windows-latest`:

```bash
git tag v1.2.5
git push origin v1.2.5
```

1. Open the **Actions** tab and wait for **Build KeySort** to succeed.
2. Download the Windows installers (`.exe` / `.msi`) and Linux `.deb` from the generated draft **Release**.

> **Note:** Keep `src-tauri/icons/` committed in the repository so Windows resource compilation succeeds in CI.

## Licensing & Backend Relay

Desktop verification defaults to the live Cloudflare Worker relay (`DEFAULT_VERIFY_URL` in `src-tauri/src/license.rs`):

- **Relay Base:** `[https://keysort-security-relay.daiphuc-keysort.workers.dev](https://keysort-security-relay.daiphuc-keysort.workers.dev)`
- **Verify Endpoint:** `POST /verify` (handles both `KS-VN-*` keys stored in Cloudflare KV and Gumroad keys)
- **Region Check:** `GET /geo`
- **Vietnam Auto-Checkout:** `POST /vn-order`, `GET /vn-order?code=`, and `POST /webhook/sepay` (MB Bank VietQR + SePay webhook + Resend email delivery)
- **Global Storefront:** [KeySort Pro on Gumroad](https://phucster80.gumroad.com/l/keysort-pro)

### Security Notes

- Never commit `.env`, `.env.*`, `.dev.vars`, `*.pem`, `*.key`, `node_modules/`, or `target/`.
- Configure all Worker secrets exclusively through Wrangler (`wrangler secret put <NAME>`), never in source code or desktop binaries:
  - `GUMROAD_PRODUCT_ID`
  - `SIGNING_SECRET`
  - `SEPAY_WEBHOOK_SECRET`
  - `RESEND_API_KEY`
  - `ALERT_FROM_EMAIL`
- Rotate `SEPAY_WEBHOOK_SECRET` before public launch if a test token was ever pasted into terminal logs.

## Landing Page

`landing/index.html` is a standalone, zero-build bilingual SPA (`VI / EN`) featuring a fixed header, left navigation sidebar, searchable country selector, automated Vietnam VietQR checkout (`100.000đ`), and international Gumroad checkout (`$19`). It can be previewed locally or deployed directly to Cloudflare Pages.

## Support

- **Email:** `nguyendaiphuc04@gmail.com`
- **Zalo:** `0974572731` (Nguyễn Đại Phúc)
- **Facebook:** [Nguyễn Đại Phúc](https://www.facebook.com/share/1CPWpViPxr/?mibextid=wwXIfr)

## License

Proprietary — all rights reserved. Do not redistribute source code publicly.
