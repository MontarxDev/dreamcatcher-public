# One-stop features workspace (2026-07-24)

## Goals
1. Ship deferred writing-suite slices (chat allow-edits, prose routing, purple in-editor preview, CSV import, Bible underlines, series grouping).
2. Make DreamCatcher a **one-stop shop** for local AI: detect Ollama → install if needed → recommend models for hardware → pull models in-app.
3. Non-destructive trust model preserved. Tests green. Rebuild AppImage + deb.

## Feature specs

### F1 — Ollama install + hardware model picker (Settings → AI)
- Detect Ollama via `/api/tags` on configured base URL.
- **Install Ollama** (Linux): confirm → open official install flow (`ollama.com` + optional guided `install.sh` via shell with clear copy of what runs). Prefer browser download + “Recheck” if install script not available.
- **Model catalog** ranked by estimated RAM (`navigator.deviceMemory` or fallback tiers).
- **Pull** selected model via Ollama `POST /api/pull` with progress in UI.
- Set as default Ollama model on success.

### F2 — Chat Allow edits
- Toggle: Chat only | Allow edits (with confirm before applying).
- When Allow edits: assistant may propose JSON actions (`set_style`, `append_timeline`, `add_character`, `insert_note`) reviewed via ConfirmDialog then applied.

### F3 — Prose modes → preferred models
- Map Literary / Commercial Excellent / Clear & Direct / Experimental to preferred Ollama model tags when local; set `ollamaModel` preference if model present.
- Craft hints already exist; add optional auto-select when available.

### F4 — In-editor purple rewrite preview
- `previewRewriteInEditor` shows the rewrite as a purple, read-only decoration (`.dc-rewrite-preview` widget; the original stays in the document, hidden — `src/lib/rewritePreview.ts`, PR #60). The first version wrapped inserted text in a span the schema stripped, so the purple never showed and the text was saved; see HOW-IT-WORKS §12.

### F5 — CSV import (characters / locations)
- Settings or Bible Import CSV: name,role,personality,appearance or name,notes.
- Merges non-destructively into Bible.

### F6 — Bible detection underlines
- TipTap decoration plugin: underline names of Bible characters/locations in the editor (non-interactive highlight).

### F7 — Series grouping (MVP)
- Optional `seriesName` on projects (localStorage metadata map) + Homepage group by series.

## Implementation order
F1 → F4 → F6 → F2 → F5 → F3 → F7 → tests → packages

## Status (2026-07-24)
- F1 Ollama one-stop (Get Ollama, recheck, hardware catalog, pull) — done
- F2 Chat Allow edits + confirm apply — done
- F3 Prose mode preferred Ollama models — done
- F4 In-editor purple rewrite preview — done
- F5 Bible CSV import — done
- F6 Bible detection underlines — done
- F7 Series name on project cards — done

## Out of scope this pass
- Full proprietary manuscript-project binary format (manuscript import + CSV still cover most needs)
- Chat that silently rewrites whole novels without confirm
