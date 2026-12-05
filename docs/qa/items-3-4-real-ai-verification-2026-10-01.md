# Items 3 & 4 + real-AI verification (2026-10-01)

## PRs

| Item | PR | Head sha | Squash sha on main |
|---|---|---|---|
| 3 — persist un-kept History cards | #108 | `2b72b3c2d6886636cca2930c9e53513f6a3b4168` | `b354302c56dd1e7a384933d0858cc8a1d3cb332a` |
| 4 — chat `replace_editor` in place | #109 | `6ccad9269c73d15c392d6a79dedebab35ec186db` | `5f5fb9ce583e0bf7c62b6f3a549ab57376e5325a` |
| Real-AI finding: truncated Analyze Pass A JSON | #110 | `634e8e7cbad0b1b7718e4d6bc1c33e388fc002a1` | `1fe22cdb9a9364b28fb8de86605540c98f7cbdb7` |

## Item 3 — History persistence
- localStorage only (same key `dreamcatcher.history.keepers`, same `{state:{cards}}` shape). No SQLite/Rust schema change, so no Rust test.
- Whitelisted fields only: Preview decoration, abort controllers and unknown fields are never saved. Pending/error/cancelled/image/empty/thumbs-down/over-50k-char cards are not saved.
- Bounds: 30-day retention, 200 non-keeper cards, 1,000,000 serialized chars; oldest non-keepers evicted first. Keepers (max 100) never expire; legacy keepers-only payloads migrate.
- Debounced 400 ms write, flushed on close/pagehide/visibility-hidden. Quota/corrupt storage never throws; falls back to keepers only.
- Settings "Clear history" now also clears saved un-kept cards; keepers stay.
- Replace/Preview re-verify the stored range against live text, so a stale restored range refuses honestly.
- Tests: `historyPersist.test.ts` (14), `historyStore.persist.test.ts` (8, restart = fresh module graph).
- Harness fix: `insert-before-smoke.mjs` V2 waits for one more rewrite card (History now survives its mid-run reload).

## Item 4 — chat replace in place
- New action `replace_editor` `{find,text}` or `{target:"selection",text}` (selection captured at send time). Target is found by content: exactly once, whole words, one paragraph, right chapter. Refusals: no-editor, no-selection, wrong-document, missing, ambiguous, split-word, multi-block.
- Dialog shows "Replaces this text" / "Becomes" (`chat-edit-before` / `chat-edit-after`); unresolvable targets show an alert and a disabled checkbox. Explicit Apply selected / Cancel; never auto-applied. Apply re-verifies against the text previewed ("changed since preview" refuses) and is one transaction, so one Undo.
- Tests: `chatReplaceInPlace.test.tsx` (23); smoke `qa/harness/chat-replace-smoke.mjs`.

## Gates (all green on each merged head)
vitest 2900 → 2923 → 2927, tsc 0, build 0, dialog-clip-audit 975/0, theme-audit pageErrors 0, ctxmenu edge 1240/0, clipboard 25/25, insert-before 23/23, factions 9/0 + everywhere 4/0, bg-sync 21/0, quiet-persist 8/0.
Note: some intermediate clip/ctxmenu failures were load-induced (smokes run concurrently / stale vite); they passed when re-run alone.

## Real-AI verification (xAI `grok-4.20-0309-non-reasoning`)
- Harness `qa/harness/real-ai-verify.mjs`: the page holds only a dummy key; Node adds the real key to `api.x.ai` calls, forces the cheap model, counts calls/tokens, has a call cap, redacts the key. Sample: Greywater Point ch1 + ch5.
- ~24-26 calls total over 4-5 runs (final run: 5 calls, 4,986 prompt / 2,966 completion tokens); roughly 25-28k prompt + 15k completion tokens overall — cents on this model. Under the 40-call target.
- **Finding:** Analyze Pass A was capped at 900 tokens; the real reply was cut mid-JSON, strict parse and repair retry both failed, so no characters/Bible rows. Fixed in #110 (`salvageTruncatedJson`, Pass A caps 900→1600 quick, 1400→2000 deep; 4 tests, 3 red before).
- After the fix, all PASS:
  - #103 genre: no genre row proposed (blank), not "Fantasy"; synthesis genre "".
  - #103 roles: Harbormaster Pell, Tamsin, Orsk Thorne, Mirelle, Brother Anselm = "Supporting"; Elias Varga = "Protagonist". None "Other".
  - #103 Continuity Coach on ch5: Contradictions "None found", Continuity flags "None found" — no false daytime-vs-dusk flag.
  - #96: complete Analyze card shows "Review again" and no Insert.
  - #95: review queue had 2 items, zero raw F/L/C refs.

## Real-window (AppImage built from main `1fe22cd`)
AppImage sha256 `e5343a428c3d095d360086c053397e1f5503885dd89c03731cbdd2e5536128b9`; throwaway data dirs, run via `--appimage-extract-and-run` on a 1280x800 display; local mock AI at 127.0.0.1 (no real key in the app).
- Item 3: ran Rewrite → two History cards (un-kept); quit the app, relaunched with the same data dir, reopened the project: both Rewrite cards were still in History (OCR of `i34-07` before vs `i34-09` after restart).
- Item 4: Chat with "Allow edits", mock reply with a `replace_editor` fence → "Review & apply edits" dialog showed "Replaces this text: Elias walked slowly along the pier" and "Becomes: Elias strode along the pier"; Cancel left the text unchanged; Apply gave "Elias strode along the pier and counted the boats."; Ctrl+Z restored the original. Screenshots `i34-28..31`.

## Caveats / unverified
- #95 ref→name path only lightly exercised (the model proposed no update-style items).
- Blank-genre "ask" UX not exercised; the model simply left genre blank.
- Real-AI checks ran in the web/Vite harness, not inside the AppImage; the AppImage was exercised with the local mock.
- In the Item 3 real-window check, the exact count of cards before/after was read by OCR (2 cards); Clear-history in the real window was not exercised (covered by unit tests).
