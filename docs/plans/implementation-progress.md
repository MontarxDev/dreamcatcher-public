# DreamCatcher — Implementation Progress Report

**Date:** 2026-07-26 (Feature Polish Marathon append) · prior gate 2026-07-25 (Q1–Q12)  
**Scope:** Locked product decisions Q1–Q12 (deep feature review waves 1–6) **+** Feature Polish Marathon (waves AB/CD/E)  
**Trust model:** Intent → Propose → History → user Apply for **manuscript**. **World Map AI auto-apply + session Undo is intentional** (product lock; optional `history-only` available).  
**Secrets:** API keys only in `secrets.json` / secure store — never SQLite or `.zip`.

---

## 2026-08-08 trust patch (append)

Landing alongside deep-review Wave A (see `docs/plans/deep-review/MASTER-REPORT.md`):

- **Window-range Replace + Partial badge** for truncated Rewrite / Expand / Tone Restyle / Sensory / Quick Edit — Replace/Preview update the window only, never the unsent tail.
- **Fail-closed History Replace** — no live-selection fallback when the stored range is missing or stale.
- **Hybrid missing-key fails loud** — a cloud-mapped hybrid tool with no key errors with an actionable message instead of silently completing on Ollama.

Also folded in below: a documentation pass correcting several **stale** “Remaining / deferred” claims — Brainstorm Keepers cross-session persistence, Find & Replace regex mode, and the `Hybrid · cloud fallback` pill name — all of which had already shipped in earlier waves (see corrections inline below).

**Packaging note:** this pass includes an AppImage/`.deb` rebuild (see [Packaging](#packaging-appimage--deb)); the full Mint PolicyKit → Ollama → Write end-to-end desktop flow still needs a **human** pass — it cannot be exercised headlessly in a cloud agent VM.

---

## Executive summary

All six implementation waves for Q1–Q12 have shipped and been independently verified. The **Feature Polish Marathon (2026-07-26)** closed Wave-2 residuals and remaining UX/architecture polish (chapter picker, World Map apply mode, toolbar registry, etc.). Automated suite is green at **478 tests / 85 files** (marathon gate; was 350 / 72 at Q1–Q12 report). Frontend production build (`tsc && vite build`) succeeds. AppImage packaging was **skipped** for these report passes (see [Packaging](#packaging-appimage--deb)).

| Wave | Title | Q decisions | Verify status | Tests (at ship) |
|------|--------|-------------|---------------|-----------------|
| 1 | AI readiness + Draft trust + History/Canvas safety | Q1, Q2, Q3 + ranks 4–7 | Pass | 235 |
| 2 | Token efficiency + Prose honesty | Q7 + ranks 9–14 | Pass (**residuals closed in polish marathon**) | 258 |
| 3 | Mention-gate Bible + Chapter Continuity | Q5, Q6 | Pass | 291 |
| 4 | Tone Shift dual + Brainstorm Keepers | Q4, Q8 | Pass | 305 |
| 5 | Gemini BYOK | Q12 | Pass (live key not exercised) | 313 |
| 6 | Project Find & Replace + Multi-book series | Q11, Q10 | Pass | 350 |
| **Polish AB–E** | Feature polish marathon | (see below) | **Pass** | **478** |

**Q1–Q12 gate (2026-07-25):** `npm test` → **350 passed**; `npm run build` → **success**.  
**Marathon gate (2026-07-26):** `npm test` → **478 passed** / 85 files.

**~~Stale “broken” claims from deep-feature-review / Wave 2 — do not re-open:~~** Q1 hybrid fallback, clear-keys ghost-ready, Generate Scenes silent replace, Canvas Twist auto-add, Related Words range loss, Full Chapter auto-doc, Chapter Continuity missing, Series badge-only, Find & Replace missing, Gemini stub, Feedback/Shrink Replace, invent-on-empty — **all fixed in Q1–Q12**. Marathon additionally fixed Feedback/Shrink windowing, Sensory/Quick Edit maxTokens caps, and Draft outline chapter picker.

---

## Locked decisions (Q1–Q12) — status

| Q | Decision | Status |
|---|----------|--------|
| Q1 | Hybrid auto cloud fallback when Ollama down + key; steady-state pill (see below) | **Shipped** (1A); pill renamed `Hybrid · Cloud ready` in polish marathon — see status note |
| Q2 | Generate Full Chapter: History default; “Also create chapter document” OFF | **Shipped** (1B) |
| Q3 | Generate Scenes: empty fill OK; non-empty Confirm Replace/Append/Cancel | **Shipped** (1B) |
| Q4 | Tone Shift BOTH: Continue-in-tone + Restyle selection → History Replace | **Shipped** (4A) |
| Q5 | Mention-gate Supporting cast; alwaysInclude/main roles always when Bible on | **Shipped** (3A) |
| Q6 | Chapter Continuity ~20k words / ≤25 linked outline docs; chapter chiclets | **Shipped** (3B) |
| Q7 | Prose Modes = craft profiles only; honest labels; show backend that will run | **Shipped** (2B) |
| Q8 | Brainstorm Keepers/thumbs UX (selection + toolbar) | **Shipped** (4B) |
| Q9 | Visualize remains cloud image only (Grok/OpenAI); no local image pipeline | **Locked / unchanged** |
| Q10 | Full multi-book series: shared Codex, timelines, prior-book continuity (MVP) | **Shipped MVP** (6B) |
| Q11 | Project-wide Find & Replace with preview before apply | **Shipped** (6A) |
| Q12 | Real BYOK Gemini client + Settings + Test Connection + routing | **Shipped** (5) |

---

## Wave detail

### Wave 1 — Trust foundation

#### 1A — AI readiness (Q1)

- **Changed:** `resolveProvider` hybrid: local-mapped tools → `cloudProvider` when Ollama down + key; router ollama→cloud fallback; `clearKeys` → `cloudKeyStatusStore.markAbsent` so tools drop cloud readiness immediately.
- **Status pill (superseded):** shipped 2026-07-25 as `Hybrid · cloud fallback`; renamed to the canonical **`Hybrid · Cloud ready`** in the polish marathon (P0-10, `HYBRID_CLOUD_READY_PILL` in `connectionStatus.ts`) — “fallback” language is now reserved for the per-generation History card chip, not this steady-state readiness pill. **2026-08-08:** missing cloud key on a cloud-mapped hybrid tool now fails loud instead of silently completing on Ollama.
- **How to verify:**
  1. Settings → AI → Hybrid; stop Ollama; keep cloud key → status pill `Hybrid · Cloud ready`; Write succeeds on cloud.
  2. Start Ollama → local-mapped tools stay local.
  3. Clear API keys → StatusBadge/`canUseAi` drop cloud readiness (no ghost-ready tools).

#### 1B — Draft trust (Q2, Q3)

- **Changed:** Generate Scenes empty auto-fill; non-empty → History + Confirm Replace all / Append / Cancel (no silent `quickStartFromBible`). Full Chapter History default; checkbox **Also create chapter document** OFF; `createDocument` only when checked. Pure helpers + `draftStore.appendScenes`.
- **How to verify:**
  1. Draft with scenes → Generate Scenes → dialog; list unchanged until confirm; History card always.
  2. Empty scenes → auto-fill.
  3. Full Chapter checkbox OFF → History only, no new tree doc.
  4. Checkbox ON → new chapter document with body.

#### 1C — History / Canvas safety

- **Changed:** Canvas Twist History-only + Apply to board; Replace allowlist (rewrite/expand/describe/sensory/quickEdit); invent-on-empty hard block for Feedback/Shrink/QuickEdit/Plugins; Related Words threads `ToolSource` ranges; `addPending` focuses History tab; removed dead Canvas Visualize claim.
- **How to verify:**
  1. Canvas Generate Twist leaves board unchanged; History **Apply to board** adds beat.
  2. Feedback/Shrink cards show Insert/Copy only.
  3. Empty doc Feedback throws “Select text or write some prose first.”
  4. Word-menu Related Words Replace anchors word.
  5. Generation while on Chat focuses History and expands right sidebar.

---

### Wave 2 — Tokens + honesty

#### 2A — Rewrite / Spark / cloud budgets

- **Changed:** `selectionBudget.ts` windows (~1200w), soft-warn ≥6k, rewrite/expand maxTokens clamps, slim Bible on long selections; cloud router keeps `temperature`/`maxTokens`; Continuity slim bible; plugins raw format + window.
- **How to verify:** Long Rewrite windowed + toast; Related Words/Describe slim Bible; cloud Brainstorm keeps `max_tokens`; Continuity slim; plugin `{{bible}}` single header.

#### 2B — Analyze / Chat / World Map + Q7 Prose

- **Changed:** Analyze Pass A full schema on chunk 0 + repair only, abbreviated later; Chat slim + content-hash cache + Full Story Bible toggle; World Map layout no-bible / journey de-dupe; Prose Mode craft labels + **Will run: Local · … / Cloud · …**.
- **How to verify:** Multi-chunk Analyze abbreviated schema after first; Chat second turn “unchanged”; World Map layout has no Story Bible dump; Write/Draft Prose Mode shows backend line.

**~~Residuals (non-blocking) — closed in Feature Polish Marathon 2026-07-26:~~**

| ID | Issue | Resolution |
|----|--------|------------|
| ~~`residual-feedback-shrink-window`~~ | ~~Feedback/Shrink full selection without `windowSelection`~~ | **Shipped** — `prepareStoryToolSelection` + `FEEDBACK_MAX_TOKENS` 700 / `SHRINK_RAY_MAX_TOKENS` 500 |
| ~~`residual-sensory-quickedit-maxtokens`~~ | ~~Sensory/Quick Edit uncapped `words*3`~~ | **Shipped** — `rewriteClassMaxTokens` hard cap aligned with rewrite-class |

---

### Wave 3 — Memory

#### 3A — Mention-gate + excludeFromAi (Q5)

- **Changed:** Supporting cast omitted unless mentioned or `alwaysInclude`/main role; location mention-gate when list large; `DocumentNode.excludeFromAi` (SQLite V4, memory, Tauri, project zip); LeftSidebar Eye/EyeOff; enforced in Analyze/Chat/Write lookback/Continuity/plugins.
- **How to verify:** Supporting char without name in Write is omitted; name → inject. Eye-off research doc skipped by Analyze/Chat/Continuity.

#### 3B — Chapter Continuity (Q6)

- **Changed:** `assembleChapterContinuity` (~20k / 25 docs, prior linked outline order, summary fallback, excludeFromAi + excludeIds); inject Write + Full Chapter; chapter chiclets (`Ch:` / `Outline:`).
- **How to verify:** Link outline Ch1–3; open Ch3; Write Auto → History shows chapter chiclets + continuity block; Keep & continue after removing a chiclet omits that source.

---

### Wave 4 — UX honesty

#### 4A — Dual Tone Shift (Q4)

- **Changed:** Continue-in-tone via `runWrite` (honest Continue labels); Restyle selection via `runToneRestyle` → History `toneRestyle` with Replace, purple diff/Preview; frozen `pendingToneSource`; doc-switch clear.
- **How to verify:** Continue inserts at cursor; Restyle with selection → Replace anchors range; no selection restyle → toast; doc switch clears freeze.

#### 4B — Brainstorm Keepers (Q8)

- **Changed:** Keep/Dismiss thumbs + pin; Keeper badge; All|Keepers filter; stronger Use in scene / Add to Bible; dismissed Restore row; pure `brainstormKeepers.ts`.
- **How to verify:** Brainstorm → Keep → filter Keepers; Dismiss → Restore; Use in scene inserts only; Add to Bible still category-routes.

---

### Wave 5 — Gemini BYOK (Q12)

- **Changed:** Real `src/ai/gemini.ts` (generateContent/SSE, list models, Test Connection); `geminiModel` settings; router + `resolveProvider` accept gemini (no grok remap); keys only in secrets store; Visualize still Grok/OpenAI only.
- **How to verify:** Settings → AI → Provider Gemini → paste Google AI Studio key → Save → Test Connection → model → Write/Rewrite. Hybrid Ollama down + Gemini key → `Hybrid · Cloud ready`. Keys never in SQLite/settings JSON body.
- **Note:** Live network Test Connection needs a real Gemini key (not run in agent CI).

---

### Wave 6 — Project power tools

#### 6A — Find & Replace (Q11)

- **Changed:** Pure domain match/replace + apply orchestration; `FindReplaceModal` + store; Ctrl+K + Settings → Data; preview → select → apply; docs HTML text nodes + optional titles/Bible safe fields; skip trash; no secrets.
- **How to verify:** Ctrl+K “Find & Replace in project…” → Find all → deselect some → Replace selected → only checked docs/Bible fields change; soft-deleted absent.

#### 6B — Multi-book series MVP (Q10)

- **Changed:** Full series entity (id/name/memberProjectIds/codex/timeline/bookSynopses/inject flags) in `seriesStore` v2 + legacy migration; `mergeSeriesCodexIntoBible` (project wins on name); prior-book continuity (~1.2k) in Write; Homepage group-by-series; Bible Series tab (`SeriesCodexPanel`); chiclet kind `series`.
- **How to verify:** Homepage series group for shared name/members; Bible → Series shared cast + synopsis; Write on later book → Book:/Series chiclets; same-name project character not overwritten.

---

## Feature Polish Marathon (2026-07-26)

Plan: [`feature-polish-marathon.md`](feature-polish-marathon.md) · Report: [`feature-polish-marathon-report.md`](feature-polish-marathon-report.md)

| ID | Wave | Outcome |
|----|------|---------|
| `draft-chapter-picker` | AB | Outline chapter picker on Generate Scenes → `chapterId`; default first when one; empty outline → History + message; existing scenes still Confirm |
| `feedback-shrink-windowing` | AB | Feedback + Shrink Ray use `windowSelection` + fixed maxTokens |
| `sensory-quickedit-maxtokens` | AB | Sensory + Quick Edit hard-cap via `rewriteClassMaxTokens` |
| `worldmap-apply-mode` | CD | Default **auto-apply + Undo** (intentional); optional `history-only` via World Map AI gear |
| `write-settings-parity` | CD | Write clamps/helpers align HOW card count, length, creativity, lookback, Key Details, Prose, Bible |
| `prose-mode-honesty` | CD | Craft-profile labels + honest “Will run” backend line (not fake model-suite SKUs) |
| `plugin-overlap-labels` | E | Builtin overlap plugins: “Like {tool} — …” labels; soft group; no deletions |
| `toolbar-tool-registry` | E | Shared `toolbarToolRegistry` for pin-able tools (ToolBar + More Tools) |
| `selection-action-id-domain` | E | `SelectionActionId` in `domain/shell` (toolbarLayout no longer imports UI types) |
| `docs-progress-sync` | E | This report + TRACKER + marathon report |

**World Map note:** Auto-apply pin moves / connections / arrange is **by design** (user-requested), distinct from manuscript History-only trust. Optional `history-only` defers map mutate until History **Re-apply**. Do not “fix” auto-apply by removing it.

---

## Must not regress (manual smoke)

These shipped features are **hard constraints** for any future change:

1. **Analyze** review-apply (row select → Bible/Canvas/Draft/World Map; non-destructive merges).
2. **Continuity Coach** — no Replace; Copy + optional Insert notes only.
3. **Journey** confirm before apply from World Map History.
4. **World Map AI default auto-apply + Undo** — intentional; optional history-only must not become the only path.
5. **Visualize** image CTAs (cloud Grok/OpenAI only — Q9).
6. **Ollama one-stop** (Settings → AI download/install/pull).
7. **STT / Voice** (mic, Whisper/Vosk, Settings Voice).
8. **Recycling Bin** (soft-delete restore/purge for projects, docs, Bible, images).
9. **History Replace allowlist** (rewrite-class only); empty-bin bulk; progressive toolbar pins.

---

## Remaining / deferred

### ~~Non-blocking residuals (Wave 2)~~ — closed 2026-07-26

- ~~Feedback / Shrink: window long selections.~~ **Done** (`feedback-shrink-windowing`).
- ~~Sensory Rewrite / Quick Edit: hard-cap `maxTokens`.~~ **Done** (`sensory-quickedit-maxtokens`).
- ~~Outline chapter picker for Generate Scenes.~~ **Done** (`draft-chapter-picker`).

### Series polish (Q10 post-MVP)

- Richer series outline UI; auto-fill book synopsis from project plot.
- Series-level export/import; optional SQLite persistence (localStorage only today).
- AI propose→apply into series Codex; timeline tagging UX polish.
- Cross-project Find & Replace across series members (deferred with multi-project).

### Find & Replace follow-ups (Q11)

- ~~No regex mode.~~ **Shipped** — `useRegex` option (`findReplace.ts`: `buildFindRegex`, `$1`/`$&` replacement expansion).
- No in-editor single-doc find bar; no native OS Edit menu wiring.
- Cross-tag HTML matches intentionally unsupported.

### Optional P2 polish

- ~~Persist Brainstorm Keepers across sessions.~~ **Shipped** — `historyStore` zustand `persist` middleware + `brainstormKeepers.ts` (`KEEPERS_PERSIST_KEY`, cap 100, cards survive restart; non-keeper session cards do not).
- Pin icon on non-brainstorm cards.
- Outline AI writeback (rank 18); CharactersTab auto-flip `alwaysInclude` on role change.
- ~~Outline chapter picker for Generate Scenes (6.18) deferred.~~ **Shipped** (`draft-chapter-picker`).
- Optional Gemini image (not required; Visualize stays Grok/OpenAI).
- Optional: native cpal + whisper.cpp when host has cmake/alsa-dev.

---

## Automated verification (report pass)

```bash
cd /home/davis/Documents/DreamCatcher
npm test          # vitest run
npm run build     # tsc && vite build
```

| Gate | Result | Detail |
|------|--------|--------|
| `npm test` (Q1–Q12, 2026-07-25) | **PASS** | 72 files, **350** tests |
| `npm test` (polish marathon, 2026-07-26) | **PASS** | 85 files, **478** tests, 0 failed (~1.9s) |
| `npm run build` | **PASS** | `tsc` clean; Vite production build; chunk size / dynamic-import warnings only (pre-existing) |
| AppImage / `.deb` | **Skipped** | `skip_appimage=true` for these passes — see Packaging below |

Key suites green: `findReplace`, series domain, `gemini`, `connectionStatus`, `resolveProvider`, `assembleChapterContinuity`, `selectionBudget`, `draftPreflight`, `historyApply`, `brainstormKeepers`, `feedbackShrinkWindowing`, `writeSettingsLogic`, `runWorldMapAi` apply-mode, `toolbarToolRegistry`, `selectionActions`, `pluginOverlap`, `characterRoles` / mention-gate.

---

## Manual Mint checks

Run on a Linux Mint desktop (Cinnamon) with either AppImage, `.deb`, or `npm run tauri:dev`. Prefer a real install for packaging trust.

### Boot & shell

- [ ] Cold start: System check / DependencyGate; Continue works; no WebKit GBM crash (DMABUF disabled by default).
- [ ] Window controls minimize/maximize/close; panels collapse/expand; Focus mode.
- [ ] Command palette Ctrl+K opens; Search finds tools and docs.

### AI readiness (Q1)

- [ ] Hybrid + Ollama stopped + cloud key → pill **`Hybrid · Cloud ready`**; Write completes via cloud.
- [ ] Hybrid + cloud-mapped tool (e.g. Feedback, default-cloud in `DEFAULT_HYBRID_TOOL_SOURCE`) with **no key configured** → call fails loud with an actionable error; does **not** silently complete on Ollama.
- [ ] Ollama up → local tools prefer local.
- [ ] Clear keys → tools grey out immediately; no ghost-ready Write/Rewrite.

### Draft trust (Q2/Q3)

- [ ] Generate Scenes with existing scenes → Replace / Append / Cancel; no silent overwrite.
- [ ] Full Chapter default History-only; enable “Also create chapter document” only when wanted.

### History / apply trust

- [ ] Canvas Twist does not auto-mutate board; Apply to board works.
- [ ] Feedback/Shrink: Insert/Copy only (no Replace).
- [ ] Empty selection Feedback/Shrink/Quick Edit blocked with clear message.
- [ ] Continuity Coach: no Replace button.

### Tokens / honesty

- [ ] Long selection Rewrite: soft-warn toast if huge; Replace still full range.
- [ ] Prose Mode shows craft label + **Will run: Local · …** or **Cloud · …**.
- [ ] Chat Full Story Bible toggle expands block; second turn reuses slim when unchanged.

### Bible / Continuity (Q5/Q6)

- [ ] Supporting cast not in prompt unless named or pinned/`alwaysInclude`.
- [ ] Eye-off document excluded from Analyze/Chat/Continuity.
- [ ] Multi-chapter outline: Write shows `Ch:` chiclets for prior linked chapters.

### Tone / Brainstorm (Q4/Q8)

- [ ] Tone Continue inserts; Restyle Replace anchors selection with purple preview.
- [ ] Brainstorm Keep / Dismiss / Keepers filter; Use in scene does not auto-write manuscript.

### Gemini (Q12)

- [ ] Paste Gemini key → Test Connection OK → model list → Write stream works.
- [ ] Keys only under `~/.local/share/DreamCatcher/secrets.json` (mode 0600); absent from project DB and `.zip`.

### Find & Replace (Q11)

- [ ] Preview list; deselect matches; apply only selected; trash items absent.

### Series (Q10)

- [ ] Homepage series groups; Bible Series tab edit codex/synopsis; later-book Write gets Book:/Series chiclets; project character wins on name clash.

### Regression suite

- [ ] Analyze Deep → review → apply selected rows only.
- [ ] World Map Suggest journey → confirm apply.
- [ ] Visualize produces image History card (Grok or OpenAI key); no local image path.
- [ ] Ollama one-stop pull/install UI still reachable.
- [ ] Dictation mic on editor + Settings Voice test.
- [ ] Soft-delete project/doc → Recycling Bin restore/purge.

---

## Packaging (AppImage + .deb)

**Not run** in this report pass (`skip_appimage=true`).

To package on a Linux Mint / Ubuntu build host:

```bash
# Runtime/build deps (packagers)
npm run check:build-deps
# or: bash scripts/check-build-deps.sh

# Frontend + Tauri native bundles
npm run tauri:build
```

Artifacts (typical):

- `src-tauri/target/release/bundle/deb/*.deb` — preferred Mint install (`apt` / double-click)
- `src-tauri/target/release/bundle/appimage/*.AppImage` — `chmod +x` and run
- Optional copy tree: `AppImage/` (project convention from prior rebuilds)

Dev without packaging:

```bash
npm run tauri:dev
```

See also: `docs/architecture/linux_mint_specifics.md`, `docs/architecture/release_gate_v0.1.md`, README “Build packages”.

---

## Architecture / trust reminders

1. **Intent → Propose → History → Apply** for **manuscript** — never silent manuscript mutation except explicit Full Chapter document opt-in.
2. **World Map AI auto-apply + session Undo is intentional** (user-requested product lock). Optional `history-only` is additive; do not remove auto-apply.
3. **Secrets** in `secrets.json` only; exports and SQLite never store API keys.
4. Match existing layers: domain pure helpers + stores + Tauri/React UI; patterns `canUseAi`, `runGeneration`, Analyze review-apply.
5. Prefer TDD for pure logic; run `npm test` after meaningful changes.
6. Keep diffs focused per wave; no drive-by refactors.
7. Visualize stays cloud-only (Q9).

---

## References

- Wave implement notes: `docs/TRACKER.md` → **Current focus** (Feature Polish Marathon + Q1–Q12)
- Marathon plan/report: `docs/plans/feature-polish-marathon.md`, `docs/plans/feature-polish-marathon-report.md`
- Historical audit (many “broken” rows **stale after Q1–Q12 + marathon**): `docs/plans/deep-feature-review.md`
- Product intent: `docs/plans/HOW-IT-SHOULD-WORK.md`, `docs/GOAL.md`
- Decisions: `docs/plans/implementation-decisions.md`
