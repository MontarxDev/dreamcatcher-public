# Shell, Chat, STT, import/export, backend

Companion to root [`HOW-IT-WORKS.md`](../../HOW-IT-WORKS.md).

---

## App shell

### Views

- Home: project list, series groups, import  
- Editor: three-column workspace  

### Global always-mounted panels

Bible, Settings, Draft, Canvas, World Map, Plugins, Recycling Bin, Promise Tracker, Analyze Review, Write settings, Confirm, Toasts, Command Palette, Image Lightbox, Dependency Gate, About, Find/Replace.

### Toolbar

Registry: `toolbarToolRegistry.ts` — 17 pin-able tools + custom pinned plugins.  
Default pins: Write, Rewrite, Describe, Brainstorm.  
More Tools groups: writing → storyMap → aiReview → selection → visualize → plugins.

### Selection menu

| Mode | Primary | Secondary |
|------|---------|-----------|
| Word | Comment, Describe, Quick Edit, Related Words, Brainstorm | — |
| Sentence+ | Comment, Rewrite, Expand, Describe, Quick Edit, Brainstorm | Visualize, Feedback, Analyze, Continuity |

Selection frozen into pending sources for Replace-safe ranges.

### Command palette (Ctrl/Cmd+K)

Navigation, Bible, Settings, export/import, Draft/Canvas/World Map/Plugins/Recycle, Write/Rewrite, Analyze, Continuity (AI-gated), New project, About, Focus mode, Find & Replace.

### Status badge

Reflects `isAiReady` for local/cloud/hybrid; Check refreshes Ollama and/or key presence.

---

## Chat

### Prompt assembly (`sendChatMessage`)

1. User + empty assistant messages  
2. Recent editor ~300 words (skip if excludeFromAi)  
3. Bible: slim 900w default or full 1500w; format cache + per-thread hash reuse  
4. System: role + no inventing facts + edit protocol + project + Bible + recent  
5. Prior 12 messages × 700 chars (strip JSON fences on assistant)  
6. Stream via `callAI` tool `chat`  

### Allow edits

Parsed ```json actions (max 8): insert_editor, set_style, append_timeline, append_synopsis, add_character, add_location.  
**Review & apply** confirm dialog. Insert button uses `proseForEditorInsert`.

---

## Voice / STT

Independent of Ollama/cloud keys.

```
Mic → capture (native or web)
  → Whisper (Transformers.js) or Vosk (Tauri)
  → cleanTranscript
  → insert at frozen anchor (tiptap | textarea | chat)
```

Settings: engine auto/whisper/vosk, model size, device, toggle/hold/autostop, optional auto-send chat.

Tauri: full `stt_*` capture/device/Vosk/session command set. Whisper never runs in Rust.

---

## Import / Export

### Accept

`.zip,.zip,.json,.txt,.md,.docx,.pdf,.rtf` (+ MIME). `.doc` rejected.

### `.zip` includes

Project, documents (+ excludeFromAi), Bible, History (no data-URL images), Canvas, plugins config, image blobs.

### Never exported

API keys / secrets (assertNoSecrets scan). Series JSON export has no full manuscripts.

### Manuscript import

Chapter split → new project with HTML docs per chapter.

---

## Projects / series / recycle

- SQLite projects & documents via Tauri  
- Soft-delete → Recycling Bin (projects, docs, bible trash, canvas/draft local trash)  
- Series: membership, Codex, book order, inject prior books / codex flags  
- `excludeFromAi` on docs: out of Analyze, lookback, Chat recent  

---

## Tauri backend map

| Area | Examples |
|------|----------|
| DB | list/create/rename/delete/restore projects & docs, story bible get/save |
| Secrets | set/get/has/clear keys → secrets.json 0600 |
| Images | project image CRUD |
| STT | capture, devices, Vosk, models |
| Ollama | detect, install, ensure running |
| Deps/hardware | system check, probe |
| Export | write_export_file under exports/ |

**Not in Rust:** LLM chat, Analyze orchestration, Whisper, History/Canvas/Series persistence (mostly frontend).

### Paths

- `~/.local/share/DreamCatcher` — db, secrets, exports, models, logs  
- `~/.cache/DreamCatcher` — STT sessions, install cache  

---

## Settings tabs

Account · Appearance · AI & Models · Voice · Shortcuts · Data · About  

AI tab: mode, Ollama setup, cloud providers/keys, hybrid per-tool routing, defaults, Analyze chunk words.

---

*See root HOW-IT-WORKS.md and sibling deep-dives for writing tools and AI routing.*
