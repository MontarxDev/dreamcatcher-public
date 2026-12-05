# DreamCatcher Deep Review — Master Report

**Date:** 2026-08-02  
**Inputs:** 10 Wave-1 feature audits · 5 Wave-2 design docs · `HOW-IT-SHOULD-WORK.md` (north star) · `deep-review/README.md`  
**Audience:** Product + engineer walkthrough for prioritization  
**Scope of this document:** Synthesis only — no source code edits

---

## Executive summary (1 page max)

DreamCatcher’s **trust loop skeleton is real**: generative work lands in History (or Chat’s explicit side path); the manuscript is not silently rewritten; Continuity/Feedback/Shrink/Brainstorm correctly suppress Replace; offline gating is largely honest; selection freeze + “never synthesize `0…len` ranges” closed a prior class of Replace disasters; secrets stay out of SQLite/exports by construction.

**AI is not yet “sound” for a typical offline writing partner.** The remaining failures are concentrated in three classes:

1. **Apply integrity (data loss)** — Windowed generation still stores **full** selection ranges for Rewrite / Sensory (and the same pattern class). Replace can delete unrewritten tail. Stale `sourceFrom`/`sourceTo` and destructive Preview clear can clobber prose after the writer edits. Write **lookback is end-of-document**, so mid-chapter Insert continues from the wrong place.

2. **Honesty (trust UI lies)** — Silent hybrid Local↔Cloud fallbacks leave no provider chip; Chat **drops Story Bible after turn 1** via “unchanged” hash elision on a **stateless** `callAI` path; chiclets over-claim “Looked at”; soft-warn only at ≥6k words while windowing starts at ~1200; status copy drifts from product voice.

3. **Completeness / cost** — Analyze processes **every chunk** (novels = hours on local); multi-card Expand/Brainstorm/Related Words defaults are thrift-blind; Generate Scenes has no History re-apply; export can hard-fail on fiction prose and can re-include soft-deleted images.

**Intentional exceptions (do not “fix” as regressions):**

| Exception | Stance |
|-----------|--------|
| **World Map AI default `auto` apply** | Product-locked; History + session Undo + `history-only` mode. Harden Undo; do not force Confirm-every-run without a product flip. |
| **Chat outside History** | Documented sidekick path; insert still requires click. |
| **Empty draft auto-fill / empty Bible fill** | Accepted fill-empty patterns. |
| **Full chapter new doc (opt-in)** | Labeled create; never overwrites open chapter (Q2). |
| **Write lookback ~1800** | Intentional typical drift from HOW’s 400–600; **officialize**, fix **cursor** windowing. |

**Bottom line:** Ship **Wave A (P0)** before marketing “AI is safe to Replace / continue.” Wave B is correctness + thrift + multi-turn Chat. Wave C is craft polish, portability, and delight. The codebase is fixable without redesigning the product.

> **2026-08-08:** The three failure classes above (apply integrity, honesty, completeness/cost) describe the state **as originally audited (2026-08-02)**. Class 1 and 2 items are now **fixed** — see the [Status update](#status-update--2026-08-08) below and the annotated P0 table. Class 3 (Analyze cost, Expand/Brainstorm defaults, export hard-fail) is unchanged and still tracked in P1/P2.

---

## How this review was run

| Wave | What | Artifacts |
|------|------|-----------|
| **1 — Feature audits** | Read-only implementation vs intent vs UX; severity rubric from `deep-review/README.md` | `features/01` … `features/10` |
| **2 — Design** | Product lean: alternatives, recommended defaults, priorities | `design/01` … `design/05` |
| **3 — Master** | Deduplicate cross-feature findings; P0–P3 tables; human decisions; fix waves | **This file** |

**Method:** Static code + unit-test review (no live model A/B, no browser E2E Replace on truncated cards). Confidence is **high** on trust allowlists, freeze contracts, window/Replace mismatch, Chat Bible elision, and export collectors; **medium** on real-world promise-extract noise and local-GPU wall-clock for Analyze.

**North star:** `docs/plans/HOW-IT-SHOULD-WORK.md` — propose → review → apply; manuscript sacred; offline honest.

**Severity rubric (workspace):**

| Level | Meaning |
|-------|---------|
| **critical** | Data loss, silent manuscript corruption, security, broken trust model |
| **high** | Wrong apply, major token waste, AI gating lies, broken primary path |
| **medium** | Incomplete feature, UX confusion, secondary bugs |
| **low** | Polish, docs drift, minor inefficiency |
| **question** | Product decision needed |

---

## Status update — 2026-08-08

**Wave A (P0) has landed.** Cursor-relative Write lookback (P0-03), unlinked-continuity injecting nothing (P0-04), pending tone/rewrite/spark source clear on doc/project switch (P0-08), Chat Bible always-inject every turn (P0-05), Chat Cancel/`AbortController` (P0-06), Draft Generate Scenes History re-apply (P0-09), and canonical status-pill copy incl. `Hybrid · Cloud ready` (P0-10) are **DONE** in `main`.

A same-day **trust patch** closes the last Replace-class hole (P0-01 / P0-02 / P0-07 residuals):

- **Window-range Replace + Partial badge** for truncated Rewrite / Expand / Tone Restyle / Sensory / Quick Edit — Replace/Preview now update the **window only** (first ~N words actually sent to the model); they never wipe an unsent tail. `beforeSnippet` is the window text, not the full original, whenever the source was windowed.
- **Fail-closed History Replace** — no stored/matching range (or a source that no longer matches the live document) blocks Replace with a message; there is **no live-selection fallback**.
- **Hybrid missing-key fails loud** — if the hybrid tool map routes a tool to Cloud and no key is configured, the call now errors with an actionable message (add a key or change the map/mode) instead of silently completing on Ollama.

Individual P0 rows below are annotated **DONE** / **DONE (2026-08-08)** in place. **Do not delete or rewrite this historical audit** — the tables stay intact as the record of what was found; annotations tell the next agent what is already fixed so they don't re-open closed bugs.

**Residuals still open after this pass:**

- Diff/Preview stays a destructive live-doc swap (window-aware now, but not decoration-only) — P1-18 / P3-15.
- Chunked multi-pass rewrite covering a full long selection beyond one window is still out of scope — P3-16 (future product, not P0).
- Mid-stream provider-switch flicker on hybrid fallback — P3-14.
- **Full Mint desktop E2E still needs a human pass**: PolicyKit → Ollama → Write, plus a live "Replace on a truncated card only updates the window" run. See `SMOKE-CHECKLIST.md` §Manual desktop — all rows there remain `SKIP` pending a GUI session; this report's code-level fixes are not a substitute for that sign-off.

---

## Trust-model health scorecard

| Area | Status | Notes |
|------|--------|-------|
| Propose → History → explicit apply (core tools) | **Strong** | Write/Rewrite/Spark/story tools land in History; no silent body write in runners |
| Manuscript sacred (no AI auto-overwrite open chapter) | **Strong** | Full chapter = History default + opt-in **new** doc |
| Continuity / Feedback / Shrink / Brainstorm Replace | **Strong** | Closed allowlist; tests lock Continuity off |
| Selection freeze (rewrite/spark) | **Strong** | Capture before dismiss; no fake full-doc ranges |
| Offline honest (`canUseAi` + banners) | **Strong** | Core matrix fixed; residual: image gate vs green text AI |
| Bible opt-in + budgets | **Partial** | Slim/full real; call sites miss `contextText` (Feedback/Shrink/QE); chiclets over-list |
| Chiclets = “what AI saw” | **Weak** | Built from full cast list, not inclusion set; plugins/visualize empty |
| Hybrid routing honesty | **Strong (2026-08-08)** | Provider/fallback chip on every completed card; missing-key on a cloud-mapped hybrid tool now **fails loud** (add key / change map) instead of silently completing on Ollama; status copy canonical |
| Windowed rewrite → Replace | **Strong (2026-08-08)** | **Fixed** — window-range Replace + Partial badge across Rewrite / Expand / Tone Restyle / Sensory / Quick Edit; Replace/Preview target the window only, never the unsent tail |
| Range integrity at apply | **Strong** | `beforeSnippet` live recheck + document-id bind shipped; **2026-08-08:** fail-closed Replace removes the live-selection fallback so a stale/missing range blocks instead of guessing |
| Write mid-doc lookback | **Strong** | **Fixed** — before-cursor hybrid window (~1800w before caret), not end-of-doc |
| Chapter continuity position | **Strong** | **Fixed** — unlinked active document injects nothing (no future-chapter spoilers) |
| Chat multi-turn project memory | **Strong** | **Fixed** — Bible always injected in full every turn; hash is metrics/cache-only, never used to elide facts |
| Chat cancel | **Shipped** | `AbortController` + Cancel UI; partial/cancelled message; busy resets |
| Analyze trust (apply) | **Strong** | Never auto after import; style fill-empty dual gate; manuscript untouched |
| Analyze cost (novels) | **High risk** | All-chunk Pass A; hierarchical is log-only |
| Draft non-empty confirm | **Strong** | Empty auto-fill accepted |
| Draft History re-apply (scenes) | **Strong** | **Fixed** — History Apply/Replace/Append scenes with Confirm; generic Insert-JSON path demoted |
| Canvas outline / twist | **Strong** | Confirm / explicit Apply |
| World Map auto | **Intentional exception** | Mitigations real; Undo shallow |
| Plugin `{{bible}}` double-prepend | **Fixed** | `useBible: false` after embed — do not regress |
| Portrait visible vs hidden constraints | **Strong design** | Refine path can double-suffix |
| Export secrets / trash | **Partial** | Keys out by design; false-positive scan; deleted images leak |
| STT offline-first | **Conditional** | Strong after models; first Whisper needs network |
| Series / Draft / Map in `.zip` | **Gap** | localStorage durability even on Tauri |
| Docs / gap-map freshness | **Stale in places** | Related Words range, Brainstorm float, Describe max 4 — **fixed in code** |

**Overall trust grade (2026-08-08):** **B+ skeleton / A- on long-selection Replace & multi-turn Chat (window-range Replace, fail-closed apply, always-inject Bible all shipped) / B+ on hybrid honesty (fail-loud missing-key shipped; mid-stream flicker still open).** Grade is code-level; full Mint desktop sign-off is still pending a human pass (see status update above).

---

## P0 — Fix before calling AI “sound”

> Criteria: data loss on primary apply, wrong context that writers cannot see, or multi-turn “project-aware” lying. Fix before claiming safe Replace / Write / Chat.

| ID | Area | Problem | Evidence path | Design lean | Effort |
|----|------|---------|---------------|-------------|--------|
| **P0-01** ✅ DONE (2026-08-08) | Rewrite · Sensory · History apply (cross-cutting) | ~~**Windowed prompt (~1200w start) + full-range Replace/Preview** deletes unrewritten selection tail. Soft-warn only at ≥6k; 1201–5999 truncates silently. Diff/beforeSnippet can be full text vs short rewrite.~~ **Fixed 2026-08-08:** window-range Replace + Partial badge shipped across Rewrite / Expand / Tone Restyle / Sensory / Quick Edit. Replace/Preview target the window only (never the unsent tail); `beforeSnippet` is the window text when truncated. | `selectionBudget.ts`; `runRewrite.ts`; `runStoryTools.ts` (`runSensoryRewrite`); `HistoryCardView` Replace; `HOW-IT-WORKS` §24.1; features `02`, `04`, `09` | Store `truncated` + **window range** (`windowFrom`/`windowTo`, `beforeWindow`); Replace/Preview target **window only**; card badge “Partial · first ~N words”; toast on **any** truncate. — **shipped as described.** | **M** |
| **P0-02** ✅ DONE (2026-08-08) | History apply · editor (cross-cutting) | ~~**No range integrity check**; Preview swaps live doc then Clear restores **generation-time** `beforeSnippet` → loses intermediate edits; raw offsets not clamped; no document-id bind.~~ **Fixed:** live `beforeSnippet` recheck + document-id bind shipped in Wave A. **Fixed 2026-08-08:** fail-closed Replace — a missing/stale range now blocks with a message instead of falling back to the live selection. | `HistoryCardView`; `editorRegistry` `replaceRangeInEditor` / `previewRewriteInEditor` / `clearRewritePreview`; features `02`, `09` design R3 | Before Preview/Replace: live `textBetween(from,to)` ≈ `beforeSnippet` (normalized) else block + flash — **shipped**. Decoration-only Preview remains future work (P3-15). | **M** |
| **P0-03** ✅ DONE | Write | ~~**Lookback is last N words of whole doc**, not before cursor → mid-chapter Auto/Guided/Tone Continue continues from chapter end while Insert lands at caret.~~ **Fixed:** `windowWriteLookbackBeforeCursor` — before-cursor hybrid window (~1800w). | `editorRegistry.getRecentEditorText`; `runWrite.ts`; feature `01`; design W1 | **Hybrid before-cursor** (~1500–1800w before caret) — **shipped as described.** | **M** |
| **P0-04** ✅ DONE | Write continuity | ~~Unlinked active document sets `activeIdx = outline.length` → **all outline chapters injected as prior**, including future (spoilers).~~ **Fixed:** unlinked doc → `activeIdx == null` → inject nothing. | `assembleChapterContinuity.ts`; feature `01`; design W3 | When active doc not outline-linked: **inject nothing** — **shipped.** | **S** |
| **P0-05** ✅ DONE | Chat | ~~**Bible hash reuse** omits Story Bible from turn 2+ on **stateless** `callAI` → multi-turn Chat not project-aware.~~ **Fixed:** `resolveChatBibleBlock` always injects the full formatted block every turn; hash is metrics/cache-only, never used to elide. | `chatBibleContext.resolveChatBibleBlock`; `sendChatMessage.ts`; feature `05`; design C1 | **Always inject** slim/full Bible every turn when enabled — **shipped.** | **S** |
| **P0-06** ✅ DONE | Chat | ~~**No cancel/abort** while streaming — hung local model leaves panel busy.~~ **Fixed:** `AbortController` wired through `sendChatMessage.ts` + Cancel UI. | `sendChatMessage.ts`; `ChatPanel`; design C2 | `AbortController` + Cancel UI; mark partial/cancelled message; reset busy — **shipped.** | **S** |
| **P0-07** ✅ DONE (2026-08-08) | AI routing · History | ~~**Silent hybrid fallback** Local↔Cloud (pre-call and post-error; missing-key → silent Ollama). No `providerUsed` on cards. Cloud-mapped + no key can succeed on Ollama.~~ **Fixed:** `providerUsed`/fallback chip on every completed card (shipped in Wave A). **Fixed 2026-08-08:** hybrid missing-key now **fails loud** with an actionable error instead of silently completing on Ollama. | `router.ts`; `resolveProvider.ts`; feature `09`; design 05 §2 | Record `providerUsed` / `fallback` on complete cards; **always** show chip — **shipped**. **Fail loud** when hybrid map says cloud but key missing — **shipped 2026-08-08.** | **M** |
| **P0-08** ✅ DONE | Write · pending sources | ~~**`pendingToneSource` may survive document switch** → Restyle Replace risks wrong doc/range.~~ **Fixed:** rewrite + spark + tone pending all clear on document and project switch. | `writeSettings.ts`; `WriteButton` freeze; project `selectDocument`; feature `01` W2 | Clear rewrite + spark + **tone** pending on document **and** project switch — **shipped.** | **S** |
| **P0-09** ✅ DONE | Draft | ~~**Generate Scenes has no History structured re-apply** — Cancel/close loses panel confirm; card falls through to **Insert JSON into manuscript**.~~ **Fixed:** History Apply/Replace/Append scenes with Confirm; generic Insert-JSON path demoted. | `DraftPanel`; `HistoryCardView`; feature `07` D-SCENES-3; design 04 §2 | History actions: Apply/Replace scenes + Append with Confirm (mirror outline/worldmap) — **shipped.** | **M** |
| **P0-10** ✅ DONE | Shell status | ~~Status pill copy overclaims / drifts (“connected” vs ready; “cloud fallback” vs healthy Hybrid · Cloud ready); toolbar mode chip ignores offline.~~ **Fixed:** canonical `Hybrid · Local ready` / `Hybrid · Cloud ready` pills (`connectionStatus.ts`); “fallback” language reserved for per-card chips only. | `connectionStatus` / `formatAiStatusLabel`; StatusBadge; feature `09` H3; design 05 §4 | Canonical labels from design table (`100% Local · …`, `Hybrid · Local ready` / `Cloud ready`, etc.) — **shipped.** | **S** |

**P0 multi-area note:** P0-01 is the single root for Rewrite F1, Sensory S-1, routing C1, and design R1/D-SE-1 — implement once in `runGeneration`/card schema + apply layer, not three tool-only hacks. **Status:** implemented once, shared across all five Replace-allowlisted tools, per the 2026-08-08 trust patch.

---

## P1 — High value correctness & honesty

| ID | Area | Problem | Evidence path | Design lean | Effort |
|----|------|---------|---------------|-------------|--------|
| **P1-01** | Bible · History chiclets (cross-cutting) | Chiclets list full cast/locations/style while slim/mention-gate **omitted** them → “Looked at” lies. | `formatBibleForPrompt` chiclets; `runGeneration`; features `01`, `08` F1; design W5 | Emit chiclets from **same inclusion set** as formatted block (`{ block, chiclets }`). | **M** |
| **P1-02** | Bible · Write / rewrite-class | Slim mode drops **styleSample** while keep-style / voice matter most (Write lookback always ≥400 → almost always slim). | `formatBibleForPrompt`; features `01`, `02`; design W4/R7 | Always inject **clipped styleSample** (≤80–120w) in slim when Bible on. Officialize 1800 lookback in HOW. | **S** |
| **P1-03** | Story tools | Feedback / Shrink / Quick Edit: `useBible: true` **without `contextText`** → Supporting cast never mention-matches; full Bible waste. | `runStoryTools.ts`; feature `08` F2 | `bibleFormat: { mode: "slim", maxWords: ~700, contextText: passage }` (match Continuity/plugins). | **S** |
| **P1-04** | Bible Suggest | Suggest formats **raw store data** — **skips series Codex** merge. | `suggestBibleField.ts`; feature `08` F12 | Use `bibleStore.formatForPrompt` + slim + context. | **S** |
| **P1-05** | Spark · Related Words | Default **3 cards** + Describe senses/tags for a micro thesaurus task; Replace clobbers word with list. | `runSpark` / `runRelatedWords`; feature `03` R1–R3; design D-RW-* | Force **count=1** on word-menu path; strip senses/tags; Copy-first / demote Replace. | **S** |
| **P1-06** | Quick Edit | **Unwindowed** long selection + maxTokens ≤1800 → incomplete output then full-range Replace. | `runQuickEdit`; feature `04` Q-1; design D-QE-1 | Soft-warn ~1.5–2k words; window **or** refuse/confirm Replace if `output ≪ input`. Craft system + slim Bible. | **M** |
| **P1-07** | Write settings | “Use Story Bible” **forces master Bible off** for all tools. | `WriteSettingsPanel`; feature `01` W7 | Per-tool toggle only; optional “enable globally?” when turning on. | **S** |
| **P1-08** | Hybrid map | `toneRestyle`, `sensory`, `quickEdit`, `plugin` unlisted → stuck local; `bible-suggest` calls `tool: "write"`. | `types.ts` HYBRID_*; feature `09` H2; design 05 §3 | Map sensory/quickEdit/toneRestyle (default local like rewrite); plugins group row; real tool id for bible-suggest. | **S–M** |
| **P1-09** | Chat | Unbounded messages per thread in localStorage; stream may persist every token. | `chatStore`; feature `05` H2; design C5 | Cap last ~80–100 msgs; persist final-only during stream. | **S–M** |
| **P1-10** | Chat allow-edits | All-or-nothing confirm, weak previews, JSON fence in UI, `set_style` label lies (append), insert unescaped HTML. | `ChatPanel`; `chatEditActions`; `insertIntoEditor`; design C3 | Checklist apply; hide fence in display; honest labels; escape insert (shared with other inserts). | **M** |
| **P1-11** | Analyze | **Repair** re-sends truncated user (may drop chunk TEXT); no Pass B/C repair; silent empty style after expensive Pass A. | `runAnalyzeStory` extractChunk; feature `06` | Repair with full chunk text + schema; one B/C repair; surface fail counts. | **M** |
| **P1-12** | Analyze | All-chunk Pass A on novels (hierarchical log-only) — hours / hundreds of k tokens; no hard warn. | `chunkText` / `runAnalyzeStory`; feature `06`; design 03 | UX warn >N chunks; optional **sample mode** (first chunk/chapter); keep full fidelity as default or explicit toggle (product Q). | **M** |
| **P1-13** | Rewrite UX | No “On: …” frozen source; palette open **does not freeze**; soft-warn misaligned (tied to P0-01 honesty). | `RewriteButton`; CommandPalette; feature `02` | Describe-like source chip + word count; palette = same freeze as toolbar. | **S** |
| **P1-14** | Cursor expand ranges | String-length as PM position delta → wrong `to` on nested nodes (toolbar Rewrite / expand path). | `editorRegistry.getRewriteSourceText`; features `02`, `09` M1 | Map with ProseMirror positions; flash expanded sentence. | **M** |
| **P1-15** | World Map | Undo is **one** session snapshot; second AI overwrites; reload loses Undo. | `worldMapStore`; feature `07`; design 04 §1 | Multi-level undo stack and/or persist last snapshot per project. **Do not** remove auto default. | **M** |
| **P1-16** | Continuity | No `excludeFromAi` on recent/selection path (research docs can feed coach). | `runContinuityCoach`; feature `04` C-1 | Honor excludeFromAi like Feedback/Write. | **S** |
| **P1-17** | Export | `assertNoSecrets` **hard-fails** on fiction (`Authorization`, `api key`, `sk-…`). Soft-deleted **images** included in `.zip`. | `buildproject zip` / `collectImageBundle`; feature `10` EXP-01/02; design 05 | Structure-first + warn/export-anyway; filter `!deletedAt` images. | **S–M** |
| **P1-18** | Diff / Preview polish (depends P0-01) | Diff hides deletions; full-vs-windowed LCS misleading. | `HistoryCardView` RewriteDiffView; feature `02` F4 | Struck/muted dels; diff `beforeWindow` vs content when truncated. | **M** |
| **P1-19** | Batch honesty (shared) | Non-abort errors swallowed mid multi-card loop; no aggregate toast. | `runWrite` / `runRewrite` / `runSpark` catch; feature `01`/`02`/`03` | Toast “N of M failed — check History.” | **S** |
| **P1-20** | Draft full chapter | maxTokens **2800** vs estimate up to **~6000** words → mid-prose truncation. | `generateFullChapter`; feature `07` D-CH-4 | Raise budget / multi-pass / honest estimate cap to model budget. | **M** |

---

## P2 — Completeness & craft quality

| ID | Area | Problem | Evidence path | Design lean | Effort |
|----|------|---------|---------------|-------------|--------|
| **P2-01** | Expand / Brainstorm cost | Expand default 3 × large maxTokens; Brainstorm default **5** sequential. | feature `03` E1/B1; design D-EX-1, D-BR-2 | Expand default **2**; Brainstorm default **3**; optional cost chip when N>1. | **S** |
| **P2-02** | Brainstorm | Add to Bible one-click no confirm; no “On: …” context; Names → Character clutter. | feature `03` B2–B5; design D-BR-* | Confirm + category preview; show context line; Names → Key Details default. | **S** |
| **P2-03** | Describe | Related Words preset inherits senses (partially P1-05); Visual Only fights all-senses defaults. | feature `03` D1/D5 | Preset-aware sense bias; isolate related-words prompt. | **S** |
| **P2-04** | Feedback / Shrink | Weak craft system; **start-window** blinds ending critique/beats. | feature `04` F-1/F-2, SR-1; design D-FB/D-SR | Slim craft + numbered 5 axes; balanced/tail window for long advisory. | **M** |
| **P2-05** | Promise Tracker | Extract noise (`?` outside Open questions); Author asks dropped; no source attribution. | `promiseTracker.ts`; feature `04` P-1–P-3 | Tighten section scope; optional Author asks; link card/doc. | **M** |
| **P2-06** | Analyze proposal noise | Relationships/canvas/map rows always reappear on re-analyze; append growth on reworded text. | feature `06` M6–7 | Delta-only proposal rows; better `textContains` / skip no-ops. | **M** |
| **P2-07** | Analyze World Map apply | Auto-creates Bible locations for map edges without selected location row. | `mergeWorldMapProposal`; feature `06` | Explicit location proposal rows or confirm for auto-adds. | **S–M** |
| **P2-08** | Analyze Pass C | Gated on canvas — journeys under-served when only worldMap on. | feature `06` | `deep && (canvas \|\| worldMap)` + sparse checks. | **S** |
| **P2-09** | Draft model | Scenes **project-global**, not bound to outline chapter; new full-chapter doc not linked to outline. | feature `07` D-MODEL-1, D-CH-6; design 04 §3 | Bind scenes by chapterId (or map); set `documentId` on create. Product phasing OK. | **L** |
| **P2-10** | Draft preflight | No Bible detection chips; estimate formula drift; continuity `activeDocId: null` on full chapter. | feature `07` D-PRE-*, D-CH-5 | Preflight chips + chapter-scoped continuity. | **M** |
| **P2-11** | Bible chiclet coupling | Premise exclude tied to **style**; timeline to **world-rules**. | `formatBibleForPrompt`; feature `08` F7–F8 | Independent chiclet keys or stop hijacking. | **S** |
| **P2-12** | Visualize / portraits | No mention-gate / excludeFromAi; 600-char bible chop; empty chiclets; hybrid portrait vs panel gate diverge; refine **double Constraints** + stored API prompt stacking. | feature `08` F26–F32 | contextText from source; honor excludeFromAi; store visible prompt; single suffix path. | **M** |
| **P2-13** | Plugins hybrid / chiclets | Not hybrid-routable; `useBible: false` → empty Looked-at. | feature `08` F39–F40 | Group hybrid row; attach chiclets from embed path. | **S** |
| **P2-14** | Write multi-card cost | Continuity up to ~20k × N cards resend. | feature `01` W6 | Auto-tighten continuity when multi-card / large prompt. | **M** |
| **P2-15** | One-shot freeze gaps | More/toolbar Sensory / Continuity / Shrink live resolve without freeze → range loss on blur. | feature `04` S-3, C-2 | Freeze pending on open/run like selection menu. | **S** |
| **P2-16** | STT | First Whisper needs network; `"auto"` always Whisper (Vosk unused); TipTap forced trailing space. | feature `10` STT-01–03 | Honest “offline ready” only when model present; wire auto or rename; smart spacing. | **M** |
| **P2-17** | Recycle / series lifecycle | Project delete doesn’t detach series membership; folder restore is single-row. | feature `10` REC-01/02 | Purge always detach; soft-delete policy Q; restore subtree option. | **M** |
| **P2-18** | Import | Soft-delete default Untitled → Recycling Bin pollution. | feature `10` IMP-01 | Purge bootstrap docs on import. | **S** |
| **P2-19** | Chat threads | No thread list UI; 40-thread silent drop. | feature `05` M7–M8 | Thread list; eviction toast. | **M** |
| **P2-20** | Describe Replace affordance | Describe (and synonym cards) on Replace allowlist — easy accidental clobber. | feature `09` H4; design Q4 | Demote Replace / confirm / Copy-first for describe & related-words. | **S** |
| **P2-21** | Write chips | “3 Openings” **persists** `cardCount=3`; empty chips not in HOW. | feature `01` | One-shot cardCount override; update HOW. | **S** |
| **P2-22** | Docs alignment | HOW §3.0 vs Brainstorm 1–6; lookback 400–600 vs 1800; dual Tone; stale gap-map claims (Related Words range, Brainstorm float, Describe max 4). | Multiple audits “stale” tables | Align HOW-IT-SHOULD-WORK + kill stale gap rows. | **S** |
| **P2-23** | World Map | Global `aiApplyMode`; optional dense-map confirm. | feature `07` | Per-project mode (P2); dense confirm toggle optional. | **S–M** |
| **P2-24** | Portability | Series / Draft / World Map **not** in `.zip`; Canvas/Series/Draft localStorage even on Tauri. | feature `10` GAP-01; design 05 | Product Q — phased archive fields + optional SQLite migrate. | **L** |

---

## P3 — Polish / defer

| ID | Area | Problem | Notes | Effort |
|----|------|---------|-------|--------|
| **P3-01** | Rewrite | Busy mid-batch doesn’t lock length/tone/count; dual card-count widgets | UX lie only (settings snapshotted) | S |
| **P3-02** | Rewrite | Author Style celebrity names vs styleSample policy | Product Q12 / design R7 | S |
| **P3-03** | Write | Keep & continue after Tone Continue drops tones | Microcopy + optional P3 preserve | S |
| **P3-04** | Write | Restyle CTA enabled without selection; no proseModeAutoModel checkbox | Disable CTA; settings checkbox | S |
| **P3-05** | Spark | Card count not disabled while busy; toolbar Describe ignores last preset | Minor | S |
| **P3-06** | Continuity | Double windowing; no “Edit version”; Insert notes habit risk | Acceptable | S |
| **P3-07** | Feedback | Selection opens panel vs Continuity immediate | Prefer immediate | S |
| **P3-08** | Canvas | No templates; board pan/zoom; twist 500-char cap; no offline amber | Delight | M |
| **P3-09** | Draft | Scene notes field; settings tab; Quick Fix tense hardcode | Spec parity | S |
| **P3-10** | Analyze | No undo after Apply; depth switch resets surfaces; estimate ignores overlap | Medium polish | M |
| **P3-11** | Chat | Soft confirm long insert; optional insert→History; export chat | Product Q | M |
| **P3-12** | STT | Hold-mode pointer capture; failed PCM retention; ScriptProcessor | Edge polish | S |
| **P3-13** | Secrets | Full key over IPC | Inherent architecture; XSS class only | — |
| **P3-14** | Hybrid streaming | Mid-stream provider switch flicker note | After P0-07 | S |
| **P3-15** ✅ DONE (2026-09-25, PR #60) | Diff / Preview architecture | Decoration-only non-destructive Preview — the original stays in the document (hidden), the purple rewrite is a widget; never saved/journaled/exported | After P0-02 | L |
| **P3-16** | Chunked full-selection rewrite | Multi-pass covering full range | Later product, not P0 | L |
| **P3-17** | Manual promise add; Feedback→promises | Product optional | S |
| **P3-18** | Protected characters freeze fields | Spec stronger than “flag preserved” | Product Q | M |
| **P3-19** | Series structured timeline only in Write prior-books | Document or inject | Product | M |
| **P3-20** | World Map / draft JSON Insert into MS | Hide or “Copy JSON” | S |

---

## Product decisions needed from human (numbered questions with recommended default)

| # | Question | Recommended default | Why |
|---|----------|---------------------|-----|
| **1** | Truncated rewrite Replace policy: window-range only vs disable Replace vs confirm full wipe? | **Window-range Replace + Partial badge**; disable full-range without explicit danger confirm | Matches “apply what I reviewed”; P0-01 — **decided + shipped 2026-08-08** |
| **2** | Write lookback: before-cursor hybrid vs end-of-doc only vs dual mode? | **Before-cursor hybrid (~1800)**; officialize vs HOW 400–600 | Mid-doc is primary trust break |
| **3** | Keep World Map **auto** apply default? | **Yes — keep auto**; harden Undo | Documented exception; layout iteration |
| **4** | Chat forever outside History? | **Yes by default**; optional insert→History later | Sidekick feel; sacred click holds |
| **5** | Hybrid auto-fallback: on+visible vs opt-in vs off? | **On + visible chips** (never silent) | Resilience OK; silence is the bug |
| **6** | Expand hybrid UI to sensory / quickEdit / toneRestyle / plugins? | **Yes** for those four; shrink/worldmap/canvas optional | Writers expect rewrite-class routing |
| **7** | Related Words: force single card + hide/demote Replace? | **Yes** | Micro-task thrift + safety |
| **8** | Brainstorm default cards 3 vs 5; range 1–6? | **Default 3, range 1–6**; align HOW §3.0 | Exploration without thrift blindness |
| **9** | Describe Replace: keep / demote / Copy-first? | **Demote / confirm** (Copy primary for synonyms) | Easy accidental clobber |
| **10** | Empty draft Generate Scenes: auto-fill vs always dialog? | **Keep auto-fill** + History re-apply | Low regret empty; recovery via History |
| **11** | Full chapter: History-default vs always new document? | **Keep Q2 History-default** | Manuscript sacred |
| **12** | Bind draft scenes to outline chapter? | **Yes, phased** (P2/L) | Without it chapter pipeline is a scratchpad |
| **13** | Analyze large books: always all-chunk vs optional sample/hierarchical? | **Warn + optional sample mode**; full fidelity opt-in or explicit default with warn | Local novels must be usable |
| **14** | Map edge apply: auto-add Bible locations? | **Confirm or synthetic location rows** | Avoid silent Bible mutation |
| **15** | Protected characters: freeze fields or only never-delete? | **Never-delete only for v1**; optional freeze later | Current tests match weak policy |
| **16** | Include Series / Draft / World Map in `.zip`? | **Yes, phased** (membership + draft + map next) | Portability without keys |
| **17** | Soft-delete project: keep series membership? | **Keep on soft-delete for restore; detach on purge** | Avoid permanent ghosts |
| **18** | STT `"auto"`: Whisper-only or Vosk on low RAM? | **Rename or wire real auto** (Vosk when offline pack ready) | Honesty |
| **19** | Author Style: named celebrities vs passage/styleSample only? | **Passage / styleSample first**; named styles optional disclaimer | §4.4 spirit |
| **20** | Write “Use Story Bible” two-way bind master? | **No — per-tool only** | Surprising global off |
| **21** | Tone Restyle: stay thin or inherit Write continuity? | **Stay thin** + clipped style + key details | Selection-local job |
| **22** | Status wording: “Cloud ready” vs “cloud fallback” for healthy hybrid? | **Ready for steady-state; fallback only on per-card chip** | Design 05 table — **decided + shipped** (`Hybrid · Cloud ready` pill; `HYBRID_CLOUD_READY_PILL`) |
| **23** | Feedback Track into Promise tracker? | **No** — Continuity owns promises | Separate craft vs plot debt |
| **24** | Always show provider chip even without fallback? | **Yes** | Privacy + cost audit |

---

## What is already solid (do not regress)

1. **History as inbox** for generative tools — runners do not mutate manuscript body.
2. **Closed Replace allowlist** + unit tests (Continuity/Feedback/Shrink/write/canvas/plugin/draft/worldmap denied).
3. **Selection freeze** + `to > from` only; **never** synthesize `0…len` ranges.
4. **Document switch clears** rewrite + spark pending (extend to tone — P0-08).
5. **Shared cancel** for History multi-card batches (`AbortController`).
6. **Offline gating** matrix: `canUseAi` ↔ status `connected` parity + tests; `AI_OFFLINE_HINT`.
7. **Describe/Expand** hard-require selection at run (`allowCursorExpand: false`).
8. **Brainstorm** Replace hidden; keepers durable; Add to Bible explicit (add confirm later).
9. **Related Words range** threading from word menu — older “range loss” is **fixed** (do not re-open).
10. **Selection Brainstorm floating** — **wired** (gap-map stale).
11. **Card counts real** for Write/Rewrite/Describe/Expand/Brainstorm (store-driven loops).
12. **Tool-scoped spark Bible budgets** + one `bibleContext` per batch.
13. **Plugin `{{bible}}` + `useBible: false`** — no double prepend.
14. **Series Codex merge** project-wins, prompt-time, id-prefixed, tested.
15. **Mention-gate core** (main cast / alwaysInclude / aliases / token boundaries) — call-site holes are the bug.
16. **Analyze** propose → review → apply; never auto after import; style fill-empty dual gate; React #185 mitigations load-bearing.
17. **Canvas outline** always Confirm (even empty) — trust gold.
18. **World Map** History + Undo + history-only mode + tests — exception with mitigations.
19. **Draft** non-empty scene confirm; full chapter Q2 History-default; `draft` off Replace list.
20. **Secrets** outside SQLite (`secrets.json` 0600); no secret fields in project zip type; dual assert scan.
21. **excludeFromAi** multi-path (Analyze, Chat, Write, story tools, continuity assemblers).
22. **STT** native disk-backed sessions, chunked Whisper, insert anchor freeze, independent of AI keys.
23. **Portrait** visible prompt clean / API-only constraints (tests).
24. **Visualize** honest provider/key CTAs (Grok/OpenAI only).
25. **Invent-on-empty** hard block for Feedback/Shrink/plugins (+ tests).
26. **Soft-delete / recycle** core paths for projects, docs, bible entities, images, canvas, draft scenes.
27. **Prose Mode honesty** labels (Literary / Commercial / …) vs fake cloud SKUs.

---

## Suggested fix waves (Wave A/B/C order for implementation sessions)

### Wave A — “Safe to apply” (trust blockers)

**Status: DONE (2026-08-08)** — all ten items below shipped; see status update at top of this report.

**Goal:** Writer can Replace / Write mid-doc / Chat multi-turn without silent corruption or fake project memory.

| Order | Items | Session notes |
|-------|-------|----------------|
| A1 | **P0-01** window↔Replace policy + truncate toast/badge (Rewrite + Sensory shared) | Highest severity; one schema for cards |
| A2 | **P0-02** range integrity + Preview snapshot/clear (Preview later made decoration-only, PR #60) | Same apply layer as A1 |
| A3 | **P0-03** cursor-relative Write lookback | Pure window helper + tests |
| A4 | **P0-04** unlinked continuity inject nothing | Small, high leverage |
| A5 | **P0-08** clear all pending on doc/project switch | One store hook |
| A6 | **P0-05** Chat always inject Bible | Delete elision; fix tests |
| A7 | **P0-06** Chat AbortController + Cancel | Mirror History |
| A8 | **P0-07** provider/fallback on History cards + fail-loud cloud map | Router + card UI |
| A9 | **P0-10** status pill canonical copy | Copy-only, quick win |
| A10 | **P0-09** Draft Generate Scenes History re-apply | Mirror outline apply pattern |

**Exit criteria (met 2026-08-08):** Long selection Rewrite cannot wipe tail without danger confirm — now: Replace/Preview target the window only, no danger confirm needed; mid-doc Write continues from caret context; Chat turn 2 still has Bible in the live request; hybrid fallback visible; scenes recoverable from History. **Human Mint E2E confirmation of these flows is still outstanding** (see `SMOKE-CHECKLIST.md`).

### Wave B — “Honest context & thrift”

**Goal:** What the UI says matches what the model saw; expensive defaults stop bleeding; export/STT honesty.

| Order | Items |
|-------|-------|
| B1 | **P1-01** chiclet inclusion set · **P1-02** slim styleSample · **P1-03** Feedback/Shrink/QE contextText · **P1-04** Suggest series format |
| B2 | **P1-05** Related Words thrift · **P1-20** Describe Replace demote (partial) · **P2-01** Expand/Brainstorm defaults · **P2-02** Brainstorm confirm/On |
| B3 | **P1-06** Quick Edit long-selection policy · **P1-14** PM cursor-expand math · **P1-13** Rewrite On: chip |
| B4 | **P1-07** Write Bible toggle · **P1-08** hybrid map gaps · **P1-19** batch failure toast |
| B5 | **P1-09–P1-10** Chat caps + allow-edits checklist + escape insert |
| B6 | **P1-11–P1-12** Analyze repair + chunk budget UX |
| B7 | **P1-15–P1-16** World Map Undo depth · Continuity excludeFromAi |
| B8 | **P1-17** export secrets warn + deleted images filter · **P1-18** diff deletions/window · **P1-20** full chapter tokens |

**Exit criteria:** Looked-at chips trustworthy on Write; Related Words is one cheap call; Chat allow-edits reviewable; Analyze repair doesn’t drop chunk text; export doesn’t fail on “Authorization denied” dialogue.

### Wave C — “Craft, binding, portability”

**Goal:** Completeness for Draft pipeline, Analyze noise, Visualize, STT offline story, archive completeness.

| Order | Items |
|-------|-------|
| C1 | **P2-04–P2-08** Feedback/Shrink/Promises/Analyze noise/map/Pass C |
| C2 | **P2-09–P2-10** scene–chapter binding + preflight + chapter continuity scope |
| C3 | **P2-11–P2-13** Bible chiclet keys · Visualize/portrait · plugins hybrid/chiclets |
| C4 | **P2-14–P2-15** Write multi-card continuity tighten · one-shot freeze |
| C5 | **P2-16–P2-19** STT offline honesty · recycle/series · import Untitled · chat threads |
| C6 | **P2-21–P2-24** docs HOW alignment · World Map mode polish · project zip series/draft/map |
| C7 | **P3-*** as capacity allows |

**Exit criteria:** Draft pipeline feels chapter-bound; re-analyze less noisy; Visualize bible-aware; export/import closer to full project world; docs match code.

---

## Appendix: index of feature audits + design docs

### Feature audits (Wave 1)

| File | Scope | Top residual themes |
|------|-------|---------------------|
| [`features/01-write.md`](features/01-write.md) | Write Auto/Guided/Tone Continue/Restyle; continuity; lookback | End-of-doc lookback; unlinked continuity; chiclet/slim style; pending tone |
| [`features/02-rewrite.md`](features/02-rewrite.md) | Rewrite presets, window, Replace, Preview, diff | **Window+full Replace**; silent truncate; integrity; On: chip |
| [`features/03-spark-describe-expand-brainstorm.md`](features/03-spark-describe-expand-brainstorm.md) | Describe/Expand/Brainstorm/Related Words | Related Words waste; Expand cost; Brainstorm confirm; stale gap claims |
| [`features/04-story-extras-continuity.md`](features/04-story-extras-continuity.md) | Sensory, Shrink, Quick Edit, Feedback, Continuity, Promises | **Sensory window+Replace**; Continuity Replace **PASS**; QE long selection |
| [`features/05-chat.md`](features/05-chat.md) | Chat bible, allow-edits, insert, threads | **Bible hash elision**; no cancel; unbounded storage |
| [`features/06-analyze.md`](features/06-analyze.md) | Pass A/B/C, proposals, merges | Trust solid; **all-chunk cost**; repair waste; proposal noise |
| [`features/07-draft-canvas-worldmap.md`](features/07-draft-canvas-worldmap.md) | Draft scenes/chapter, Canvas, World Map | Scenes no History re-apply; **World Map auto exception**; chapter binding |
| [`features/08-bible-visualize-plugins.md`](features/08-bible-visualize-plugins.md) | Bible format, series, Visualize, portraits, plugins | Chiclets; contextText call sites; Suggest series; plugin double-context **fixed** |
| [`features/09-ai-routing-history-shell.md`](features/09-ai-routing-history-shell.md) | canUseAi, hybrid, History apply, freeze, shell | Silent fallback; range apply; hybrid map gaps; status copy |
| [`features/10-stt-import-backend.md`](features/10-stt-import-backend.md) | STT, import/export, projects/series/recycle, secrets | Export false positives; deleted images; STT first-run network; series lifecycle |

### Design discussions (Wave 2)

| File | Scope | Key product leans |
|------|-------|-------------------|
| [`design/01-write-rewrite-design.md`](design/01-write-rewrite-design.md) | Write + Rewrite | Before-cursor lookback; window-range Replace; integrity; slim style always |
| [`design/02-spark-extras-design.md`](design/02-spark-extras-design.md) | Spark + story extras | Related Words thrift; Sensory P0 align; Expand/Brainstorm defaults; Continuity keep no-Replace |
| [`design/03-chat-analyze-design.md`](design/03-chat-analyze-design.md) | Chat + Analyze | Always inject Bible; cancel; checklist allow-edits; sample mode for huge Analyze |
| [`design/04-draft-bible-maps-design.md`](design/04-draft-bible-maps-design.md) | Draft, Bible, maps, Visualize, plugins | Keep World Map auto; History re-apply scenes; chiclet honesty; scene binding phased |
| [`design/05-routing-shell-io-design.md`](design/05-routing-shell-io-design.md) | Routing, shell, STT, export, durability | Visible hybrid fallback; status table; export warn not hard-fail; project zip gaps |

### Related north-star / how-it-works

| File | Role |
|------|------|
| [`docs/plans/HOW-IT-SHOULD-WORK.md`](../HOW-IT-SHOULD-WORK.md) | Intended product behavior |
| `HOW-IT-WORKS.md` | Current behavior + known quirks §24 |
| `docs/how-it-works/*` | Companion subsystem docs |
| [`docs/plans/deep-review/README.md`](README.md) | Workspace structure + severity rubric |

### Stale claims (do not re-open as open bugs)

| Prior claim | Current truth |
|-------------|---------------|
| Related Words drops `from`/`to` | **Fixed** — full ToolSource threaded |
| Selection Brainstorm floating dead | **Wired** |
| Describe max cards 4 / Brainstorm min 4 | **Fixed** — 1–5 / 1–6 |
| Spark always full unbounded Bible | **Largely fixed** — window + sparkBibleFormat |
| Continuity offers Replace | **False** — allowlist + tests **PASS** |
| World Map auto is accidental regression | **Intentional product exception** |
| Truncated Rewrite/Sensory Replace can wipe the unsent tail | **Fixed 2026-08-08** — window-range Replace + Partial badge (Rewrite/Expand/Tone Restyle/Sensory/Quick Edit) |
| History Replace falls back to live selection when no stored range | **Fixed 2026-08-08** — fail-closed Replace; blocks instead of guessing |
| Hybrid missing cloud key silently completes on Ollama | **Fixed 2026-08-08** — fails loud; add key or change map/mode |
| Chat drops Story Bible after turn 1 (“unchanged” hash elision) | **Fixed** — always injects full Bible every turn; hash is metrics-only |
| Write lookback is end-of-document, not before-cursor | **Fixed** — `windowWriteLookbackBeforeCursor` |
| Unlinked chapter injects all outline chapters as spoilers | **Fixed** — inject nothing when unlinked |
| Chat has no Cancel / hangs on a stuck local model | **Fixed** — `AbortController` + Cancel UI |
| Hybrid fallback is silent / no provider chip on cards | **Fixed** — `providerUsed`/fallback chip on every card |
| Generate Scenes has no History structured re-apply | **Fixed** — Apply/Replace/Append with Confirm |
| Status pill says “cloud fallback” for a healthy steady-state hybrid | **Fixed** — `Hybrid · Cloud ready`; “fallback” reserved for per-card chips |

---

*End of Master Report. Use Wave A/B/C tables with the engineer to sequence PRs; record product answers to §Product decisions in HOW-IT-SHOULD-WORK or TRACKER as they land.*
