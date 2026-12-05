# Pending Quiet Update Survives Restart — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pending quiet (idle) Story Bible update — waiting on the 45 s debounce, deferred by the 10-min AI gap, carried after a chapter switch (#48), or in flight — is not lost when the app closes (Ctrl+Q, window close, app exit, reload). When the same project is open again it resumes for the right chapter, or is re-planned / dropped honestly.

**Architecture:** Same pattern as the idle-sync memory (`idleSyncPersist.ts`) and the review queue (`bibleSyncQueuePersist.ts`): a small localStorage record, written through as the pending set changes, and a resume step when a project's Bible finishes loading.
- `src/domain/bibleSync/idlePendingPersist.ts` (new, pure storage): `{ v: 1, entries: { [docId]: { projectId, dueAt, hash?, savedAt } } }`, capped at 30 newest entries. No manuscript text is stored (only a content hash).
- `idleChapterSync.ts`:
  - The live scheduler (arm / re-arm on defer) and the carry-over queue (`carryIdleSync`) write the entry. Live-scheduler writes are throttled: at most one write when `dueAt` moves by ≥ 2 s.
  - The entry is forgotten when the update ends: synced, skipped (toggle off, Bible off, hash/gate skip, AI unavailable), or error. It is also forgotten when an in-session rule cancels it: chapter deleted or hidden from AI.
  - It is **kept** when its project closes or switches in-session (in memory the carried timer is still cancelled), so it resumes the next time that project opens.
- `resumePendingQuietUpdates()` runs once per project open, when `activeProjectId === P`, no project navigation is in flight (new `isProjectNavigating()` in projectStore), and the Bible for P is hydrated. For each stored entry of P, with the outcome recorded in `lastQuietResumeReport()`:
  - Bible off → drop ("bible-off", same as today's skip).
  - Chapter missing / deleted → drop ("deleted"). Hidden from AI → drop ("hidden"). Empty text → drop ("empty").
  - Stored hash equals the current saved-text hash → resume through `carryIdleSync` with `max(dueAt − now, RESUME_MIN_DELAY_MS)`.
  - Hash differs or is unknown (crash before the quit stamp) → re-plan: a fresh `IDLE_BIBLE_SYNC_MS` quiet update of the current text. The cost gate and hash skip decide at fire time.
  - The fire-time rules are unchanged: quiet toggle, Bible off, min AI interval (persisted `lastAiAt`), hidden / deleted, single flight. There is **no daily limit** (user decision).
- Quit stamp: `flushOnClose` runs registered close hooks synchronously before flushing (Tauri close-requested, app-exit event, web `beforeunload`). The idle hook stamps each pending entry of the open project with the hash of that chapter's current text.
- `installQuietUpdatePersistence()` (called from App like `installReviewQueuePersistence`) wires the resume subscription, the close hook, and project-delete cleanup.

**Tech Stack:** TypeScript, zustand, vitest (happy-dom, fake timers), Playwright smoke on the Vite dev server (5190–5199).

## Global Constraints
- Story Bible off → skip. Project mid-switch → skip until it settles. Hidden-from-AI chapters → skip / drop. Changed text → re-plan; deleted → drop.
- No daily limit. No new settings. No Rust changes (localStorage only, like the existing idle memory).
- Don't touch History-card apply code or the real DB under `~/.local/share/DreamCatcher`.

## File Structure
- Create `src/domain/bibleSync/idlePendingPersist.ts` + `idlePendingPersist.test.ts`.
- Modify `src/domain/bibleSync/idleChapterSync.ts` (write-through, forget, resume, close stamp, test restart helper).
- Create `src/domain/bibleSync/idleQuietResume.test.ts` (unit + restart tests).
- Modify `src/stores/projectStore.ts` (`isProjectNavigating`).
- Modify `src/lib/flushOnClose.ts` (+ test) — `registerCloseHook`.
- Create `src/domain/bibleSync/quietUpdatePersistence.ts` (install) and call it from `src/App.tsx`.
- QA: `/workspace/DreamCatcher-QA/quiet-persist-smoke.mjs`, screenshots in `/workspace/screenshots/quiet-persist/`.

---

### Task 1: Storage module
- [ ] Failing tests: save/load round-trip; forget one; forget project; cap 30 newest; malformed JSON → empty; per-doc dedupe.
- [ ] Implement `idlePendingPersist.ts` (`savePendingQuiet`, `loadPendingQuiet`, `pendingQuietFor(projectId)`, `forgetPendingQuiet`, `forgetPendingQuietProject`, `clearPendingQuietStorage`).
- [ ] Run tests → green. Commit.

### Task 2: Write-through + forget in idleChapterSync
- [ ] Failing tests: noteEdit stores `{projectId, dueAt}`; deferred re-arm moves `dueAt`; completed run forgets; carried entry stored with hash; carried completion forgets; chapter deleted / hidden forgets; project switch keeps the stored entry (memory timer cancelled).
- [ ] Implement: `persistPending(docId, dueAt, hash?)` throttled per doc; `settlePending(docId)` (forget unless still pending in memory: live timer, live run, or carried entry); live scheduler registry for that check; watcher distinguishes project change (keep) from deleted / hidden (forget).
- [ ] Run tests (plus the existing idleCarryOver / idleChapterSync / idleSyncFollowups) → green. Commit.

### Task 3: Resume on project open + restart test
- [ ] Failing tests (restart = `__simulateRestartForTests()`: drops memory, timers, schedulers; keeps localStorage):
  - Pending debounce at quit → reopen → runs for d1 on d1's saved text (manual: false, background: true) after the resume delay; storage cleared after.
  - Deferred by the AI gap at quit → after reopen it runs only once the gap has elapsed.
  - Bible off → dropped, no call. Hidden → dropped. Deleted → dropped. Empty → dropped.
  - Text changed → re-planned (fresh delay, new text sent). Unknown hash → re-planned.
  - Other project open / project mid-switch → nothing runs; the entry is kept; it resumes once project p1 is open and settled.
  - Resume runs once per open; a second hydrate doesn't double-schedule.
- [ ] Implement `resumePendingQuietUpdates()` + `lastQuietResumeReport()` + `isProjectNavigating()` + `quietUpdatePersistence.ts` install (subscribe projectStore + bibleStore; onProjectDeleted → forget).
- [ ] Green. Commit.

### Task 4: Quit stamp
- [ ] Failing tests: `registerCloseHook` hooks run on Tauri close-requested, the app-exit event, and web beforeunload (even with nothing unsaved); a throwing hook doesn't block the close. The idle close hook stamps the hashes of the active project's pending entries.
- [ ] Implement. Green. Commit.

### Task 5: Verify + QA
- [ ] `npx vitest run`, `npx tsc --noEmit`, `npm run build`.
- [ ] `quiet-persist-smoke.mjs`: seed a project on the Vite dev server with mock AI, edit → pending; reload the page (restart) → reopen the project → the quiet update runs for the right chapter. Also Bible off / hidden / changed-text cases. `dialog-clip-audit.mjs` stays 0 failures. Screenshots.
- [ ] Self code review (requesting-code-review template), fix findings, PR, merge.
