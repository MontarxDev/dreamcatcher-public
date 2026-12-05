# Background whole-project Bible sync — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:test-driven-development for every task (failing test first, watch it fail, minimal code, green). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Keep the whole project's Story Bible current in the background: every chapter part gets a free local name check, and only parts the local check finds unclear get one small AI check (background model), within a daily limit — Approach B of `DreamCatcher-QA/proposals/2026-09-25-background-analyze-and-insert-before.md`.

**Architecture:** Pure units (`chunkChapter`, `chunkHash`, `chunkGate`, `planScan`, `budget`) + a persistence adapter (`scanState`: SQLite V5 via Tauri commands, memory impl for browser/vitest) + one singleton scheduler (`engine.ts`) that only ever calls `runChapterBibleSync` (extended with `plainChunk` / `chunkLabel` / `allowAi` / `origin` / `maxAutoCreates`). Status goes to a memory zustand store (`bibleScanStore`) rendered by a chip next to the editor status badge and a "Background sync" panel in the Story Bible modal.

**Tech stack:** TypeScript, React, zustand, vitest; Rust (rusqlite) in `crates/dreamcatcher-db`, Tauri 2 commands in `src-tauri`.

## Global constraints (user-approved §10 defaults + hard rules)
- Q1 mode default **"gated"** (local + AI when unclear); options off / local / gated.
- Q2 backfill default **"newNames"**: a part never AI-checked gets an AI check only if the local scan finds unlisted names (options none / newNames / all).
- Q3 **30 background AI checks per project per local day** (engine only; the existing quiet/idle updates have NO daily limit).
- Q4 Ollama pace default **"slow"**: ≥ 3 min between background AI calls and only after 2 min without typing; cloud gap 20 s.
- Q5 SQLite **V5** tables `bible_scan_chunks`, `bible_scan_ledger` (+ per-project prefs in `settings`), memory impl in the browser.
- Q6 re-check **by content hash only** + manual **Re-check all** (confirm with an estimate).
- Q7 AI tier **pauses at 50 pending review items** (this project).
- Q8 per-run caps (existing `HEURISTIC_MAX_CREATES` 6 / reviews 8) + **20 background auto-creates per project per day**; overflow → review.
- Q9 status chip next to the editor `StatusBadge` + "Background sync" panel in the Story Bible modal.
- Only `runChapterBibleSync` (never `runAnalyzeStory`). Each prompt = system + compact seed + ONE chunk ≤ 3,500 words (`CHAPTER_SYNC_MAX_WORDS`); never the full manuscript.
- Hidden-from-AI chapters are skipped in both tiers (counted "Hidden from AI, not scanned").
- Offline → local tier only. Existing cards are never auto-changed (updates → review); only safe new creates (Supporting characters, locations, factions), capped. Group names → Factions (existing `rerouteGroupCreate`).
- One background AI call in flight app-wide; the engine waits for any foreground AI call and for the idle path's own background call.
- Pending quiet (idle) updates persisted by #57 own their chapter: the engine skips a chapter with a pending quiet update (in memory or in `dreamcatcher.bibleSync.idlePending.v1`) instead of duplicating that state.
- Honest status wording: say what ran (AI + model / local only) and why not; token numbers are labelled "estimated from text length".
- Times shown in the user's local zone; the ledger day is the local calendar date.

---

## PR B1 — V5 migration + scan state layer (`feat/bg-sync-state`)

### Task 1 — SQLite V5 + Rust API
Files: `crates/dreamcatcher-db/src/lib.rs`.
- [ ] Tests (cargo): V5 applies once and is idempotent on reopen; `upsert_scan_chunks` inserts/updates by `(document_id, chunk_hash)`; `load_scan_chunks(project)`; `prune_scan_chunks(document, keep)` deletes other hashes of that doc only; `clear_scan_ai(project)` resets AI state for "Re-check all"; `ledger_add` accumulates per `(project, day)` and `ledger_get` returns zeros for a missing day; purge document/project cascades rows; `scan_prefs_get/set` round-trip under settings key `bibleScan.prefs.<projectId>`.
- [ ] Implement `BibleScanChunk` / `BibleScanLedger` structs (camelCase serde) + methods.

### Task 2 — Tauri commands
Files: `src-tauri/src/commands/bible_scan.rs`, `commands/mod.rs`, `src-tauri/src/lib.rs`.
- [ ] `bible_scan_load`, `bible_scan_upsert`, `bible_scan_prune`, `bible_scan_clear_ai`, `bible_scan_ledger_get`, `bible_scan_ledger_add`, `bible_scan_prefs_get`, `bible_scan_prefs_set`; registered; `cargo check` for src-tauri.

### Task 3 — FE adapter + pure chunking/budget
Files: `src/domain/bibleScan/{types,scanState,chunkHash,chunkChapter,budget}.ts` (+ tests).
- [ ] `chunkHash`: `v1:<djb2>:<fnv1a>`, whitespace-insensitive, version prefix.
- [ ] `chunkChapter(bodyHtml)`: ≤ 3,500 words → one chunk equal to `chapterSyncPlain`; longer → paragraph content-defined cuts (cut after p when acc ≥ 1,200 and hash(p) mod 4 = 0, or before exceeding 3,500), giant paragraphs split on sentence then word boundaries; every chunk ≤ 3,500 words; a one-paragraph edit changes ≤ 2 hashes in ≥ 95% of trials; `ordinal`, `words`, `hash`.
- [ ] `scanState`: interface + memory impl (same semantics as Rust) + Tauri impl; `scanStateApi()` picks by runtime.
- [ ] `budget`: `localDay(date)`, `estTokens(chars)=ceil(chars/4)`, `aiBudgetLeft`, `autoCreatesLeft`, `addUsage`.

### Task 4 — Settings
Files: `src/stores/settingsStore.ts` (+ test).
- [ ] `backgroundBibleScan` ("gated"), `backgroundBibleBackfill` ("newNames"), `backgroundBibleDailyCalls` (30, 1–500), `backgroundBibleOllamaPace` ("slow"), `backgroundBibleQueuePause` (50, 10–100), `backgroundBibleDailyAutoCreates` (20, 0–200); persisted; merge validates bad values → defaults.

## PR B2 — Engine (`feat/bg-sync-engine`)

### Task 5 — Router + chapter sync extension
Files: `src/ai/router.ts`, `src/ai/types.ts`, `src/domain/bibleSync/chapterSync.ts`, `applyPolicy.ts`, `idleChapterSync.ts`.
- [ ] Router: foreground / background in-flight counters (+ subscribe); text results carry `model` and `retried` (background→main retry).
- [ ] `runChapterBibleSync`: `plainChunk` (used as-is, still capped to 3,500 words), `chunkLabel` (appended to the title line), `allowAi` (false = local only), `origin` ("manual"|"idle"|"background"), `maxAutoCreates` (overflow → review "over today's background auto-create limit"); returns `promptChars`, `replyChars`, `model`, `retried`. Existing callers unchanged (tests).
- [ ] Cards created by a background run carry `syncOrigin {via:"background", documentId, at, batchId, fp}` (kept by `parseBibleData`).
- [ ] Single-flight: chunk runs never record the idle hash / AI interval; after an idle/manual run the AI answered, `markTailCoverage` marks chunks fully inside the sent tail as AI-checked.

### Task 6 — Gate + planner
Files: `src/domain/bibleScan/{chunkGate,planScan,coverage}.ts`.
- [ ] Gate: unlisted names (Bible + Series Codex, minus dismissed, weak-evidence cut), ≥ 150 changed words vs the part's last AI sketch, backfill policy, `forceAi` (Re-check all).
- [ ] Planner: hidden / deleted / folder / empty docs excluded and counted; active chapter while edited, a chapter with a pending quiet update, or one in flight → "waiting"; reconcile rows (new hash rows inherit the AI sketch of the same ordinal; stale rows pruned); order = edited this session > new rows > AI retries, then manuscript order; per-chapter status summary.

### Task 7 — Scheduler + status store
Files: `src/domain/bibleScan/engine.ts`, `src/stores/bibleScanStore.ts`, `src/App.tsx` (install).
- [ ] Triggers: project open + Bible hydrated (60 s warm-up), leaving an edited chapter, body persisted for a non-active chapter, AI becoming available, hide/unhide, Scan now, Re-check all.
- [ ] AI tier pause reasons (local tier continues): mode local, offline, missing key, circuit breaker (3 consecutive failures), daily limit, ≥ 50 pending review items, paused by you; waits: one background call app-wide, foreground call in flight, gap (20 s cloud / 180 s Ollama slow + 2 min no typing), backoff per part 10 m → 30 m → 2 h → 24 h.
- [ ] Ledger per call (`ceil(chars/4)` estimates; a background→main retry counts twice) and per auto-create; status store (state, reason, current part, counts, today, per-chapter rows, recent events).
- [ ] Integration tests with mocked `callAI`: one call in flight, gap respected, sentinel words from exactly one chapter per prompt (never hidden), prompt size bound, existing cards byte-identical, offline → local statuses then resume when AI returns, daily cap, pause at 50, auto-create cap → review, factions routing, Re-check all, project switch / Bible off / hide mid-flight → no writes.

## PR B3 — UI (`feat/bg-sync-ui`)

### Task 8 — Chip + panel + settings + Analyze hint
Files: `src/components/bibleScan/{BackgroundSyncChip,BackgroundSyncPanel}.tsx`, `EditorWorkspace.tsx`, `BibleModal.tsx`, `SettingsModal.tsx`, `AnalyzePanel.tsx`.
- [ ] Chip wording: "Bible ✓ 28/30 chapters" (tooltip hidden count), "Bible · checking Ch 7 (part 2/3) · AI|local", "Bible · names checked locally · AI offline", "Bible · paused: 50 items to review", "Bible · AI paused: daily limit (30/30), resumes tomorrow", "Bible · paused by you"; hidden when Bible off / mode off; click opens the Story Bible at the panel.
- [ ] Panel: status line, Pause/Resume (persisted per project), Scan now, Re-check all (confirm with estimate), "Today: N AI checks · ~X tokens in / ~Y out (estimated from text length; your provider's bill may differ) · limit 30", per-chapter list, "Added by background sync (N) · Undo batch" (removes only unedited cards of that batch).
- [ ] Settings → AI (quiet block): mode, daily limit, first-time check, Ollama pacing, pause threshold, daily auto-creates; copy says one AI check = one chapter part (≤ 3,500 words), never the whole book.
- [ ] Analyze panel hint line.

### Task 9 — QA
- [ ] `/workspace/DreamCatcher-QA/bg-sync-smoke.mjs` (mock AI): offline local tier, AI when unclear, daily cap, pause at 50, hidden chapter skip, factions routing, chip + panel wording, Re-check all; screenshots `/workspace/screenshots/bg-sync/`.
- [ ] dialog-clip-audit scenario for the panel + Re-check confirm; 0 failing.

## Verification (every PR)
- [ ] `npx vitest run`, `npx tsc --noEmit`, `npm run build`, `cargo test` + `cargo fmt --check` (crate + src-tauri), smoke, clip audit 0, self-review comment, squash merge with `--match-head-commit`.
