# Stick-It 🗒️

**Stick-It** is an aesthetic, tactile sticky notes app for Windows that looks and feels like **real paper taped to your monitor** — paired with a **Notion-style `/` slash-command block editor** and **two-way Notion workspace sync**.

## ✨ Features

- **Authentic Sticky Note Aesthetics**
  - **6 Top Attachments:** Click the tape strip on any note to cycle through *Masking Tape*, *Frosted Clear Tape*, *Dual Corner Tapes*, *Botanical Washi*, *Gingham Washi*, and a *3D Red Pushpin*.
  - **Custom RGB Color Grid + Variable Saturation:** 7 curated paper stocks out of the box, plus a built-in **2D RGB Spectrum Grid** & **0–100% Saturation slider** to tune existing colors or add unlimited custom colors.
  - **Paper Surfaces, Fonts & Sizes:** Switch between *Ruled Lines*, *Matte Plain*, *Dot Grid*, and *Graph Grid*, choose *Handwritten*, *Notion Sans*, or *Editorial Serif*, and adjust font size (`11px`–`30px` or `Ctrl + +` / `Ctrl + -`) with automatic ruled-line spacing.
  - **Hand-Drawn Cursors:** Sketchy wooden pencil cursor (plus fountain pen, studio marker, minimal ink dot, or system default).
- **Desktop Pinning & Per-Color Window Memory**
  - Floating frameless transparent sticky notes stay **Always-on-Top** (never minimize when clicking elsewhere) — or switch to **On-Demand** mode in Preferences.
  - **8-Edge & 4-Corner Resizing** with **per-color remembered dimensions**: each color remembers the last size you gave it.
  - **External Side Style Studio:** Opening the color & font studio docks a companion panel *next* to your sticky note so your note text stays 100% uncovered while previewing styles.
  - **Roll-Up Shade Mode** (`^`), **Central Corkboard & Topic Kanban Hub**, and **System Tray** controller.
  - **Right-Side Taskbar Quick-Dock:** Native Windows 11 taskbar icon beside the `^` tray arrow — hover for a smooth spring popup with compact macOS-sized color dots for every category plus a **`+`** button to create a new category (with optional custom color) and open a note instantly.
  - **Customizable Global Hotkeys:** Built-in live key recorder in **Settings → Quick Launch & Hotkeys** (defaults: `Ctrl+Shift+N` new note, `Ctrl+Shift+H` open Hub) with conflict detection, Reset/Disable controls, and default category selection.
- **Notion Block Editor & Two-Way Notion Sync**
  - Type `/` (or Markdown triggers `# `, `## `, `[] `, `- `, `1. `, `> `, `" `, ```` ``` ````, `---`) for Headings, To-do checklists, Bulleted/Numbered lists, collapsible Toggles, Callouts, Quotes, Code snippets, and Dividers.
  - Sync sticky notes, blocks, checklists, and color-coded topics two ways with any Notion database or page.

---

## 📥 Download & Run (For Users — Windows 10 / 11)

Grab the latest Windows release from the **[Releases](https://github.com/tyDURDEN1210/Stick-It/releases/latest)** tab:

- **`Stick-It-Setup-1.2.0.exe`** — Standard Windows Installer (adds Desktop & Start Menu shortcuts).
- **`Stick-It-Portable-1.2.0.exe`** — Zero-install single-file Portable app (download and double-click anywhere).

> **Note on Windows SmartScreen:** Because Stick-It is a free open-source community app without a commercial Authenticode certificate, Windows may display *"Windows protected your PC"* on first launch. Click **More info → Run anyway** to open it.

---

## 🛠️ Development & Iterating (Making Changes)

Everything stays editable with live hot-reload:

```powershell
# 1. Install dependencies (first time only)
npm install

# 2. Live development mode (hot-reloads UI edits instantly)
npm run dev

# 3. Quick local launch (or double-click "Launch Stick-It.bat")
npm start

# 4. Build standalone downloadable Windows .exe Installer & Portable .exe
npm run dist
```

Running `npm run dist` outputs fresh executables in `release/`:
- `release/Stick-It-Setup-<version>.exe`
- `release/Stick-It-Portable-<version>.exe`

### Publishing Updates to GitHub + Auto-Releases

A GitHub Actions workflow (`.github/workflows/release.yml`) is included. Whenever you push a new version tag, GitHub automatically builds and attaches the Windows `.exe` downloads to a GitHub Release:

```powershell
git add .
git commit -m "Describe your new feature"
git push

# Optional: publish a new downloadable Release on GitHub
git tag v1.0.1
git push origin v1.0.1
```

## 📄 License

MIT
