# Feature audit: Voice/STT · Import/Export · Projects/Series/Recycle · Tauri backend/secrets

**Date:** 2026-08-02  
**Type:** Wave 1 implementation audit (read-only)  
**Scope:** Voice/STT, import/export, projects/series/recycle, Tauri backend & secrets  
**North star:** `docs/plans/HOW-IT-SHOULD-WORK.md` (offline-first, non-destructive, no keys in SQLite/exports)  
**How-it-works:** `HOW-IT-WORKS.md` §19–21 · `docs/how-it-works/04-shell-chat-stt-backend.md` · `docs/architecture/voice_to_text.md`

---

## 1. Executive summary

| Area | Overall | Trust posture |
|------|---------|---------------|
| **STT / Voice** | **Strong** local path; insert anchors mostly correct | Audio never hits SQLite/exports; independent of AI keys |
| **Import / Export** | **Good** with sharp secret-scan and completeness gaps | Keys not in payload by construction; scan can false-positive or miss edge cases |
| **Projects / Series / Recycle** | **Solid** soft-delete for core entities; series/local-state incomplete | Manuscript soft-delete works; series not cleaned on project delete |
| **Tauri secrets / paths** | **Correct** design (keys outside SQLite, 0600 file) | Full keys cross IPC by design; browser is memory-only |

**Top risks (by severity):**

| Sev | ID | Finding |
|-----|-----|---------|
| **high** | EXP-01 | `assertNoSecrets` false-positives on manuscript prose (`Authorization`, `api key`, `sk-…`) can **block legitimate exports** |
| **high** | EXP-02 | Soft-deleted **images** are included in `.zip` (no `deletedAt` filter in `collectImageBundle`) |
| **high** | STT-01 | Whisper **first-run requires network** (`allowLocalModels = false`); offline-first claim is conditional |
| **medium** | REC-01 | Project soft-delete / purge does **not** detach series membership → ghost members & stale series |
| **medium** | REC-02 | Document **restore is single-row**; cascade soft-delete of folder children is not re-attached on parent restore |
| **medium** | IMP-01 | Manuscript / project zip import **soft-deletes** default “Untitled” instead of purge → Recycling Bin pollution |
| **medium** | STT-02 | Engine `"auto"` never calls `sttResolveEngine`; always Whisper (Vosk unused unless explicit) |
| **medium** | STT-03 | TipTap insert always appends a trailing space; textarea/chat double-run `cleanTranscript` |
| **medium** | GAP-01 | Series, Draft, World Map, Analyze state **not** in `.zip`; Series/Canvas/Draft live in **localStorage** even on Tauri |
| **medium** | BRW-01 | Browser: secrets/projects/images are ephemeral or localStorage — not durable offline desk app parity |
| **low** | SEC-01 | `secrets_get_key` returns full key over IPC (necessary; XSS surface) |
| **low** | STT-04 | Hold-mode mic has no `pointerleave` / capture — can leave recording stuck if pointer released off-button |
| **low** | STT-05 | Failed STT sessions leave PCM under `~/.cache/.../sessions` (privacy; intentional for recovery) |
| **question** | Q-01 | Should project export include series membership / Draft / World Map? |
| **question** | Q-02 | Should `"auto"` STT pick Vosk on low-RAM hardware? |

---

## 2. Inventory (code map)

### 2.1 Voice / STT

| Layer | Path | Role |
|-------|------|------|
| Types | `/home/davis/Documents/DreamCatcher/src/domain/stt/types.ts` | Engines, anchors, `InsertTarget`, capture result |
| Capture | `src/domain/stt/capture.ts` | Tauri `stt_capture_*` vs web `getUserMedia` + ScriptProcessor |
| Client | `src/domain/stt/sttClient.ts` | Engine dispatch, Vosk invoke, Whisper handoff |
| Whisper | `src/domain/stt/whisperClient.ts`, `whisperWorkerClient.ts`, `whisperInfer.worker.ts` | Transformers.js ASR |
| Merge | `src/domain/stt/chunkMerge.ts` | Overlapping window merge for long sessions |
| Insert | `src/domain/stt/insertTranscript.ts` | `cleanTranscript` / `spliceTranscript` |
| Mic resolve | `src/domain/stt/resolveMicSelection.ts` | Saved device fallback |
| Store | `src/stores/sttStore.ts` | Single session; freeze anchor; stop → transcribe → insert |
| UI | `src/components/voice/*` | `MicButton`, `VoiceTextarea`, `RecordingTray`, overlay |
| Editor | `src/lib/editorRegistry.ts` | `insertAtEditorAnchor`, selection freeze |
| Call sites | `DocumentEditor` (tiptap), `VoiceTextarea`, `ChatPanel`, `useMenuBridge` |
| Settings | `settingsStore` | `sttEngine`, model, device, mode, fillers, debug WAV, autostop |
| Rust | `src-tauri/src/stt/*`, `commands/stt.rs` | Capture, devices, Vosk, sessions, models |

### 2.2 Import / Export

| Layer | Path | Role |
|-------|------|------|
| Export build | `src/domain/export/buildProjectZip.ts` | Payload, `assertNoSecrets`, encode/decode |
| Export IO | `src/domain/export/exportImport.ts` | Active project export + import apply |
| ZIP | `src/domain/export/zip.ts` | STORE-only zip |
| Types | `src/domain/export/types.ts` | `ProjectZipPayload` v1 |
| Import router | `src/domain/import/importAnyFile.ts` | Format accept + route |
| Manuscript | `src/domain/import/importManuscript.ts`, `parseManuscript.ts`, `splitChapters.ts` | New project per file |
| Series export | `src/domain/series/exportImport.ts`, `seriesIo.ts` | Separate JSON; reuses `assertNoSecrets` |
| Tauri write | `src-tauri/src/commands/export.rs` | `write_export_file` → `exports/` |

### 2.3 Projects / Series / Recycle / excludeFromAi

| Layer | Path | Role |
|-------|------|------|
| Types | `src/domain/projects/types.ts` | Project, DocumentNode, `excludeFromAi` |
| API | `src/domain/projects/api.ts` | Tauri vs `memoryApi` |
| Memory | `src/domain/projects/memoryApi.ts` | Browser soft-delete parity |
| excludeFromAi | `src/domain/projects/excludeFromAi.ts` | Pure filters for AI assemblers |
| projectStore | `src/stores/projectStore.ts` | Active project/docs, body persist |
| seriesStore | `src/stores/seriesStore.ts` | Persist `dreamcatcher.series` v2 |
| Series continuity | `src/domain/series/assemblePriorBookContinuity.ts` | Prior-book injection (pure) |
| recycleStore | `src/stores/recycleStore.ts` | Bin UI state + restore/purge/empty |
| empty bin | `src/domain/delete/emptyRecycleBin.ts` | Ordered bulk purge |
| trash types | `src/domain/delete/trashTypes.ts` | Unified row model |
| delete guard | `src/domain/delete/deleteGuard.ts` | Lock-delete (minimal) |
| DB | `crates/dreamcatcher-db/src/lib.rs` | Soft-delete columns, cascade purge |
| UI | `RecyclingBinPanel`, Homepage delete, LeftSidebar exclude flag |

### 2.4 Tauri backend / secrets / paths

| Layer | Path | Role |
|-------|------|------|
| Entry | `src-tauri/src/lib.rs` | Full command registration, menus |
| Paths | `src-tauri/src/paths.rs` | XDG data/cache, STT dirs, logs |
| Secrets core | `src-tauri/src/secrets.rs` | `secrets.json` 0600 |
| Secrets IPC | `src-tauri/src/commands/secrets.rs` | set/get/has/clear/list |
| Frontend secrets | `src/ai/secrets.ts` | Tauri invoke vs in-memory Map |
| DB commands | `src-tauri/src/commands/db.rs` | Projects/docs/bible |
| Images | `src-tauri/src/commands/images.rs` | Soft-delete images on disk |
| Capabilities | `src-tauri/capabilities/default.json` | `core:default`, `opener:default` only |

---

## 3. Voice / STT — deep audit

### 3.1 Intended contract (docs)

From HOW + architecture:

```
Mic → capture (native or web)
  → Whisper (Transformers.js) or Vosk (Tauri)
  → cleanTranscript
  → insert at frozen anchor (tiptap | textarea | chat)
```

- Independent of Ollama / cloud keys.  
- Modes: toggle / hold / autostop.  
- Optional auto-send dictated chat.  
- Audio/transcripts never in SQLite or project exports.  
- Native capture avoids WebKitGTK `getUserMedia` failures on Mint.

### 3.2 Capture pipeline

**Tauri (`startNativeCapture`):**

1. `listen("stt://level")` for RMS.  
2. `stt_capture_start({ deviceId })` → Rust spawns `pw-record` / `parec`, writes s16le PCM to `~/.cache/DreamCatcher/stt/sessions/{id}.pcm`.  
3. Pause skips writes while draining pipe (no gap-fill silence samples).  
4. Stop returns `CaptureSessionInfo`; limit at **4 hours** emits `stt://limit` → store auto-`stop()`.  
5. Whisper session path reads **chunks** via `stt_session_read_chunk` (bounded ~35s f32); never loads full long recording into JS heap.  
6. Cleanup on success; **keep session on failure** for recovery/debug.

**Browser (`startWebCapture`):**

1. `getUserMedia` + `ScriptProcessor` (deprecated API; works, not ideal).  
2. Cap **10 minutes** (`WEB_MAX_SAMPLES`).  
3. Returns in-memory `Float32Array` at 16 kHz.  
4. No disk session; no Vosk.

**Verdict:** Native path is production-grade and memory-bounded. Browser is preview-quality (expected).

### 3.3 Engine resolution

| Setting | Actual behavior |
|---------|-----------------|
| `whisper` | Whisper always |
| `vosk` | Tauri Vosk; browser throws “Vosk requires the desktop app” |
| `auto` | **Always Whisper** in both Rust `resolve_engine` and TS `transcribeCaptureResult` (`opts.engine === "vosk"` only) |

`sttResolveEngine` exists but is **not used** by `sttStore` / `transcribeCaptureResult`. Auto never prefers Vosk for low RAM despite architecture notes.

**STT-02 · medium:** `"auto"` is a marketing label for Whisper; Vosk is opt-in only.

### 3.4 Offline-first honesty

| Path | Offline after setup? |
|------|----------------------|
| Native capture + Vosk (downloaded) | **Yes** |
| Whisper after model cached in webview | **Yes** (architecture doc) |
| Whisper first download | **No** — `env.allowLocalModels = false`; load pulls HuggingFace (`Xenova/whisper-*`) |
| Browser mic | Depends on browser permissions; no Vosk |

**STT-01 · high (product trust):** HOW/offline-first STT is true only after Whisper weights are cached **or** Vosk is installed. First dictation on a clean install needs network unless user pre-downloads Vosk. Settings should make “download for offline” explicit (partially present for Vosk; Whisper preload exists as `preloadWhisperModel` but is not forced).

### 3.5 Insert anchors (critical UX correctness)

`captureAnchor` freezes selection **at start of listening**:

| Target | Anchor | Insert |
|--------|--------|--------|
| **tiptap** | `getEditorSelectionAnchor()` → `{from,to}`; fallback `{1,1}` | `insertAtEditorAnchor(finalText + " ", from, to)` |
| **textarea** | `selectionStart/End` or end of value | `spliceTranscript` with smart spaces + caret restore |
| **chat** | `draft.length` at start (start=end) | splice into draft; optional `sttSendDictatedChat` → `send` + clear |

**What works well:**

- Freezing TipTap range avoids “selection moved while recording” clobber.  
- Textarea overlay shows provisional text / bars at frozen caret.  
- Single global session: second field cancels first (or toggles same field).  
- Menu bridge can dictate into document editor.

**Gaps / bugs:**

1. **STT-03 · medium — TipTap trailing space always:**  
   `finalText + " "` ignores following character; can create double spaces or space before punctuation if selection was mid-word replacement (selection delete handles mid-range, but always adds space after insert).

2. **STT-03 · medium — double `cleanTranscript`:**  
   Store cleans once, then `spliceTranscript` cleans again for textarea/chat. Usually idempotent; still wasteful and can interact oddly with edge filler rules.

3. **Chat anchor = draft length at start:**  
   If user types in chat while recording, insert still goes to the **old** length (middle of draft), not live caret. Consistent with freeze policy but not with textarea (which freezes selection at start, same class of issue). Document this as intentional or re-sample caret on stop for chat-only.

4. **Provisional text** only for Whisper **session** path (`onProgress`). Short web recordings get no provisional overlay text.

5. **Hold mode (STT-04 · low):**  
   `onPointerDown` start / `onPointerUp` stop only on the button. No `setPointerCapture` / `pointerleave` → releasing outside can leave listening until manual stop.

6. **Error UI:** Mic shows MicOff and opens Settings → Voice; `cancel()` clears session but error message is only in store (`error` field) — tray not shown when `status === "error"`.

### 3.6 Transcript cleanup

`cleanTranscript` order: whitespace → optional fillers → optional repeats → punct spacing → capitalize + mid-sentence capitals.  
Defaults: fillers/repeats **off** (settings). Matches “don’t over-edit the writer’s speech” principle.

### 3.7 Privacy

| Concern | Status |
|---------|--------|
| Audio in SQLite | No |
| Audio in `.zip` | No |
| Debug WAV `~/.cache/DreamCatcher/stt/last.wav` | Opt-in `sttDebugWav` |
| Failed session PCM retention | Yes (recovery) — **STT-05 · low** privacy leftover until `cleanup_stale_sessions` (~24h orphans) or success cleanup |
| Deps install log lines for whisper | Metadata only (model, sample counts, errors) — not full transcript |

### 3.8 UI surface completeness

| Surface | Dictation |
|---------|-----------|
| Document editor | Yes (`document-editor` + menu bridge) |
| VoiceTextarea (settings, draft, tools) | Yes |
| Chat | Yes (`chat-draft`, optional auto-send) |
| Arbitrary non-Voice fields | No (by design) |

Recording tray: pause/resume/stop/cancel + level + progress. Solid.

### 3.9 Tests

Present: `insertTranscript`, `chunkMerge`, `resolveMicSelection`, `capturePcm`, `whisperClient` helpers.  
Missing: integration tests for anchor freeze / multi-field cancel / engine auto.

---

## 4. Import / Export — deep audit

### 4.1 Intended contract

| Path | Result |
|------|--------|
| Manuscript txt/md/docx/pdf/rtf | New project; one doc per chapter; **never auto-Analyze** |
| `.zip` | Full project restore (docs, Bible, History sans data-URL blobs, Canvas, plugins, images); **never API keys** |
| Legacy `.doc` | Clear convert error |
| Series JSON | Codex/membership only; confirm on collision |

Homepage / Command Palette / Settings Data: post-import toast invites Analyze (CTA) — trust-preserving.

### 4.2 `.zip` contents vs gaps

**Included (`buildProjectZipPayload` + images):**

- Project metadata  
- Documents (body, kind, sortOrder, **excludeFromAi**)  
- Story Bible enabled + data  
- History (data-URL images stripped from cards)  
- Canvas cards  
- Plugins custom/favorites/pinned  
- Image index + blob files  

**Not included (GAP-01 · medium / Q-01):**

- Series membership / Series Codex  
- Draft scenes / prose mode per project  
- World Map graph  
- Promise tracker / continuity state  
- Analyze review pending  
- Soft-deleted docs/images (docs correctly absent from live list; images **incorrectly may be included** — see EXP-02)  
- Settings / secrets (correct)

**Export write path:** Tauri tries `write_export_file` then **also** browser download; on failure falls back to download only. Filename sanitized on Rust side.

### 4.3 Key leakage risk (EXP / SEC)

#### Design (good)

1. Secrets live in `secrets.json` only — never in SQLite `settings` table for keys.  
2. `ProjectZipPayload` type has **no** secret fields.  
3. `encodeproject zip` serializes payload then **`assertNoSecrets`**.  
4. Import `validatePayload` re-scans.  
5. Series export uses same `assertNoSecrets`.  
6. History sanitizer strips `data:` image URLs (size + accidental key-in-data-url).  
7. Frontend `settingsStore` does not persist API key strings (keys via `src/ai/secrets.ts`).  
8. Browser keys are **in-memory Map only** — not localStorage.

#### `assertNoSecrets` patterns

```text
/api[_-]?key/i
/xai-/i
/sk-[a-zA-Z0-9]/
/Authorization/i
/"grok"\s*:\s*"[^"]{8,}"/
secrets.json
```

**EXP-01 · high — false positives:**  
Any manuscript, character note, or History card containing dialogue like “Authorization denied”, “API key under the mat”, or a crypto string matching `sk-…` **blocks export entirely**. That violates offline-first “export my work” reliability for fiction. Prefer:

- Structural guarantees (no secret fields in payload — already true), plus  
- Scan only known dangerous locations (plugin prompts? history?), or  
- Soft-warn + “export anyway” rather than hard throw on prose.

**False negatives (residual):**

- User pastes a key into a chapter body with unusual form (e.g. bare hex) — not scanned.  
- Image EXIF / binary not scanned (unlikely for API keys).  
- Custom plugin instruction text containing keys would be exported if patterns miss.  
- Soft-deleted images with prompts containing keys still export if EXP-02 stands.

**EXP-02 · high — soft-deleted images export:**

```ts
// exportImport.collectImageBundle
const index = await imageRepoApi.list(projectId);
for (const img of index.images) {
  const dataUrl = await imageRepoApi.getDataUrl(...); // no !deletedAt check
}
```

`list_project_images` returns full index including `deletedAt`. Bin images can reappear after “delete” via export/import. Filter `!img.deletedAt` (and omit deleted from index in archive).

### 4.4 Import path correctness

**Manuscript (`importManuscriptFile`):**

1. Parse → chapters.  
2. `createProject(name)`.  
3. Soft-delete all existing docs (default Untitled).  
4. Create chapter docs + bodies.  
5. Open project + editor.  

**IMP-01 · medium:** Soft-delete of bootstrap Untitled leaves Recycling Bin entries after every import. Should **purge** or create project without default doc for import, or purge after soft-delete.

**project zip import (`applyproject zipImport`):**

1. New project `"{name} (imported)"`.  
2. Soft-delete defaults (same IMP-01).  
3. Recreate docs preserving excludeFromAi.  
4. Bible load/set/persist.  
5. Remap images to new projectId; save blobs.  
6. Canvas set; merge plugins; remap history IDs.  
7. Open editor.  

Does **not** restore series membership (expected given export gap).

**Format router:**

- `.json` treated as **project zip attempt** (`isproject zipFormat`), not series. Series import is a separate Settings/Data action.  
- `.zip` treated as project zip.  
- `.doc` rejected clearly.  

Series import is non-destructive with confirm on id/name collision — good trust loop.

### 4.5 Tests

`projectZip.test.ts`: round-trip, history strip, images folder, assertNoSecrets rejection.  
Series exportImport tests.  
Manuscript detect/split/plainToHtml tests.  
Missing: export image deletedAt filter; assertNoSecrets false-positive fixtures on prose.

---

## 5. Projects / Series / Recycle / excludeFromAi

### 5.1 Projects & documents (SQLite / memory)

**Soft-delete model (DB):**

- `projects.deleted_at` / `documents.deleted_at`  
- `list_*` filters null deleted; `list_deleted_*` for bin  
- Document delete cascades to **descendants** (soft)  
- Project soft-delete does **not** soft-delete documents (restore project keeps docs)  
- `purge_project` hard DELETE → FK CASCADE docs + story_bibles  
- `exclude_from_ai` column (migration), default 0  

**Browser `memoryApi`:** mirrors soft-delete, cascade doc delete, exclude flag, word counts. Durable only via `localStorage` key `dreamcatcher.memory.db.v1`.

**projectStore:** clean open/close/rename/delete/body persist; exclude setter. No series coupling on delete.

### 5.2 excludeFromAi

**Enforced in:**

- `docsEligibleForAi` / `isExcludedFromAi`  
- Analyze `collectSourceText` (no silent fallthrough to another chapter)  
- Chat recent lookback  
- Write lookback  
- Story tools recent prose  
- Chapter continuity assembler  

**UI:** LeftSidebar visual dim + toggle.  
**Export:** flag preserved round-trip.

**Verdict:** Trust control is real, multi-path, and tested. Complete for “research notes never feed AI” intent.

### 5.3 Series

- Persist localStorage `dreamcatcher.series` v2 with migrate from name-badge map.  
- Shared Codex, timeline, book synopses, inject flags, member order.  
- Export/import series JSON without manuscripts.  
- Prior-book continuity pure assembler with word budget.  

**REC-01 · medium — lifecycle hole:**

Homepage `deleteProject` only calls `projectsApi.deleteProject` — **does not** `removeProjectFromSeries`.  

Effects:

- Series still lists soft-deleted project ids in `memberProjectIds`.  
- Homepage grouping uses live projects list → deleted book disappears from UI but series record keeps ghost id.  
- Purge project leaves permanent ghost members / bookSynopses keys.  
- Prior-book continuity may reference synopsis for deleted ids if still in order.  

**Fix direction:** on soft-delete optionally keep membership (restore reappears in series) **or** detach; on purge always `removeProjectFromSeries` / scrub id.

**Also:** Series data is **not** in SQLite — clearing site data / webview storage loses series while manuscripts remain (Tauri). Offline desk durability inconsistency (**GAP-01**).

### 5.4 Recycling Bin completeness

| Kind | Soft-delete | Restore | Purge | Notes |
|------|-------------|---------|-------|-------|
| Project | Yes | Yes | Yes | Confirm soft-delete copy |
| Document | Yes (+ descendants) | Single row only | Yes | **REC-02** |
| Bible character/location/beat/scene | Bible trash array | Yes | Yes | Bulk empty clears all trash per project |
| Image | `deletedAt` on index | Yes | Yes (+ file) | |
| Canvas card | localTrash persist | Yes | Yes | Not in SQLite |
| Draft scene | localTrash persist | Yes | Yes | Not in SQLite |
| History cards | No soft-delete bin | — | Clear history elsewhere | |
| Series | Hard delete series entity only | — | No bin | |
| World map nodes | Not in bin | — | — | |

**emptyBin:** refresh → clear localTrash → ordered purge (images → docs → bible → projects) → second pass → fail if remaining. Robust.

**REC-02 · medium — restore semantics:**

- Soft-delete folder soft-deletes children.  
- `restore_document` clears only that id.  
- Restoring parent does not restore children; restoring child while parent still deleted yields live doc under deleted parent_id (list may show orphan under missing folder).  
- Product choice needed: restore tree vs list all descendants as independent bin rows (current = independent rows, partial tree restore).

**Import pollution (IMP-01)** fills bin with “Untitled”.

**Project soft-delete does not hide document deleted rows belonging only to that project from global `listDeletedDocuments(null)`** — docs of a soft-deleted project still appear if they were themselves soft-deleted; live docs of a soft-deleted project do **not** appear in bin (only the project row). Restoring project restores access to live docs. OK, but bin won’t show “everything under deleted project” as one unit.

### 5.5 deleteGuard

Only `isDeleteLocked` / `assertCanDelete` — protect flag infrastructure. Bible/canvas may not wire lock everywhere; low scope for this audit.

---

## 6. Tauri backend / secrets / paths

### 6.1 Paths (`paths.rs`)

| Path | Purpose |
|------|---------|
| `~/.local/share/DreamCatcher/` | db, secrets, exports, models/stt, logs, projects/images, thumbnails |
| `~/.cache/DreamCatcher/` | stt sessions, last.wav, ollama-install cache |
| Logs | deps-install, analyze-story, ollama-setup (trimmed ~256KB) |

`ensure_app_dirs` creates the tree on startup. Sound XDG layout.

### 6.2 Secrets

**Rust `secrets.rs`:**

- File: `app_data_dir/secrets.json`  
- Mode **0600** on write + reinforce `set_permissions`  
- set empty → remove key  
- list returns provider ids only  
- **Not** in SQLite  

**IPC:** `secrets_set_key | get_key | has_key | clear_all | list_providers`  

**Frontend `src/ai/secrets.ts`:** Tauri vs memory Map; same API for router/providers.

**SEC-01 · low:** `get_key` returns raw secrets into the webview so HTTP clients can call Grok/OpenAI/etc. Necessary architecture. Risk class = webview XSS → key theft. Mitigations already: no key in exports/SQLite; 0600 file; list without values. Do not log keys (verify Settings never console.logs drafts — Settings holds draft in React state only).

**Browser:** keys lost on reload — honest for preview; no false durability.

### 6.3 Command surface (`lib.rs`)

Registered domains match docs: DB, secrets, images, STT (full session set), deps, hardware, ollama, export, logs.  

**Not in Rust (by design):** LLM chat, Analyze orchestration, Whisper inference, History/Canvas/Series persistence.

Menus: New Project, Home, Focus, About, Recycling Bin — emit frontend events.

### 6.4 Capabilities

`default.json` only `core:default` + `opener:default`. No broad FS ACL — STT/export use Rust-side paths. Good least-privilege baseline.

### 6.5 Export command safety

`write_export_file` sanitizes filename to alnum/`._-`, forces `.zip`, writes only under `exports/`. Does not touch secrets. Good.

### 6.6 Image backend soft-delete

Soft-delete marks `deleted_at`, keeps file; restore clears; purge removes file + index entry. Aligns with recycle store. Export collector must respect flag (currently doesn’t — EXP-02).

---

## 7. Browser vs Tauri gap matrix

| Capability | Browser (Vite) | Tauri desktop |
|------------|----------------|---------------|
| Projects/docs | localStorage memory DB | SQLite |
| Secrets | RAM Map | secrets.json 0600 |
| Story Bible | memory/API shim | SQLite |
| Images | RAM | disk under projects/ |
| STT capture | getUserMedia, 10 min | Host audio, 4 h session files |
| Vosk | No | Yes (download models) |
| Whisper | Yes (network first) | Yes (network first) |
| `.zip` write | Download only | Disk `exports/` + download |
| Series/Canvas/Draft | localStorage | **same localStorage** |
| Recycle local trash | localStorage | same |
| Ollama install | N/A / limited | Full |
| Mic device list | enumerateDevices | pactl/wpctl |
| Durability | Tab/profile wipe loses all | SQLite+files survive; **series/canvas/draft still wipeable** |

**BRW-01 · medium:** Browser is a real preview with soft-delete parity, but not offline-first durable. Series/Canvas/Draft durability gap exists **even on Tauri**.

---

## 8. Offline-first alignment (HOW-IT-SHOULD-WORK)

| Principle | Status for this feature group |
|-----------|-------------------------------|
| Local writing without cloud | **Yes** (manuscript CRUD, import, STT after models, export) |
| AI optional / honest offline | STT independent of keys — **Yes** |
| No keys in SQLite/exports | **Yes** by construction + scan |
| Soft-delete for recovery | **Mostly yes** for projects/docs/bible/images/canvas/draft |
| Import never auto-AI | **Yes** (Analyze CTA only) |
| Export restores work | **Partial** — missing series/draft/map; image trash leak; secret-scan false positives |
| Offline STT | **Conditional** (Vosk or cached Whisper) |

---

## 9. Findings catalog (actionable)

### Critical
_None observed for silent manuscript corruption or confirmed key-in-SQLite/export path. Key leakage risk is residual (false negative scan / XSS), not a shipped “keys in project zip” bug._

### High

| ID | Area | Issue | Suggested fix direction |
|----|------|-------|-------------------------|
| EXP-01 | Export | `assertNoSecrets` hard-fails on common prose | Structure-first; narrow patterns; warn UI |
| EXP-02 | Export | Soft-deleted images included in archive | Filter `!deletedAt` in `collectImageBundle` |
| STT-01 | STT | Offline STT not guaranteed first run | Force offline model pack path; surface “works offline” only when ready |

### Medium

| ID | Area | Issue | Suggested fix direction |
|----|------|-------|-------------------------|
| REC-01 | Series | Delete/purge project leaves series ghosts | Detach on purge; decide soft-delete policy |
| REC-02 | Recycle | Restore single-row vs cascade soft-delete | Restore descendants with parent or document in UI |
| IMP-01 | Import | Soft-deleted Untitled litter | Purge bootstrap docs on import |
| STT-02 | STT | auto ≡ whisper | Wire resolve or rename setting |
| STT-03 | STT | TipTap forced space; double clean | Align insert spacing with spliceTranscript |
| GAP-01 | Export/persist | Series/Draft/Map not in project zip; frontend-only persist | Product decision + optional archive fields |
| BRW-01 | Gaps | Browser / localStorage durability | Document; long-term migrate series to SQLite |

### Low

| ID | Area | Issue |
|----|------|-------|
| SEC-01 | Secrets | Full key over IPC (inherent) |
| STT-04 | MicButton | Hold mode pointer capture |
| STT-05 | STT | Failed PCM retention / last.wav privacy |
| STT-06 | Web | ScriptProcessor deprecation |
| DOC-01 | Docs | voice_to_text command list slightly behind full session command set |

### Questions

| ID | Question |
|----|----------|
| Q-01 | Full project portability: include series membership + draft + world map in `.zip`? |
| Q-02 | Should auto STT choose Vosk under low RAM (`hardware_probe`)? |
| Q-03 | Soft-delete project: keep series membership for restore affinity or detach immediately? |
| Q-04 | Folder restore: restore entire soft-deleted subtree? |

---

## 10. Positive implementations (do not regress)

1. **Secrets outside SQLite** with 0600 `secrets.json` and dual-path frontend API.  
2. **STT disk-backed sessions** with chunked Whisper and 4h cap; cancel cleanup; level events.  
3. **Insert anchor freeze** for TipTap/textarea/chat + provisional overlay.  
4. **excludeFromAi** enforced across Analyze, Chat, Write, story tools, continuity — not just a UI flag.  
5. **Recycling Bin empty** ordered bulk purge with second pass and ignorable not-found.  
6. **Series import** non-destructive create / confirm-replace; no manuscript overwrite.  
7. **Import trust:** no auto Analyze; clear `.doc` error; Homepage CTA.  
8. **History image strip** on export; dual assert on encode + decode.  
9. **Browser memory API soft-delete parity** for projects/docs.  
10. **Path sandboxing** for STT session ids and export filenames.

---

## 11. Test / verification checklist (manual)

### STT
- [ ] Desktop: dictate into editor mid-paragraph; selection replaced; caret after insert  
- [ ] Dictate into VoiceTextarea and chat; autostop silence; hold mode  
- [ ] Pause/resume; cancel mid-transcribe; error → Settings Voice  
- [ ] Offline after Whisper cached; Vosk after download; first-run without network  
- [ ] Browser 10-min path; Vosk error message  

### Export / import
- [ ] Export project with keys configured → archive has no secrets.json / key fields  
- [ ] Chapter containing “Authorization” / “API key” — does export still work? (**EXP-01**)  
- [ ] Soft-delete image → export → reimport — image should **not** return (**EXP-02**)  
- [ ] Manuscript import → bin should not list empty Untitled (**IMP-01**)  
- [ ] Round-trip excludeFromAi, Bible, canvas, plugins  

### Recycle / series
- [ ] Soft-delete series book → restore → still in series?  
- [ ] Purge project → series membership cleaned? (**REC-01**)  
- [ ] Soft-delete folder with children → restore parent only → children state  
- [ ] Empty bin with mixed kinds  

### Secrets
- [ ] Set key → `~/.local/share/DreamCatcher/secrets.json` mode 600  
- [ ] Clear all keys → providers empty; AI badge honest  
- [ ] Browser: key does not survive reload  

---

## 12. Severity summary counts

| Severity | Count |
|----------|-------|
| critical | 0 |
| high | 3 (EXP-01, EXP-02, STT-01) |
| medium | 7 |
| low | 5+ |
| question | 4 |

---

## 13. Sources read (this audit)

**STT:** `src/domain/stt/*`, `src/stores/sttStore.ts`, `src/components/voice/*`, `src/lib/editorRegistry.ts`, `src-tauri/src/stt/*`, `src-tauri/src/commands/stt.rs`  

**Export/import:** `src/domain/export/*`, `src/domain/import/*`, `src/domain/series/exportImport.ts`, `seriesIo.ts`, `src-tauri/src/commands/export.rs`  

**Projects/series/recycle:** `projectStore`, `seriesStore`, `recycleStore`, `domain/projects/*`, `domain/delete/*`, `domain/series/*`, `crates/dreamcatcher-db/src/lib.rs`, recycle/homepage UI  

**Backend/secrets:** `lib.rs`, `secrets.rs`, `paths.rs`, `commands/{secrets,db,images,stt,export}.rs`, `src/ai/secrets.ts`, capabilities  

**Docs:** `HOW-IT-SHOULD-WORK.md`, `HOW-IT-WORKS.md` §19–21, `docs/how-it-works/04-shell-chat-stt-backend.md`, `docs/architecture/voice_to_text.md`, deep-review README rubric  

---

*End of Wave 1 audit — feature group 10. No code was modified outside this document.*
