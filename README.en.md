# Yophoon X20 Toolkit (Video, Manga & PDF)

[Tiếng Việt](README.md) | [English](README.en.md) | [Русский](README.ru.md)

A Node.js tool with a 3-tab web interface designed for the **Yophoon X20** media player:

1. **Video Converter Tab (MP4):** Scans a video folder, detects files incompatible with the X20, shows a modal with detailed incompatibility reasons, and batch-converts them to MP4 (`H.264 Main L3.1`, `yuv420p` 8-bit, `AAC Stereo`, `≤ 30fps`, `800×480` or `720p`).
2. **Image / Manga Renamer Tab (`01, 02...`):** Scans a root directory containing multiple manga series (e.g., `I:\IMG\manga`), automatically detects all series folders and chapter subfolders with unpadded numbered images (`1, 2... 10`), shows a confirmation modal, and batch-renames them to `01..99`, `001..999`, `0001..9999`, or up to `00001..10000+` (5 digits) so the Yophoon sorts them in the right order.
3. **PDF → Images Tab (`01, 02...`):** Selects a single PDF file or a folder containing multiple PDFs, automatically exports each page as sequentially numbered JPG/PNG images (`01.jpg`, `02.jpg`... or zero-padded up to 5 digits for `10000+` pages), and normalizes folder names (`Tap 1 → Tap_01`).

## System Requirements

- **Node.js** >= 18
- **FFmpeg** and **FFprobe** available in `PATH` (only required for the Video tab; the Manga Renamer and PDF → Images tabs run directly with Node.js + `mupdf`)

## How to Run

### Quick Start (automatic environment setup)

Run `start.sh` in the repository root to automatically check/install Node.js, FFmpeg, npm dependencies, and launch the app (supports Linux, macOS, WSL, and Windows Git Bash):

```bash
./start.sh
```

### Manual Start

```bash
cd yophoon-x20-converter
npm install
npm start
```

By default, the server runs at `http://127.0.0.1:3456` and opens your browser automatically.
To run without opening the browser automatically:

```bash
cd yophoon-x20-converter
node src/server.js --no-open
```

(Or `./start.sh --no-open`)

## Running Tests

```bash
cd yophoon-x20-converter
npm test
```

