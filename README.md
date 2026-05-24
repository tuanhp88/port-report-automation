# Port Operations Report Builder

Offline desktop app that consolidates daily port-operation Excel exports (CATOS, VTOS, SMP) into a single formatted report workbook.

Built as a real freelance deliverable; published here as a portfolio sample. Sample data and customer-specific identifiers have been removed.

## Why this project

A port operations team was burning ~3 hours every day copy-pasting between
3 source spreadsheets to produce one daily report. This app replaces that
workflow with one click:

1. Drop in source files (auto-detects which file is which)
2. Click **Run report**
3. Get the consolidated, formatted workbook

Runs fully offline. The compiled installer ships everything (Electron shell,
Next.js UI, Python worker, openpyxl templates) so the end user doesn't
install Python or Node.

## Architecture

```
+------------------+        IPC        +-------------------+
|  Next.js (React) | <---------------> |  Electron main    |
|  Tailwind, R3F   |                   |  process (Node)   |
+------------------+                   +---------+---------+
                                                 |
                                                 | spawn (stdin/stdout JSON)
                                                 v
                                       +-------------------+
                                       |  Python worker    |
                                       |  pandas, openpyxl |
                                       |  (PyInstaller)    |
                                       +-------------------+
```

- **`app/`, `components/`, `lib/`** — Next.js 16 / React 19 / Tailwind UI
- **`electron/`** — main process, IPC, file dialogs, child process orchestration
- **`worker/khp_worker.py`** — Python worker. pandas + openpyxl. Reads
  source `.xlsx` files, normalises the sheets, runs the calculation
  pipeline, and writes the output workbook against a styled template.
- **`templates/`** — anonymised Excel templates. Header rows, column
  widths, and conditional formatting are preserved across runs.
- **`scripts/`** — packaging helpers (`package-slim-portable.js`,
  `verify-worker-fresh.js`, source manifest generator).
- **`launcher-src/`** — small Windows launcher executable.
- **`khp-worker.spec`** — PyInstaller spec for the worker.

## Tech stack

- Next.js 16 + React 19 + Tailwind 4
- Electron 41 (main + preload), `electron-builder`
- Python 3.12 worker with `pandas`, `openpyxl`, packaged via PyInstaller
- IPC: `ipcMain.handle` + preload `contextBridge` (no remote module)
- Three.js / `@react-three/fiber` for the landing visual
