# AGENTS.md

## Working rules (keep diffs small)

- Think before coding — if unsure, state assumptions or ask; if two paths exist, name them.
- Simplicity first — the minimum code that solves the problem, nothing speculative.
- Surgical changes — touch only what the task needs; don't refactor or reformat working code.
- Goal-driven — define what success looks like (tests/acceptance) before starting and verify it before saying done.

## Cursor Cloud specific instructions

### Product
DreamCatcher is a Tauri 2 + React offline-first writing app. Stack and trust locks are in `HOW-IT-WORKS.md` and `docs/superpowers/specs/`.

### Enforced by CI (`.github/workflows/ci.yml`, free ubuntu runners, no secrets)
Fix the code, don't work around these:
- `npm run lint` (ESLint: react-hooks rules, **no reading cloud API keys from the environment**), `npx tsc --noEmit`, `npx vitest run`
- `cargo test` (crates/dreamcatcher-db + src-tauri) and clippy correctness/suspicious
- `scripts/guard-no-hard-delete.sh`: deletes are soft (`deleted_at`) with restore. Permanent removal exists only as **Empty bin** (with confirm) in the Recycling Bin; there is no per-item "Delete forever", and the DB/IPC/memory layers refuse to purge anything that isn't already binned.
- AppImage job: `tauri build --bundles appimage` + `scripts/check-appimage-bundle.sh` (GStreamer for dictation, WebKit). The AppImage is uploaded as a CI artifact.
- Honest status: AI connectivity is the typed `ConnectivityState` in `src/ai/connectionStatus.ts`. Components derive labels from it and never hard-code Online/Offline/Synced (`connectionStatus.honest.test.ts`). A key on file is "key ready", never "online".

### User rules (judgment; not machine-checkable)
- **Every bug fix ships with a regression test.**
- Linux only. Don't add macOS/Windows code paths or packaging.
- Free tools only, with no freemium services.
- Never use `DREAMCATCHER_GROK_API_KEY`, `TF_LLM_API_KEY` or xAI keys in dev, tests, QA harnesses or CI. Real-AI checks run locally with Ollama.
- Keep DreamCatcher and Tableforge completely separate: no shared code, context, keys or notes.
- Never delete user data. New delete paths go to the Recycling Bin with restore.

### Commands
- Lint: `npm run lint` · Guards: `bash scripts/guard-no-hard-delete.sh`
- Frontend tests: `npx vitest run`
- Typecheck: `npx tsc --noEmit`
- Rust tests: `cd src-tauri && cargo test`
- Dev app: `npm run tauri:dev` (needs display; Linux WebKit)
- After app/UI changes: `npm run tauri:build`, then copy fresh `.AppImage` / `.deb` into `AppImage/` (see `.cursor/rules/always-rebuild-packages.mdc`)

### Story Tools (not plugins)
- Catalog is **code-only** in `src/domain/storyTools/builtin.ts`. End users cannot create or import prompt templates.
- Run via `runStoryTool(id)` — unknown ids are rejected.
- Toolbar tool id remains `"plugins"` for layout persistence; UI label is **Story Tools**.
- Project zip may carry favorites/pinned **ids only**; never custom prompt defs.
- History tool id remains `"plugin"` (Insert-only / not on Replace allowlist).

### Ollama install (app-managed, no password)
- Installs into `~/.local/share/DreamCatcher/local-ai/ollama` — no pkexec, no system files, no systemd unit. Unpacked in-process with the `zstd` + `tar` crates (`src-tauri/src/ollama/extract.rs`); no external `tar`/`zstd` flags. (The old pkexec helper failed every install: GNU tar has no `--no-absolute-filenames`.)
- Download is resumable (`ollama/download.rs`): partial file + `.partial.json` (release tag, size) kept across tries and launches; retry sends `Range`. Release tag is pinned from GitHub's "latest" redirect so the tarball and `sha256sum.txt` come from one release. SHA256 is verified before unpack; only a mismatch deletes the file (`checksum_failed`).
- Runtime (`ollama/managed.rs`): `ollama serve` on a free 127.0.0.1 port, own process group, `PR_SET_PDEATHSIG`, PID file reaped at next launch, stopped on `RunEvent::Exit`. Only processes DreamCatcher started (PID + start time, its own binary path, its process group) are signalled — never a system Ollama or LM Studio. `OLLAMA_MODELS` = chosen folder → `$OLLAMA_MODELS` → `~/.ollama/models`.
- FE: `localAiStore` sets the non-persisted `managedOllamaUrl`; `effectiveOllamaBaseUrl()` is what the AI router and health checks use. Setting `localAiOnlyWhileOpen` (default on) = start with the app.

### Security residuals (status)
- Secrets at rest live in the OS keyring (`keyring` crate, service `com.dreamcatcher.desktop`, account = provider id), with a one-time migration from legacy plaintext `secrets.json` → `secrets.json.migrated`. If the Secret Service is unavailable (headless/CI, no D-Bus session, locked collection, etc.), it transparently falls back to the plaintext file (mode 0600) and logs a clear one-time note (`eprintln!`, not repeated on every call) — `"[secrets] Secret Service unavailable (...); using secrets.json mode 0600"`. See `src-tauri/src/secrets.rs`. This is diagnostic only: it never blocks headless/CI tests, since the file fallback is fully functional on its own.
- **CSP (`src-tauri/tauri.conf.json`)**: `connect-src` no longer allows bare `https:`. It's now `'self' ipc: http://ipc.localhost https://ipc.localhost http://127.0.0.1:* http://localhost:* https://huggingface.co https://*.huggingface.co https://cdn-lfs.huggingface.co https://cdn-lfs-us-1.huggingface.co https://hf.co https://*.hf.co`.
  - The Hugging Face/`hf.co` entries are the allowlist `@xenova/transformers` (Whisper STT, `src/domain/stt/*`) needs to download model weights from — `huggingface.co` for the model repo JSON/tokenizer files and `cdn-lfs*.huggingface.co` for the actual (large) LFS-backed weight blobs; the wildcard subdomains and `hf.co` short-link domain cover redirects/mirrors the library follows in practice.
  - The `http://127.0.0.1:*` / `http://localhost:*` loopback entries are kept **for this PR** as a safety margin even though Ollama chat/health/pull are now Rust-proxied when `isTauri()` (see the "Ollama also goes through the Rust proxy now" bullet below) — the `fetch()` calls to loopback in `src/ai/ollama.ts` / `src/domain/ollama/pullModel.ts` only run on the non-Tauri browser/Vite dev path today, which this CSP doesn't govern. The remaining reason to keep loopback: the generic "custom" OpenAI-compatible provider (`src/ai/openaiCompat.ts`) only routes through the Rust proxy `if (isTauri() && config.provider)` — if a caller ever builds a `custom` config without `provider` set, it still falls through to a direct FE `fetch()`, which `isAllowedCloudBaseUrl` permits at `http://127.0.0.1:*`/`localhost` (e.g. a user pointing "custom" at a local LM Studio/vLLM server). Before dropping loopback from `connect-src`, confirm every caller of `openaiCompatChat`/`listOpenAiCompatModels`/`openaiCompatTestConnection` always sets `provider` in Tauri, not just Ollama's call sites.
  - `img-src` intentionally still has no remote `https:` (data/blob/asset only) — image generation results come back as `data:` URLs from the Rust proxy, never remote URLs.
  - JSON doesn't support comments, so this rationale lives here instead of inline in `tauri.conf.json`.
  - CSP applies to the built `frontendDist` in production; `tauri:dev` (`devUrl: http://localhost:1420`) is already inside the loopback allowance, so tightening `connect-src` should not break `npm run tauri:dev`.
- IPC command `secrets_get_key` is removed; `secrets::get_key` remains as a Rust-internal fn for the AI proxy only.
- **Keyring + Rust AI proxy rewiring is done.** All cloud FE adapters (`src/ai/{grok,anthropic,gemini,openaiCompat,imagine,openaiImages}.ts`) and `src/ai/router.ts` / `SettingsModal.tsx` route through the thin `src/ai/proxyClient.ts` client (`invoke("ai_chat"/"ai_list_models"/"ai_test_connection"/"ai_image_generate", { args: {...} })`, `listen("ai://chat-token", ...)` filtered by `requestId`, cumulative text) whenever `isTauri()` is true — no API key ever reaches the WebView / FE fetch call in the desktop build. Presence checks use `hasSecretKey`, never `getSecretKey`, on that path.
  - **Exception:** the browser/Vite dev path (`!isTauri()`, e.g. `npm run dev`, `vitest`) keeps the legacy in-memory key store + direct `fetch` adapters (`src/ai/secrets.ts`'s `memoryKeys` map) so those workflows still function without Tauri IPC. `getSecretKey`/`getGrokApiKey`/`getAnthropicApiKey`/`getGeminiApiKey` are only safe to call from that non-Tauri branch — they still throw in the desktop build by design.
  - `OpenAiCompatConfig` (grok/openai/custom) gained an optional `provider` field; when set and `isTauri()`, `openaiCompatChat`/`listOpenAiCompatModels`/`openaiCompatTestConnection` route to the proxy instead of `fetch`.
- **Ollama also goes through the Rust proxy now** (`src-tauri/src/ai/ollama.rs`, wired into `chat.rs`/`commands/ai.rs` as `Provider::Ollama`). `src/ai/ollama.ts` (`ollamaChat`/`checkOllamaHealth`) and `src/domain/ollama/pullModel.ts` (`pullOllamaModel`) route through `proxyChat`/`proxyListModels`/`invoke("ai_ollama_pull"/"ai_ollama_pull_cancel")` when `isTauri()`; the browser/Vite `fetch` path is unchanged. `Provider::Ollama` never calls `require_key` (no secret configured) — loopback is still enforced via `url_allowlist::is_allowed_ollama_base_url` on both layers, and `base_url` defaults to `http://127.0.0.1:11434` when omitted (unlike `Provider::Custom`, which requires an explicit one). Pull progress streams as NDJSON (`/api/pull`), not SSE — emitted as `ai://ollama-pull-progress` `{ requestId, status, completed?, total?, percent? }`; cancel is best-effort (drops the connection, no server-side cancel endpoint).

### Do not regress
1. Manuscript: Intent → Propose → History/Confirm → Apply (never silent write)
2. World Map AI auto-apply + session Undo is intentional
3. Analyze = review-then-apply; Continuity Coach = no Replace; Replace allowlist strict
4. Secrets never in SQLite, exports, or localStorage dumps

### Trust / Replace (window-range)
- Truncated selections store the **window** `sourceFrom`/`sourceTo` with `sourceTruncated`; History Replace/Preview target that window (Partial badge), not the full live selection.
- Replace is fail-closed when no stored range / integrity check fails (no silent live-selection fallback). Replace/Preview never relocate; only Insert before / after (additive) may re-anchor on the exact original text nearest its old position (`src/lib/historyAnchor.ts`). Card ranges follow edits of the open chapter by exact `tr.mapping` (`src/domain/history/rangeTracker.ts` + `src/lib/trackedRange.ts`, one listener, session-only) — never by searching. The inline Preview is a decoration (`src/lib/rewritePreview.ts`), never document content: it must never reach the store body, DB, crash journal or exports; leaving the chapter closes it and the card says so. Anchor failures show a message + Copy / Insert at cursor — never a silent caret insert.
- History anchors are PM ranges trimmed to content; Insert after never lands mid-word and uses exactly one space per side.
- Hybrid cloud-mapped tools with a missing API key throw `MissingCloudKeyError` (no silent Ollama swap). Runtime cloud failures still fall back to Ollama in Hybrid.
