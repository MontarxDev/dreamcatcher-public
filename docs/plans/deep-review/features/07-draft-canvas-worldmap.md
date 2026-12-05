# Feature audit 07 — First Draft / Scenes, Canvas, World Map AI

**Wave:** 1 (implementation audit)  
**Scope:** First Draft/Scenes · Canvas · World Map AI  
**North star:** `docs/plans/HOW-IT-SHOULD-WORK.md` (propose → review → apply; manuscript sacred)  
**How-it-works:** `HOW-IT-WORKS.md` §§15–17 · `docs/how-it-works/03-bible-analyze-draft-maps.md`  
**Severity rubric:** `docs/plans/deep-review/README.md`  
**Audit date:** 2026-08-02  
**Method:** Read-only code inspection + trust tests; no product changes.

---

## Executive summary

| Surface | Trust posture vs manuscript | Trust posture vs own structure | Overall |
|---------|----------------------------|--------------------------------|---------|
| **First Draft / Scenes** | Strong — full chapter is History-default; no Replace allowlist | Mostly strong — empty draft auto-fills; non-empty needs Replace/Append/Cancel | **Working / partial preflight** |
| **Canvas** | Strong — AI never writes manuscript or Bible silently | Strong — twist board apply explicit; outline Confirm-only | **Working** |
| **World Map AI** | N/A (no manuscript) | **Intentional exception** — default `aiApplyMode=auto` mutates map | **Working exception (documented)** |

**Hard trust findings:**

1. **World Map auto-apply is a known, product-locked exception** to the global “AI never auto-edits structure without review” rule (`HOW-IT-SHOULD-WORK` §4.6). Mitigations: History card always, session Undo, optional `history-only` mode, History Re-apply with Confirm. **Do not treat as a regression.**
2. **Draft Generate Scenes has no History re-apply path.** Cancel / dismiss leaves JSON only as a generic Insert card — structured scenes are stuck unless the user regenerates or reopens the ephemeral confirm dialog. **high** UX/trust gap.
3. **Empty draft auto-fill** (Generate Scenes + Quick Start) mutates `draftStore` without a modal. Documented as fill-empty OK in `HOW-IT-WORKS` and tests; slightly looser than §5.2 “proposal + merge UI always,” but consistent with fill-empty Bible patterns.
4. **Full Chapter `alsoCreateDocument`** writes a **new** document body without a second confirm naming the doc. Allowed as explicit labeled exception for “create document” tools (`HOW-IT-SHOULD-WORK` §0, §5.4 / Q2). Does **not** overwrite existing chapters.

---

## Shared source map

| Concern | Path |
|---------|------|
| Draft store | `/home/davis/Documents/DreamCatcher/src/stores/draftStore.ts` |
| Draft UI | `/home/davis/Documents/DreamCatcher/src/components/tools/draft/DraftPanel.tsx` |
| Story tools (scenes, chapter, twist, outline entry) | `/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts` |
| Outline writeback (Bible) | `/home/davis/Documents/DreamCatcher/src/domain/tools/outlineWriteback.ts` |
| Chapter continuity | `/home/davis/Documents/DreamCatcher/src/domain/tools/assembleChapterContinuity.ts` |
| Canvas store | `/home/davis/Documents/DreamCatcher/src/stores/canvasStore.ts` |
| Canvas UI | `/home/davis/Documents/DreamCatcher/src/components/canvas/CanvasBoard.tsx` |
| World Map types / apply mode | `/home/davis/Documents/DreamCatcher/src/domain/worldmap/types.ts` |
| World Map store | `/home/davis/Documents/DreamCatcher/src/stores/worldMapStore.ts` |
| World Map AI runner | `/home/davis/Documents/DreamCatcher/src/domain/worldmap/runWorldMapAi.ts` |
| World Map parse/apply | `/home/davis/Documents/DreamCatcher/src/domain/worldmap/parseWorldMapAi.ts` |
| World Map layout | `/home/davis/Documents/DreamCatcher/src/domain/worldmap/layout.ts` |
| World Map UI | `/home/davis/Documents/DreamCatcher/src/components/worldmap/WorldMapPanel.tsx` |
| History apply policies | `/home/davis/Documents/DreamCatcher/src/domain/history/historyApply.ts` |
| History card actions | `/home/davis/Documents/DreamCatcher/src/components/sidebar-right/HistoryCardView.tsx` |
| Analyze → Draft merge | `/home/davis/Documents/DreamCatcher/src/domain/analyze/mergeDraftProposal.ts` |
| Fill First Chapter entry | `/home/davis/Documents/DreamCatcher/src/components/bible/BibleModal.tsx` |
| Trust tests | `draftScenesTrust.test.ts`, `draftPreflight.test.ts`, `outlineWriteback.test.ts`, `runWorldMapAi.test.ts`, `DraftPanel.test.tsx` |

---

# A. First Draft / Scenes

## A.1 Intended behavior (contract)

From `HOW-IT-SHOULD-WORK` §5 and `HOW-IT-WORKS` §15:

```
Outline chapter summary
  → Generate Scenes (AI propose → editable scene list)
    → Bible detection / Quick Fix / Estimate
      → Generate Full Chapter (History + optional new document)
```

Trust:

| Action | Expected |
|--------|----------|
| Generate Scenes | History always; empty draft may fill; non-empty → Replace / Append / Cancel |
| Full Chapter | History card `Draft • Full Chapter`; opt-in new doc; never overwrite open chapter without confirm |
| Quick Start | Bible seeds → draft list (confirm if non-empty) |
| Manuscript | Sacred — `draft` not on Replace allowlist |

## A.2 Data model (`draftStore`)

```ts
// ProjectDraft
scenes: DraftScene[]  // id, title, pov, tense, location, beat
extraInstructions: string
proseMode: ProseModeId
// UI: panelOpen, tab: scenes | generate | settings
// Persist: byProject only (localStorage dreamcatcher.draft)
```

**Findings:**

| ID | Severity | Finding |
|----|----------|---------|
| D-MODEL-1 | **medium** | Scenes are **project-scoped only**, not bound to outline chapter / document. Generating scenes for chapter B overwrites or merges into the same list used for chapter A. Spec §7.2 “scenes bound to this outline chapter” **not implemented**. |
| D-MODEL-2 | **low** | No per-scene notes field (spec §5.1 optional notes). |
| D-MODEL-3 | **low** | Settings tab does not expose default POV/tense for new scenes (spec §5.5); tense defaults hardcode `"Past"` in `addScene`. |
| D-MODEL-4 | **low** | `removeScene` still hard-deletes; UI correctly uses Recycling Bin soft-delete. Dead/hard path remains for other callers. |

## A.3 Generate Scenes — runner

**Entry:** `generateScenesFromOutline` in `runStoryTools.ts`.

| Step | Implementation |
|------|----------------|
| Project gate | Throws `"Open a project first."` |
| Outline context | `planGenerateScenesOutlineContext`: selected/`first` outline chapter **or** synopsis+beats |
| Prompt | 3–6 ordered scenes; JSON only; temp **0.55**, maxTokens **900** |
| Bible | `useBible: true` |
| History label | `Draft • Generate Scenes` or `… • {chapter.title}` |
| Parse | `parseDraftScenesFromContent` — pure; empty on garbage |
| Apply gate | `resolveSceneApplyMode`: empty → `replace`; non-empty + auto → `needs-confirm`; explicit replace/append after UI confirm |

```ts
// Trust core (runStoryTools)
if (resolved === "needs-confirm") {
  return { applied: false, needsConfirm: true, applyMode: null, scenes, cardId };
}
applyProposedDraftScenes(projectId, scenes, resolved);
```

**Tests:** `draftScenesTrust.test.ts` covers empty auto-fill, non-empty non-mutate, explicit append/replace, unparseable content, chapter-labeled History. `draftPreflight.test.ts` covers estimate, parse, chapter picker planner, seed plan.

### Findings — Generate Scenes

| ID | Severity | Finding |
|----|----------|---------|
| D-SCENES-1 | — | **Working:** Non-empty draft never silently replaced under `applyMode: "auto"`. |
| D-SCENES-2 | — | **Working:** History card always created via `runGeneration` before apply decision. |
| D-SCENES-3 | **high** | **No History structured re-apply.** `HistoryCardView` has no detector for `tool === "draft"` Generate Scenes cards. Actions fall through to generic **Insert** (dumps JSON into manuscript). Cancel confirm / close panel → no second chance without re-run. Spec mental model is History-as-inbox; this path is half-implemented. |
| D-SCENES-4 | **medium** | Spec §5.2 merge UI includes **Review** as third path; UI is only Replace all / Append / Cancel. No scene-by-scene checkbox review. |
| D-SCENES-5 | **low** | Empty-draft auto-apply mutates structure without modal. Matches `HOW-IT-WORKS` trust table; conflicts slightly with absolute reading of §4.6. Treat as **accepted fill-empty**, document in product copy if needed. |
| D-SCENES-6 | **low** | Pending confirm state is React `useState` in panel — lost on close/remount; only History content remains (unstructured). Amplifies D-SCENES-3. |
| D-SCENES-7 | — | **Working:** Chapter picker → `chapterId` → prompt POV/tense defaults; panel tests pass. |

## A.4 Quick Start / Quick Fix / Fill First Chapter

| Path | Behavior | Trust |
|------|----------|-------|
| Draft **Quick Start from Bible** | `buildQuickStartScenesFromBible` (max 5, triple fallback) → `planDraftSceneSeedApply` → confirm if non-empty | Same Replace/Append/Cancel dialog |
| **Quick Fix empty fields** | Fills empty POV/location/tense from protag + first location; mutates draft immediately | Local structure edit (user click); no AI |
| Bible **Fill First Chapter** | Seed (no max cap) → confirm replace if non-empty → `applyProposedDraftScenes` → `generateFullChapter()` History-only | Confirm before replace; chapter generation respects Q2 |

### Findings

| ID | Severity | Finding |
|----|----------|---------|
| D-SEED-1 | — | **Working:** Non-empty Quick Start confirms; empty fills. Tests in `draftPreflight` + `DraftPanel.test`. |
| D-SEED-2 | **medium** | Fill First Chapter confirm is **Replace-only** (no Append). Copy is honest. OK but inconsistent with Generate Scenes dual mode. |
| D-SEED-3 | — | Quick Fix does not invent new scenes; only fills blanks — appropriate. |
| D-SEED-4 | **low** | Quick Fix tense fill uses `"Past"`; no Bible tense source. |

## A.5 Preflight before Generate Chapter (spec §5.3)

| Spec check | Implementation | Status |
|------------|----------------|--------|
| ≥1 scene | Button disabled + runner throws | **Working** |
| AI ready | `canUseAi` + offline amber copy | **Working** |
| Bible detection (missing cast/places chips) | **Absent** | **Missing** |
| Quick Fix | Present on Generate tab | **Working** |
| Estimate words | `estimateChapterWords` = `min(6000, scenes×700 + min(800, extra/4))` shown as `~N words` | **Partial** |
| Duration / Local-vs-Cloud hint | **Absent** | **Missing** |

### Findings

| ID | Severity | Finding |
|----|----------|---------|
| D-PRE-1 | **medium** | Spec gap map still true: no Bible detection UI for names in scenes missing from Bible. |
| D-PRE-2 | **low** | Estimate formula uses 700/scene vs §5.3 “~800–1200”; UI has no time/provider hint. Functional but not parity-complete. |
| D-PRE-3 | **low** | Extra instructions + prose mode live on Generate tab; Settings tab is tips-only (spec §5.5 wants settings there). |

## A.6 Generate Full Chapter

**Entry:** `generateFullChapter({ alsoCreateDocument? })`.

| Step | Implementation |
|------|----------------|
| Gate | ≥1 scene; open project |
| Prompt | Ordered scenes + prose mode + extras + **Chapter Continuity** + Bible |
| Continuity | `assembleChapterContinuity({ activeDocId: null, … })` → all linked prior outline docs as prior (when links exist) |
| Gen params | temp **0.75**, maxTokens **2800**, label `Draft • Full Chapter` |
| Default | History only |
| Opt-in doc | `createDocument` + HTML body write to **new** doc |

### Findings

| ID | Severity | Finding |
|----|----------|---------|
| D-CH-1 | — | **Working:** Default never calls `createDocument` (trust tests). |
| D-CH-2 | — | **Working:** Empty generation + `alsoCreateDocument` skips doc create. |
| D-CH-3 | — | **Working:** `draft` not on `HISTORY_REPLACE_ALLOWLIST` — Insert only for prose. |
| D-CH-4 | **high** (quality) / not trust | **maxTokens 2800** vs estimate up to **6000** words. Long multi-scene chapters will truncate mid-prose. Token waste not the issue — **under-budget** is. |
| D-CH-5 | **medium** | Continuity uses `activeDocId: null` always → “all linked priors.” Not scoped to “prior to the chapter being drafted.” Acceptable interim; wrong when drafting middle chapter with later docs already linked. |
| D-CH-6 | **medium** | New document is never linked to outline chapter (`documentId` on `outlineChapters`). Spec §5.4 / §7 Start Chapter linkage **missing**. |
| D-CH-7 | **low** | No confirm dialog naming the new document before create (checkbox is the only consent). Spec §5.4 “never overwrite without confirm” is satisfied (new only); naming confirm would be polish. |
| D-CH-8 | **question** | Spec §5.4 once read as always creating a doc; Q2 product lock is History-default. Implementation matches `HOW-IT-WORKS` / tests, not older “always new doc” reading of §5.4. Prefer keeping Q2. |

## A.7 Draft UI (`DraftPanel`)

Tabs: Scenes · Generate Chapter · Settings.

| Area | Status |
|------|--------|
| Add / reorder / soft-delete scenes | Working |
| Empty state copy | Working |
| Offline banner on Generate | Working |
| Prose mode honesty labels | Working (backend descriptor) |
| Also create chapter document checkbox | Working (off by default) |
| Confirm dialog for AI/Bible seed apply | Working |
| Closing panel mid-confirm | Drops pending apply (D-SCENES-6) |

## A.8 Analyze → Draft

`mergeDraftProposal`: empty draft → replace from selected rows; non-empty → upsert by title match + append new; extras fill/append. Only after Analyze Review apply — **trust gold standard path**.

| ID | Severity | Finding |
|----|----------|---------|
| D-AN-1 | — | Non-destructive merge (no silent full wipe of non-empty draft). |
| D-AN-2 | **low** | Analyze can still reshape draft list without Draft-panel Confirm; Review modal is the consent surface — OK. |

## A.9 Draft trust scorecard

| Rule | Status |
|------|--------|
| Manuscript sacred (no silent body write) | **Pass** (opt-in new doc only) |
| History inbox for AI text | **Pass** |
| Non-empty scenes not silent-replaced | **Pass** |
| Empty scenes auto-fill | **Accepted exception** (documented) |
| History re-apply for scenes | **Fail** (D-SCENES-3) |
| Offline honest | **Pass** |
| Chapter/outline binding | **Fail / partial** (D-MODEL-1, D-CH-6) |
| Full preflight (Bible detect + estimate+provider) | **Partial** |

---

# B. Canvas

## B.1 Intended behavior

From `HOW-IT-SHOULD-WORK` §10.2, `HOW-IT-WORKS` §16, how-it-works companion:

| Action | AI? | Apply |
|--------|-----|--------|
| Free cards (character/beat/theme/note/image) | no | drag/edit |
| Double-click body | no | insert into editor (user content) |
| Generate Twist | yes | History → **Apply to board** (beat card) |
| Generate Outline | yes | History → **Confirm** → `plot.outlineChapters` |

**Never silent Bible write.** Manuscript only via user Insert / double-click of card body.

## B.2 Data model (`canvasStore`)

```ts
CanvasCard: { id, kind, title, body, x, y }
// kinds: character | beat | theme | note | image
// Persist: byProject (dreamcatcher.canvas)
```

Soft-delete via recycle store. No card-level versioning / AI undo stack (unlike World Map).

### Findings

| ID | Severity | Finding |
|----|----------|---------|
| C-MODEL-1 | **low** | No template picker (Hero’s Journey etc.) — empty board is blank; add buttons only. Spec empty-state target incomplete. |
| C-MODEL-2 | **low** | Image kind is a text card, not Image Repo binding. |
| C-MODEL-3 | — | `EMPTY_CANVAS_CARDS` stable selector — re-render correctness good. |

## B.3 Generate Twist

**Runner:** `generateCanvasTwist` — History only (`tool: "canvas"`, label `Canvas • Twist`, temp 0.95, maxTokens 400, Bible on). Board summary truncated to 2000 chars.

**Apply:** `applyCanvasTwistToBoard` → `addCard(..., "beat", { title: "Twist", body: slice 500 })` from History **Apply to board**.

Detection: `isCanvasTwistCard` = tool canvas + `/twist/i` label.

### Findings

| ID | Severity | Finding |
|----|----------|---------|
| C-TWIST-1 | — | **Working:** No board mutate in runner; explicit History action. |
| C-TWIST-2 | **low** | Apply has **no Confirm** dialog (unlike outline/worldmap re-apply). Acceptable — single add, reversible via soft-delete; still an immediate structure write on click. |
| C-TWIST-3 | **low** | Body hard-capped at 500 chars on apply; longer History text silently truncated. |
| C-TWIST-4 | — | Replace allowlist closed for `canvas` — cannot Replace manuscript from twist card. |
| C-TWIST-5 | **low** | UI toast missing on successful twist generation (errors only); user must notice History. |

## B.4 Generate Outline → Bible writeback

**Runner:** `generateOutlineFromCanvas`.

| Step | Implementation |
|------|----------------|
| Cards | Sorted y,x; neighbors within **280px** annotated as “near” |
| Prompt | JSON `chapters` 4–12; temp 0.7; maxTokens 1200 |
| Apply in runner | **Never** — always `applied: false`; `planOutlineChapterApply` forces needsConfirm |
| History actions | **Apply to outline** (replace + Confirm) · **Append to outline** (if existing count > 0 + Confirm) |
| Parse | JSON or numbered-list fallback (`outlineWriteback.ts`) |
| Merge | Replace drops old rows (incl. `documentId` links) — Confirm copy **warns** |

```ts
// outlineWriteback — NEVER silent
// auto → always needs-confirm when proposals exist (even empty outline)
```

### Findings

| ID | Severity | Finding |
|----|----------|---------|
| C-OUT-1 | — | **Trust gold:** stricter than Draft empty-fill — empty outline still needs Confirm. |
| C-OUT-2 | — | **Working:** Runner unit tests assert Bible untouched after generate. |
| C-OUT-3 | — | Confirm copy warns replace clears linked document ids. |
| C-OUT-4 | **medium** | Replace outline **orphans document links** by design; no auto-relink / merge-by-title. User must re-link in Bible Plot. |
| C-OUT-5 | **low** | Nearby distance fixed at 280px; no UI explanation beyond aside copy. |
| C-OUT-6 | **low** | Outline button disabled when `cards.length === 0`; twist allowed on empty board (invents from Bible). Intentional. |

## B.5 Canvas board UX

| Behavior | Status |
|----------|--------|
| Drag cards | Working (pointer capture) |
| Edit title / body | Working (✎ + VoiceTextarea) |
| Soft-delete | Confirm + recycle |
| Double-click → `insertIntoEditor(body)` | Working — **user-initiated** manuscript insert of **user-authored** board text |
| AI gating on Twist/Outline | `canUseAi` + busy disable |
| Offline | Buttons disabled; no amber banner (rely on disabled state) |

### Findings

| ID | Severity | Finding |
|----|----------|---------|
| C-UX-1 | **low** | Double-click insert has no Confirm — correct for user content; can surprise if card body was AI-applied twist (still explicit prior apply). |
| C-UX-2 | **low** | No offline amber CTA on Canvas (Draft Generate has copy). Progressive-disclosure gap. |
| C-UX-3 | **medium** | No zoom/pan/minimap; absolute coords only — large boards painful. Product polish not trust. |
| C-UX-4 | **low** | Soft-delete only; no multi-select bulk ops. |

## B.6 Analyze → Canvas

Proposal apply merges cards by title+kind (Analyze review). Same propose→review→apply loop. Not auto mid-run.

## B.7 Canvas trust scorecard

| Rule | Status |
|------|--------|
| Manuscript sacred | **Pass** |
| Bible outline never silent | **Pass** (Confirm always) |
| Twist → board only on explicit action | **Pass** |
| History inbox | **Pass** |
| Offline honest | **Partial** (disabled only) |
| Templates / empty delight | **Partial** |

---

# C. World Map AI

## C.1 Intended behavior & **known trust exception**

From `HOW-IT-WORKS` §1 trust table, §17, §24 known quirks, and types:

```
World Map AI default: auto-mutate board + History + session Undo
Optional: aiApplyMode = "history-only" → History until Re-apply
```

`HOW-IT-SHOULD-WORK` §4.6 lists “Auto-edit … World Map without review apply” as forbidden. **Product has consciously carved an exception**, documented in:

- `HOW-IT-WORKS.md` (trust table + quirks #4)
- `docs/how-it-works/03-bible-analyze-draft-maps.md`
- `WorldMapAiApplyMode` comments
- Premium polish reports (“default auto-apply intentional”)

**Audit stance:** Flag hard as **exception**, not as accidental trust break. Prefer keeping default; ensure mitigations stay strong. Requiring Confirm on every Arrange would be a product decision (severity **question**), not a bug fix.

## C.2 Data model

```ts
ProjectWorldMap: nodes[], edges[], viewport, background*, journeys[], showJourney, activeJourneyId
WorldMapEdge: kind road|sea|portal|other + label (how)
WorldMapAiApplyMode: "auto" | "history-only"   // global persisted preference
lastAiSnapshotByProject: session-only, single level
```

Canvas size used in prompts: `WORLD_MAP_CANVAS` (layout module; companion docs say 2400×1600).

### Findings

| ID | Severity | Finding |
|----|----------|---------|
| W-MODEL-1 | **medium** | `aiApplyMode` is **global**, not per-project. Switching projects inherits last preference. |
| W-MODEL-2 | **medium** | Undo is **one snapshot deep**, session-only (not persisted). Second AI apply overwrites snapshot; reload loses Undo. |
| W-MODEL-3 | — | Edges `kind=other` without `how` dropped at parse (`edgesDroppedNoHow`) — quality + honesty good. |
| W-MODEL-4 | **low** | Road/sea/portal missing how get **default phrases** (`overland travel`, etc.) — softer than prompt “MUST include how”; prevents empty labels. |

## C.3 AI commands

| Command | Function | Bible | min locations |
|---------|----------|-------|---------------|
| Arrange & connect | `arrangeAndConnectWorldMap` | slim 500w + location excludes | ≥1 |
| Suggest layout | `suggestWorldMapLayout` | none (`useBible: false`) | ≥1 |
| Suggest journey | `suggestWorldMapJourney` | slim 600w + excludes | ≥2 |

Shared:

- System: JSON-only world-map layout assistant; edges require kind+how
- History labels distinguish applied vs suggestion by mode
- `finishWorldMapAiApply(projectId, result, mode)` centralizes mutate vs history-only
- `reapplyWorldMapAiContent` **always** forces `mode: "auto"` (explicit user action) after History Confirm

### Apply mode behavior (verified by tests)

| Mode | Mutate map | Snapshot | Toast |
|------|------------|----------|-------|
| `auto` + usable | yes | `pushAiSnapshot` | success + Undo action |
| `auto` + unusable | no | no | error |
| `history-only` + usable | no | no | “Re-apply from History…” |
| `history-only` + unusable | no | no | info |

## C.4 UI (`WorldMapPanel`)

- React Flow place graph; Sync from Bible; journeys; background image
- AI section: Arrange / Layout / Journey + apply mode select + **Undo last AI map**
- Copy explains auto vs history-only
- Offline: AI buttons disabled via `canUseAi`

### Findings

| ID | Severity | Finding |
|----|----------|---------|
| W-UI-1 | — | **Working:** Mode control + Undo + explanatory copy. |
| W-UI-2 | **low** | Empty map empty-state invites Sync / Add place (spec §10.2) — good. |
| W-UI-3 | **low** | Manual pin moves / connects / Bible location edits are immediate (non-AI) — expected. |
| W-UI-4 | **medium** | Auto-apply has **no pre-flight Confirm** even when map already has dense edges (will merge/move). Only post-hoc Undo. For power users OK; for trust purists, dense-map confirm is missing. |
| W-UI-5 | **low** | `applyJourneyFromNames` (prose journey path) always mutates via `applyToStore` — only reachable after History Confirm. OK. |

## C.5 History re-apply path

For `tool === "worldmap"` complete cards:

- **Re-apply to map** (if JSON extractable) — Confirm → `reapplyWorldMapAiContent` → forced auto
- **Apply journey** — JSON path same reapply; else `parseJourneyFromText` → `applyJourneyFromNames` after Confirm

### Findings

| ID | Severity | Finding |
|----|----------|---------|
| W-HIST-1 | — | **Working:** history-only mode is completable from History. |
| W-HIST-2 | **low** | Re-apply Confirm always shown even if user just generated under history-only expecting one-click apply — extra friction, trust-safe. |
| W-HIST-3 | **low** | Generic Insert still available on worldmap cards (could dump JSON into manuscript). Same class of issue as draft scenes; less harmful. |

## C.6 Sync / structure integrity

- `syncFromBible` places missing locations on ring; does not invent Bible rows
- `prune` drops orphan nodes/edges vs current locations
- AI may only use names from allowed list (parse skips unknowns into `skipped`)

| ID | Severity | Finding |
|----|----------|---------|
| W-SYNC-1 | — | Non-AI Sync is user action; not a trust violation. |
| W-SYNC-2 | **low** | AI cannot invent places — good; placeholder locations only via Analyze world map proposal path. |

## C.7 Analyze → World Map

Review-apply may add edges/journeys / location placeholders. Propose→review→apply — **not** mid-run auto. Distinct from World Map AI tool’s auto mode.

## C.8 World Map trust scorecard

| Rule | Status |
|------|--------|
| Manuscript sacred | **Pass** (no manuscript path) |
| Structure auto-mutate | **Intentional fail of pure trust loop** under `auto` |
| History always written | **Pass** |
| Session Undo | **Pass** (shallow) |
| Opt-out history-only | **Pass** |
| Re-apply explicit | **Pass** |
| Documented exception | **Pass** (`HOW-IT-WORKS`) |
| Align with §4.6 absolute text | **Documented deviation** — product lock |

---

# D. Cross-cutting trust matrix

| Mutation target | Draft scenes AI | Draft full chapter | Canvas twist | Canvas outline | World Map AI auto | World Map history-only |
|-----------------|-----------------|--------------------|--------------|----------------|-------------------|------------------------|
| Manuscript body | No | Only opt-in **new** doc | No | No | No | No |
| Draft scenes list | Empty auto / else confirm | No | No | No | No | No |
| Bible outline | No | No | No | Confirm only | No | No |
| Canvas board | No | No | History Apply | No | No | No |
| World map graph | No | No | No | No | **Yes (default)** | No until Re-apply |
| History card | Always | Always | Always | Always | Always | Always |

`HISTORY_REPLACE_ALLOWLIST` explicitly excludes `draft`, `canvas`, `worldmap` — **Pass**.

---

# E. Gaps vs HOW-IT-SHOULD-WORK (feature-local)

| Spec item | Status | Severity |
|-----------|--------|----------|
| §5 Draft pipeline end-to-end | Partial (no Bible detection; weak chapter binding) | medium |
| §5.2 Generate Scenes merge UI | Partial (no Review; no History re-apply) | high for re-apply |
| §5.3 Preflight estimate + provider | Partial | low–medium |
| §5.4 Full chapter + new doc | Q2 History-default (intentional) | question / accepted |
| §5.5 Draft settings defaults | Partial | low |
| §7 Outline ↔ scenes ↔ docs | Partial (picker for generate; no scene binding; weak doc link on generate) | medium–high |
| §4.6 No auto-edit structure | Draft empty-fill + **World Map auto** exceptions | critical-as-exception only for map |
| §10.2 Canvas templates | Missing | low |
| §10.2 World Map empty | Working | — |
| Analyze never auto after import | Out of scope here; map AI separate | — |

---

# F. Prioritized findings (this group only)

## Critical

| ID | Finding | Notes |
|----|---------|-------|
| W-EXC | **World Map default auto-apply** | Known product exception. Mitigations required to stay: History + Undo + history-only mode + tests. **Do not “fix” by forcing confirm on auto without product decision.** |

## High

| ID | Finding | Suggested direction (audit only) |
|----|---------|----------------------------------|
| D-SCENES-3 | No History re-apply for Generate Scenes | Mirror outline/twist: detect draft scenes cards → Apply/Append/Replace with Confirm |
| D-CH-4 | maxTokens 2800 vs multi-scene estimates | Raise budget or stream multi-pass; or cap estimate to model budget honesty |

## Medium

| ID | Finding |
|----|---------|
| D-MODEL-1 | Project-global scene list not per-chapter |
| D-CH-5 / D-CH-6 | Continuity + new doc not linked to outline chapter |
| D-PRE-1 | No Bible detection chips |
| D-SCENES-4 | No per-scene Review apply |
| C-OUT-4 | Outline replace clears document links |
| W-MODEL-1 | Global aiApplyMode |
| W-MODEL-2 | Single session Undo |
| W-UI-4 | No dense-map pre-confirm under auto |

## Low

| ID | Finding |
|----|---------|
| D-MODEL-2/3, D-PRE-2/3, D-SEED-4 | Notes, default POV, estimate formula, settings tab |
| C-MODEL-1/2, C-TWIST-2/3/5, C-UX-* | Templates, twist confirm/cap, offline banner, board pan |
| W-MODEL-4, W-HIST-*, W-UI-* | Default how phrases, Insert JSON, polish |

## Questions (product)

| ID | Question |
|----|----------|
| Q-WM-1 | Should World Map stay auto-default forever, or shift default to history-only for new installs while keeping auto available? |
| Q-DF-1 | Keep empty-draft auto-fill for Generate Scenes, or always show Apply dialog? |
| Q-DF-2 | Keep Q2 History-default full chapter vs always create document? |
| Q-DF-3 | When do we bind draft scenes to outline chapter ids? |

---

# G. Test coverage (present vs missing)

| Area | Coverage | Gaps |
|------|----------|------|
| Scene apply gates | Strong (`draftScenesTrust`, `draftPreflight`) | No History-card re-apply tests (feature missing) |
| Full chapter Q2 | Strong | No integration maxTokens/length honesty test |
| Outline writeback | Strong (`outlineWriteback.test`) | UI History Confirm path not e2e |
| DraftPanel chapter picker / confirm | Strong (`DraftPanel.test.tsx`) | Quick Fix UI thin |
| World Map apply modes | Strong (`runWorldMapAi.test`) | End-to-end arrange parse+store less covered in that file |
| Canvas twist apply | Partial (historyApply card detectors) | No applyCanvasTwistToBoard unit test file found |
| Soft-delete draft/canvas | Manual UI paths | — |

---

# H. Verdict by feature

### First Draft / Scenes — **partial / trust-core OK**

Core propose/confirm for non-empty scenes and History-default full chapter are solid and tested. Biggest trust/UX hole is **orphan Generate Scenes History cards without structured re-apply**. Product completeness holes: chapter-bound scenes, Bible detection, document linkage, chapter length budget.

### Canvas — **working / trust-strong**

Outline Confirm-only is exemplary. Twist is History-then-apply. Gaps are delight (templates) and polish, not silent mutation.

### World Map AI — **working intentional exception**

Default auto-apply is **explicit product lock** with real mitigations. Flag in every audit as trust-model exception. Optional history-only is the pure trust loop path. Harden Undo depth / per-project mode if deepening trust without killing convenience.

---

# I. File checklist (audited)

- [x] `src/stores/draftStore.ts`
- [x] `src/components/tools/draft/DraftPanel.tsx` (+ tests)
- [x] `src/domain/tools/runStoryTools.ts` (scenes, full chapter, twist, outline entry)
- [x] `src/domain/tools/outlineWriteback.ts` (+ tests)
- [x] `src/domain/tools/assembleChapterContinuity.ts`
- [x] `src/domain/tools/draftScenesTrust.test.ts`, `draftPreflight.test.ts`
- [x] `src/stores/canvasStore.ts`
- [x] `src/components/canvas/CanvasBoard.tsx`
- [x] `src/domain/history/historyApply.ts` (+ twist/outline detectors)
- [x] `src/components/sidebar-right/HistoryCardView.tsx` (apply actions)
- [x] `src/domain/worldmap/types.ts`, `runWorldMapAi.ts`, `parseWorldMapAi.ts`, `layout.ts`
- [x] `src/stores/worldMapStore.ts`
- [x] `src/components/worldmap/WorldMapPanel.tsx`
- [x] `src/domain/worldmap/runWorldMapAi.test.ts`
- [x] `src/domain/analyze/mergeDraftProposal.ts` (touchpoint)
- [x] `src/components/bible/BibleModal.tsx` Fill First Chapter (touchpoint)
- [x] Specs: `HOW-IT-SHOULD-WORK.md` §§1,4.6,5,7,10; `HOW-IT-WORKS.md` §§1,15–17,24

---

*End of Wave 1 audit 07. No code changes made.*
