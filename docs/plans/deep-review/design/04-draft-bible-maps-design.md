# Design discussion 04 — Draft · Bible · Maps · Visualize · Plugins

**Wave:** 2 (product + engineering design)  
**Date:** 2026-08-02  
**North star:** [`docs/plans/HOW-IT-SHOULD-WORK.md`](../../HOW-IT-SHOULD-WORK.md)  
**Audits:**  
- [`features/07-draft-canvas-worldmap.md`](../features/07-draft-canvas-worldmap.md)  
- [`features/08-bible-visualize-plugins.md`](../features/08-bible-visualize-plugins.md)  

**Scope:** Discuss—do not implement—whether current behavior matches intent, what to change, and what needs a product lock.  
**Out of scope:** Code, schema migrations, TRACKER edits (except notes for later Wave 3 synthesis).

---

## 0. Framing

These surfaces sit at the intersection of three product promises:

1. **Manuscript is sacred** — Intent → Propose → Review → Apply; never silent prose mutation.  
2. **Story structure is opt-in bookkeeping** — Bible, Draft, Canvas, World Map exist to reduce cognitive load, not to create a second “source of truth” the writer must babysit.  
3. **AI context is honest** — “Looked at” chiclets and prompt injection must tell the same story; offline / image gates must not lie.

Draft and World Map stretch (2). Bible chiclets and call-site gating stretch (3). Visualize and Plugins are the image and template edges of the same trust loop.

| Surface | Trust vs manuscript | Trust vs structure | Context honesty |
|---------|---------------------|--------------------|-----------------|
| Draft / Scenes | Strong | Partial (empty fill; no History re-apply) | Full bible dump; no mention-gate |
| Canvas | Strong | Strong (Confirm / explicit Apply) | Full bible; no mention-gate |
| World Map AI | N/A | **Intentional auto exception** | Slim + excludes (good) |
| Bible inject / chiclets | N/A | N/A | **Chiclets ≠ inject set** |
| Feedback / Shrink / Quick Edit | Strong (no Replace) | N/A | **Missing contextText** |
| Visualize / portraits | N/A (images) | N/A | Stub bible; empty chiclets |
| Plugins | Strong (no Replace) | N/A | Embed correct; chiclets empty |

---

## 1. World Map auto-apply exception — keep or change?

### 1.1 What exists

Default `aiApplyMode = "auto"`: Arrange / Layout / Journey mutates the map graph immediately, always writes a History card, pushes a **single session Undo** snapshot, and exposes optional `history-only` (History until Re-apply with Confirm).

This is a **product-locked exception** to north-star §4.6 (“never auto-edit … World Map without review apply”), documented in HOW-IT-WORKS, feature polish marathon, TRACKER, and audit 07 (W-EXC). Mitigations are real and tested.

### 1.2 Why the exception was made (product logic)

World Map is **not manuscript**. It is a spatial whiteboard:

- Dense layout iteration (“nudge the graph until the journey looks right”) is painful if every run is Confirm → Re-apply.  
- Undo after apply is closer to canvas-tool affordances than to Rewrite cards.  
- Manuscript-adjacent surfaces (Draft scenes non-empty, Canvas outline) correctly stay Confirm-heavy because they write Bible or chapter-planning data writers treat as long-lived.

The pure trust loop still exists as an **opt-in** (`history-only`). Default favors delight over purism.

### 1.3 Where the exception is weak

| Gap | Risk | Design take |
|-----|------|-------------|
| One-level session Undo only | Second AI run or reload loses recovery | Prefer multi-level or persist last snapshot per project |
| Global (not per-project) mode | Preference bleeds across books | Per-project or “remember last mode” is cleaner |
| No dense-map pre-confirm under auto | Surprise merge when map already rich | Optional confirm when `edges.length ≥ N` or nodes moved far |
| Re-apply always Confirm even after history-only gen | Extra click for trust purists | Acceptable friction; keep |
| Generic Insert still dumps JSON into editor | Footgun, low harm | Hide Insert for `worldmap` cards or relabel “Copy JSON” |

### 1.4 Options

| Option | Description | Pros | Cons | Recommendation |
|--------|-------------|------|------|----------------|
| **A. Keep auto default** | Status quo + harden mitigations | Matches user-requested lock; best for layout iteration | §4.6 absolute text stays a documented deviation | **Preferred** |
| **B. Flip default to history-only** | New installs / reset → history-only; auto still available | Closer to global trust story | Slows primary “arrange my map” path; confuses power users who already rely on auto | Only if support/confusion shows auto surprises dominate |
| **C. Remove auto** | Always History → Re-apply | Single mental model | Kills the reason the exception exists | **Reject** without strong user evidence |
| **D. Smart auto** | Auto only when map empty / sparse; Confirm when dense | Best of both | Mode logic hard to explain; edge cases | Consider later as polish on A |

### 1.5 Design stance

**Keep Option A.** Do not treat World Map auto-apply as a regression to “fix” by forcing Confirm on every run.

**Harden A before celebrating:**

1. **P1** — Multi-step Undo stack (e.g. last 3 AI snapshots) and/or persist last snapshot per project.  
2. **P2** — `aiApplyMode` per project (or explicit “default for new projects”).  
3. **P2** — Optional “Confirm when map already has connections” toggle (off by default to preserve flow).  
4. **P3** — Soften Insert on worldmap History cards.  
5. **Docs** — Keep §4.6 exception callout in north star gap map / HOW-IT-WORKS so future audits do not re-litigate.

**Product questions**

| ID | Question | Suggested default |
|----|----------|-------------------|
| **Q-WM-1** | Stay auto-default forever, or flip new installs to history-only while keeping auto available? | Stay auto-default; measure surprise later |
| **Q-WM-2** | Should Undo survive reload (persist one snapshot)? | Yes if cheap; session-only is OK for v1 polish bar |
| **Q-WM-3** | Dense-map confirm under auto? | Optional toggle, not forced |

**Priority:** Exception itself is **not a P0 bug**. Mitigation hardening is **P1–P2**.

---

## 2. Generate Scenes re-apply gap

### 2.1 The hole

Generate Scenes correctly:

- Always creates History (`Draft • Generate Scenes` / chapter-labeled).  
- Auto-fills only when draft scenes list is **empty**.  
- Non-empty → Replace / Append / Cancel in panel.

It **incorrectly**:

- Leaves **no structured re-apply** on the History card. Cancel, dismiss, or remount loses the panel confirm state; the card falls through to generic **Insert** (JSON into manuscript).  
- Spec mental model is **History-as-inbox** for every generative act; this path is half-inbox.

Audit: **D-SCENES-3 high**. Amplified by **D-SCENES-6** (ephemeral React confirm state).

### 2.2 Why this matters more than World Map

Draft scenes feed **Generate Full Chapter** → real prose. Losing a good scene proposal forces a re-run (cost + variance). Canvas outline already solved this class of problem: History → **Apply / Append with Confirm**. World Map has Re-apply. Generate Scenes is the outlier among structure tools.

### 2.3 Target behavior

Mirror outline / worldmap pattern:

```
Generate Scenes completes
  → History card always (JSON body, human-readable optional summary)
  → Empty draft: optional auto-apply (keep current fill-empty exception)
  → Non-empty: panel dialog OR skip panel if user will use History later
  → History actions forever:
       [Apply / Replace scenes]  → Confirm if non-empty
       [Append scenes]           → Confirm if desired
       (no manuscript Insert as primary)
```

Implementation shape (design only):

- Detect card: `tool === "draft"` + Generate Scenes label (or dedicated subtype).  
- Parse with existing `parseDraftScenesFromContent`.  
- Reuse `resolveSceneApplyMode` / `applyProposedDraftScenes`.  
- Prefer hiding or demoting generic Insert for these cards (same class as worldmap JSON Insert).

### 2.4 Empty-draft auto-fill — keep?

| Option | Notes |
|--------|-------|
| Keep empty auto-fill | Matches fill-empty Bible patterns; low regret (nothing to overwrite) |
| Always dialog | More consistent with Canvas outline (even empty Confirm) |

**Recommendation:** Keep empty auto-fill (**Q-DF-1** lean keep), but **always** leave a re-applyable History card so Cancel/remount is safe. That closes the trust gap without adding a modal on first-time empty drafts.

### 2.5 Review merge UI

Spec §5.2 mentions Replace / Append / **Review**. Today: Replace / Append / Cancel only.

| Priority | Work |
|----------|------|
| **P0** | Structured History re-apply (Replace + Append + Confirm) |
| **P2** | Per-scene checkbox Review (parity / delight) |
| **P3** | Optional human-readable scene list on card body above JSON |

**Product questions**

| ID | Question | Suggested default |
|----|----------|-------------------|
| **Q-DF-1** | Empty draft: auto-fill or always dialog? | Keep auto-fill |
| **Q-DF-4** | Primary re-apply: panel-first or History-first? | Both; History is recovery path of record |

**Priority:** History re-apply is **P0** for Draft trust completeness.

---

## 3. Scene–chapter binding

### 3.1 Spec vs code

North star §5–§7 wants:

```
outline chapter (summary, pov, tense, documentId?)
  → Generate Scenes bound to that chapter
  → Generate Full Chapter uses those scenes
  → new/open chapter document linked back
```

Today (audit):

- `draftStore.scenes` is **project-global** — one list for the whole project (**D-MODEL-1**).  
- Chapter picker sets context for **Generate Scenes prompt** only (`chapterId` → POV/tense/summary in prompt).  
- Full chapter creates opt-in **new** doc but does **not** set outline `documentId` (**D-CH-6**).  
- Continuity with `activeDocId: null` treats all linked priors as prior (**D-CH-5**) — wrong when drafting a middle chapter.

Writer mental model today: “Draft is a scratchpad for the next chapter I care about,” not “scenes live under Chapter 7.”

### 3.2 Why binding matters

Without binding:

1. Generating scenes for Chapter B merges into/replaces the list used for Chapter A.  
2. Full chapter continuity cannot know “prior to this chapter.”  
3. Bridge actions in §7.3 (“Send outline chapter → Draft,” “Save Draft scenes → Bible”) have no stable key.

With naive binding (scenes keyed only by chapter, no UX):

- Switching chapters with empty lists feels broken (“where did my scenes go?”).  
- Migration of existing project-global lists needs a default bucket.

### 3.3 Design options

| Option | Model | Pros | Cons |
|--------|-------|------|------|
| **S0 Status quo** | One project list + picker for gen only | Simple; already shipped | Spec gap; chapter thrash |
| **S1 Soft binding** | `activeOutlineChapterId` on draft; scenes still one list; picker filters *prompt* + labels UI “Working on: Ch N” | Cheap; honest interim | Still one list; overwrite risk remains |
| **S2 Per-chapter scenes** | `scenesByChapterId: Record<id, DraftScene[]>` + “Unassigned” bucket for no-outline projects | Matches §7; enables continuity scope | Schema + UI complexity; migration |
| **S3 Document-bound scenes** | Scenes hang off manuscript doc until outline exists | Works with §7.4 interim (docs = chapters) | Awkward once real `outlineChapters[]` ships |

### 3.4 Recommended path

**Phase 1 (P1 product + eng):** **S1 Soft binding**  
- Draft panel always shows **which chapter** scenes are for (picker required when ≥2 outline chapters).  
- Generate Full Chapter continuity: pass that chapter’s `documentId` (or doc tree position) so priors are **before** that chapter only.  
- On `alsoCreateDocument`: set outline `documentId` when a chapter was selected.  
- Copy: “Scenes are shared for the project — switch chapter only for generation defaults until per-chapter lists land.”

**Phase 2 (P2):** **S2 Per-chapter scenes**  
- Migrate: existing `scenes[]` → `Unassigned` or first outline chapter.  
- UI: chapter tabs or sticky picker; empty state “No scenes for this chapter — Quick Start / Generate / Copy from Unassigned.”  
- Analyze merge writes into chapter-scoped lists when proposal carries chapter hints; else Unassigned.

**Defer:** Full acts hierarchy; scene notes field (**D-MODEL-2**, P3).

**Product questions**

| ID | Question | Suggested default |
|----|----------|-------------------|
| **Q-DF-3** | When bind scenes to outline chapter ids? | Soft bind now; hard bind next schema pass |
| **Q-DF-2** | Full chapter: History-default vs always create doc? | Keep History-default (Q2 lock) |
| **Q-DF-5** | Creating a doc from Full Chapter auto-link outline row? | Yes when chapter selected |

**Also related (quality, not binding):** **D-CH-4** maxTokens 2800 vs estimate up to ~6000 words — honesty bug. Either raise budget / multi-pass or cap estimate to model budget. **P1** for “Estimate / Generate” credibility.

**Priority:** Soft binding + doc link + continuity scope **P1**. Hard per-chapter store **P2**. Scene notes / default POV settings **P3**.

---

## 4. Bible chiclets vs injected entities

### 4.1 The lie

```
formatBibleForPrompt  →  mention-gated cast/locations (true inject set)
bible.chiclets()      →  every named entity + style/genre/world/… (superset)
runGeneration         →  attaches full chiclet list to History
```

History can show **Looked at: Cavendish** when Supporting Cavendish was **never** in the prompt (no mention, no `alwaysInclude`). Audit **F1 high**.

Chiclet remove only affects **Keep & continue** (Write) via `excludeIds`. Title UX (“Exclude from this generation”) is past-tense wrong for finished cards (**F44**).

### 4.2 Why chiclets exist (intent)

1. Transparency: “what context shaped this card.”  
2. Control: remove chips → next chained gen excludes them.  
3. Delight: scannable memory of Bible use without opening the modal.

If (1) is wrong, (2) is confusing and (3) becomes mistrust.

### 4.3 Design options

| Option | Behavior | Pros | Cons |
|--------|----------|------|------|
| **C1 Formatter returns `{ block, chiclets }`** | Chiclets = actually included slices + always-on that shipped | Single source of truth | Refactor call sites; tests |
| **C2 Post-filter chiclets** | Keep buildBibleChiclets but filter by include set | Smaller API change | Easy to drift |
| **C3 Dual chips** | “Injected” vs “Available” | Maximum honesty | UI noise |

**Recommendation: C1.** `formatBibleForPrompt` (or store wrapper) is the only include authority; chiclets derived there. Series-prefixed ids stay for exclude stability.

### 4.4 Related chiclet product gaps

| Issue | Finding | Stance |
|-------|---------|--------|
| Premise excluded with Style chiclet | F7 | **Own chiclet** `premise` or always ship premise with braindump under separate id |
| Timeline excluded with World rules | F8 | Own `timeline` chiclet or always-with-world with honest label |
| No synopsis/beats/outline chiclets (full mode) | F9 | Slim mode already drops them; full-mode tools that need surgical exclude get chips later (P2) |
| Label “Current characters in scene” | F11 | Rename to “Main cast & mentioned characters” |
| Plugin / Visualize empty chiclets | F28, F40 | After C1, attach chiclets even when `useBible: false` (embed path) |
| Remove-after-gen for non-Write | F44 | Copy: “Excluded on Keep & continue” for Write; for others offer **Regenerate with excludes** (P2) or hide remove |

### 4.5 Priority

| Priority | Work |
|----------|------|
| **P0** | Chiclets === inject set (C1) |
| **P1** | Plugin + Visualize attach accurate chiclets despite embed / manual slice |
| **P2** | Premise/timeline chiclet decoupling; regenerate-with-excludes |
| **P3** | Label copy; series chiclet education |

**Product questions**

| ID | Question | Suggested default |
|----|----------|-------------------|
| **Q-BIB-1** | Show chips for entities gated out? | No — only injected |
| **Q-BIB-2** | Always-on cast that wasn’t mentioned: still chip? | Yes (they were injected); rename label so “in scene” is not claimed |
| **Q-BIB-3** | Relationship notes that name gated characters (F6)? | Keep for continuity breadcrumbs; document; optional strip later |

---

## 5. Mention-gate call sites

### 5.1 Core logic is fine

`shouldIncludeCharacter` / location gate / alias / token boundaries / chiclet exclude beats always-on — **sound and tested** (F3). Failure mode is **callers that never pass `contextText`**.

### 5.2 Call-site matrix (design target)

| Caller | Today | Target |
|--------|-------|--------|
| Write | lookback + slim when long | Keep |
| Rewrite / Spark / Sensory | windowed + slim | Keep |
| Continuity | passage + slim 700 | Keep — **reference pattern** |
| Plugins | windowed embed + slim | Keep embed; add chiclets |
| Chat | recent + slim/full | Keep |
| **Feedback / Shrink / Quick Edit** | full, **no contextText** | **slim + contextText = passage** (P0) |
| **Visualize** | 600-char chop, no gate | contextText = source; format then slice (P1) |
| **Bible Suggest** | raw format, no series, no context | `formatForPrompt` + slim + field context (P0) |
| **Draft / Canvas AI** | full, no contextText | Full may be intentional (planning tools); if context empty, **cap locations** (F4) (P1) |
| Series Supporting `alwaysInclude` default on Add | Bypasses gate everywhere | Default **false** for Supporting in SeriesCodex (P2, Q) |

### 5.3 Feedback / Shrink / Quick Edit (highest leverage)

Critique and edit tools **carry the passage**. Without mention-gate:

- Supporting cast on-page is missing unless `alwaysInclude`.  
- Full mode wastes tokens on synopsis/beats the passage already implies.

**Target pattern** (copy Continuity / `pluginBibleBlock`):

```text
bibleFormat: { mode: "slim", maxWords: ~700, contextText: prep.text }
```

This is pure correctness: small engineering, high quality. **P0.**

### 5.4 Draft / Canvas full bible without context

Planning tools (Generate Scenes, Full Chapter, Outline, Twist) often want **broad** bible (cast roster, world rules), not only names in a selection. Mention-gating against empty string would drop Supporting and, with ≥8 locations and no context, still inject **all** locations (F4).

| Tool class | Policy |
|------------|--------|
| Passage tools (Feedback, Continuity, plugins) | Slim + strong mention-gate |
| Planning tools (Draft, Outline) | Full or slim-without-gate; **always-on + alwaysInclude + hard location cap** when no contextText |
| Image tools | Slim + mention on source text; tight char budget after format |

Do **not** blindly slap `contextText: ""` behavior onto Draft and call it fixed—planning needs the roster.

### 5.5 Bible Suggest + series

Suggest must go through `bibleStore.formatForPrompt` so Series Codex merge applies (**F12 high**). Pass relevant field/passage as `contextText` when suggesting relationships or location notes.

### 5.6 Priority

| Priority | Work |
|----------|------|
| **P0** | Feedback, Shrink Ray, Quick Edit: slim + contextText |
| **P0** | Suggest: formatForPrompt (series + optional context) |
| **P1** | Empty-context location cap / gate policy for planning tools |
| **P1** | Visualize mention-aware slice |
| **P2** | Series Supporting default alwaysInclude; structured series timeline policy (F20) |
| **P3** | Suggest tool id `bible-suggest`; 1-char name edge docs |

**Product questions**

| ID | Question | Suggested default |
|----|----------|-------------------|
| **Q-BIB-4** | Planning tools: full roster always, or mention against scene list text? | Full/always-on roster; optional second pass mention on scene titles+beats |
| **Q-BIB-5** | Series Supporting: default alwaysInclude on Add? | **false** — user opts staples in |
| **Q-BIB-6** | Structured series timeline only on Write? | Document; later inject into Chat when injectPriorBooks |

---

## 6. Visualize (and portraits)

### 6.1 What works

- Honest UI + router double-gate (Local / hybrid→local / wrong provider / missing key).  
- Portraits share `tool: "visualize"` and ImageRefEditor gates.  
- Visible portrait prompt clean; anti-anthro constraints **API-only** (strong product design).  
- Multi-portrait gallery migration helpers solid.

### 6.2 Gaps that affect trust or quality

| ID | Issue | Design take | Priority |
|----|-------|-------------|----------|
| F28 | Bible: no mention-gate, 600-char chop, nested “Context from Story Bible,” no chiclets | Format with `contextText` = selection/source; then budget slice; attach chiclets | **P1** |
| F27 | Ignores `excludeFromAi` (can image research notes) | Match story tools lookback policy | **P1** |
| F26 | Hybrid auto-fallback: portraits may hit cloud while VisualizePanel blocks local map | Align: if tool map says local, don’t auto-cloud for visualize; or UI allows fallback with banner | **P1** |
| F31–F32 | Double Constraints on CharactersTab refine; store API prompt → stacking | Store **visible** prompt only; apply `buildPortraitApiPrompt` at call time; single suffix | **P1** |
| F29 | Refine drops bible | OK for iterate; optional “re-include story context” later | **P3** |
| F33 | Empty species → human framing | UI nudge when species blank on portrait gen | **P2** |

### 6.3 Product stance on Visualize

Visualize is **cloud-image-only** by architecture. Offline honesty is non-negotiable (already good). Context quality for scene images should track Rewrite-class tools: the **frozen selection** is the subject; Bible supplies cast/world **mentioned or always-on**, not a random 600-char dump of always-on cast only.

Portrait path is Bible-native: species/humanoid constraints matter more than mention-gate; still honor excludeFromAi and consistent provider story.

### 6.4 Priority summary (Visualize)

| Priority | Work |
|----------|------|
| **P1** | Mention-aware bibleHint + chiclets; excludeFromAi; hybrid gate parity; portrait refine single suffix + store visible prompt |
| **P2** | Empty species UX |
| **P3** | Refine re-inject bible optional; generic polish |

**Product questions**

| ID | Question | Suggested default |
|----|----------|-------------------|
| **Q-VIS-1** | When hybrid visualize→local and Ollama down, auto-cloud? | Prefer **no** silent auto if UI blocked; explicit “Use cloud this time” |
| **Q-VIS-2** | Image History: show Looked-at chiclets? | Yes, once inject set is accurate |

---

## 7. Plugins

### 7.1 Double-context: correctly fixed

`{{bible}}` expanded via `pluginBibleBlock` (slim + contextText) + `useBible: false` prevents double prepend. **Do not re-enable useBible without removing embed.** Audit F35 is a green lock.

### 7.2 Remaining design issues

| ID | Issue | Options | Recommendation | Priority |
|----|-------|---------|----------------|----------|
| F40 | No Looked-at chiclets | Attach chiclets from format result even with useBible false | Do it | **P1** (after C1) |
| F36 | Custom plugin without `{{bible}}` → zero bible | Warn in editor; or “Always inject Bible” toggle | Soft warn + default template keeps `{{bible}}` | **P2** |
| F39 | `plugin` not hybrid-routable | Add to HYBRID_ROUTABLE_TOOLS; default local | Yes | **P2** |
| F37 | Double `{{bible}}` doubles block | Dedupe replace or doc | Low | **P3** |
| F42 | No Replace | Keep forever | Lock | — |
| F41 | Soft “Like Feedback” labels | Keep | Lock | — |

### 7.3 Plugins vs first-class tools

Overlap plugins (Feedback-like, Shrink-like) are intentional progressive disclosure. They should **inherit** the same bibleFormat discipline as first-class tools (already closer than Feedback today). Fixing Feedback to match plugins is the right direction—not the reverse.

### 7.4 Priority

| Priority | Work |
|----------|------|
| **P1** | Accurate chiclets on plugin cards |
| **P2** | Hybrid routing control; custom-plugin missing-`{{bible}}` warn |
| **P3** | Double-placeholder guard |

**Product questions**

| ID | Question | Suggested default |
|----|----------|-------------------|
| **Q-PLG-1** | Custom plugins without `{{bible}}`: force inject, warn, or pure power-user? | Warn in panel; no silent force |
| **Q-PLG-2** | Default hybrid target for plugins? | Local (privacy); allow cloud map |

---

## 8. Cross-cutting priorities (P0–P3)

Priorities below are **product/engineering sequencing** for Wave 3 / implementation, not severity of the World Map exception (which stays intentional).

### P0 — Trust & context correctness (ship first)

| # | Item | Source | Why P0 |
|---|------|--------|--------|
| 1 | **Generate Scenes History re-apply** (Replace/Append + Confirm; demote Insert) | D-SCENES-3 | Structure inbox incomplete; data loss of proposals |
| 2 | **Chiclets === inject set** | F1 | “Looked at” lies break trust loop transparency |
| 3 | **Feedback / Shrink / Quick Edit: slim + contextText** | F2 | Wrong cast for critique/edit; easy fix |
| 4 | **Bible Suggest → formatForPrompt** (series + context) | F12 | Series users get wrong suggest context |

### P1 — Binding, images, mitigations

| # | Item | Source |
|---|------|--------|
| 5 | Soft scene–chapter binding + Full Chapter doc link + continuity scope | D-MODEL-1, D-CH-5/6 |
| 6 | Full chapter token budget vs estimate honesty | D-CH-4 |
| 7 | Visualize: mention-aware bible, excludeFromAi, hybrid gate parity | F27, F28, F26 |
| 8 | Portrait refine: single constraint suffix; store visible prompt | F31–F32 |
| 9 | Plugin + Visualize chiclets (depends on #2) | F40, F28 |
| 10 | World Map Undo depth / per-project mode | W-MODEL-1/2 |
| 11 | Empty-context location cap for planning tools | F4 |

### P2 — Structure depth & power-user polish

| # | Item | Source |
|---|------|--------|
| 12 | Per-chapter `scenesByChapterId` (hard bind) | §7, Q-DF-3 |
| 13 | Draft preflight Bible detection chips | D-PRE-1 |
| 14 | Premise/timeline chiclet decoupling | F7–F8 |
| 15 | Plugin hybrid routing + missing-`{{bible}}` warn | F39, F36 |
| 16 | Series Supporting alwaysInclude default false | F21 |
| 17 | Dense-map optional confirm; outline replace link preservation story | W-UI-4, C-OUT-4 |
| 18 | Per-scene Review apply for Generate Scenes | D-SCENES-4 |
| 19 | Empty species portrait nudge | F33 |

### P3 — Delight & docs

| # | Item | Source |
|---|------|--------|
| 20 | Canvas templates empty state | C-MODEL-1 |
| 21 | Draft notes field; default POV/tense settings; estimate formula parity | D-MODEL-*, D-PRE-2 |
| 22 | Chiclet / label copy; worldmap Insert demotion | F11, W-HIST-3 |
| 23 | Document World Map exception + series timeline scope in north star gap map | W-EXC, F20 |
| 24 | Suggest tool id; 1-char names docs | F14, F5 |

### Explicit non-goals (this wave)

- Forcing World Map to Confirm-on-every-AI without product reversal of lock.  
- Re-enabling `useBible: true` on plugins while `{{bible}}` still expands.  
- Silent manuscript Replace from draft/canvas/worldmap/plugin/feedback.  
- Auto-run Analyze after import (already correct as propose path).

---

## 9. Product question register (decide before / during P1–P2)

| ID | Topic | Options | Lean |
|----|-------|---------|------|
| **Q-WM-1** | World Map default mode | Keep auto / flip new installs to history-only / remove auto | **Keep auto** |
| **Q-WM-2** | Undo persistence | Session only / persist last N | Persist last 1–3 if cheap |
| **Q-WM-3** | Dense-map confirm | Never / optional / always when edges>0 | Optional |
| **Q-DF-1** | Empty Generate Scenes auto-fill | Keep / always dialog | **Keep** |
| **Q-DF-2** | Full chapter default | History-only / always new doc | **History-only** (Q2) |
| **Q-DF-3** | Scene binding timing | Soft now / hard schema now / defer | Soft **P1**, hard **P2** |
| **Q-DF-4** | Scenes recovery UX | History re-apply only / panel+History | **Both** |
| **Q-DF-5** | Auto-link new doc to outline | Yes if chapter selected / never | **Yes** |
| **Q-BIB-1** | Chiclet = inject only? | Yes / show available | **Yes** |
| **Q-BIB-2** | Always-on unmentioned as chips? | Yes / only if mentioned | **Yes** (rename label) |
| **Q-BIB-3** | Rel notes leak gated names? | Keep / strip | Keep for now |
| **Q-BIB-4** | Planning tool mention policy | Full roster / scene-text gate | Full roster + loc cap |
| **Q-BIB-5** | Series Supporting alwaysInclude default | true / false | **false** |
| **Q-BIB-6** | Structured series timeline scope | Write-only / all tools | Document Write-only; expand later |
| **Q-VIS-1** | Hybrid visualize local→cloud auto | Silent / prompt / never | **Never silent** if UI blocked |
| **Q-VIS-2** | Image Looked-at chips | Yes / no | **Yes** |
| **Q-PLG-1** | Missing `{{bible}}` | Force / warn / ignore | **Warn** |
| **Q-PLG-2** | Plugin hybrid default | local / cloud | **local** |

---

## 10. Recommended narrative for Wave 3

If Wave 3 needs a single story:

1. **Don’t break the World Map exception** — harden Undo and docs instead of “fixing” auto-apply.  
2. **Finish History-as-inbox for Draft scenes** — the biggest structure-tool gap next to an otherwise solid Canvas/World Map re-apply story.  
3. **Make Bible transparency true** — chiclets match injection; passage tools pass contextText; Suggest joins series merge.  
4. **Then bind Draft to chapters** — soft labels and doc links first; per-chapter lists when the outline model is ready.  
5. **Visualize/Plugins** — ride the chiclet + format fixes; keep double-context closed; align image gates with portraits.

Acceptance flavor (design-level):

- Writer can Cancel Generate Scenes and still Apply from History a day later.  
- Looked-at chips never name a Supporting character who was not in the prompt.  
- Feedback on a Cavendish scene includes Cavendish without requiring alwaysInclude.  
- Arrange World Map still one-click with Undo; history-only still available.  
- Full Chapter estimate does not promise more words than the model is allowed to write.

---

## 11. References (absolute paths)

| Doc / code area | Path |
|-----------------|------|
| North star | `/home/davis/Documents/DreamCatcher/docs/plans/HOW-IT-SHOULD-WORK.md` |
| Audit 07 | `/home/davis/Documents/DreamCatcher/docs/plans/deep-review/features/07-draft-canvas-worldmap.md` |
| Audit 08 | `/home/davis/Documents/DreamCatcher/docs/plans/deep-review/features/08-bible-visualize-plugins.md` |
| How-it-works companion | `/home/davis/Documents/DreamCatcher/docs/how-it-works/03-bible-analyze-draft-maps.md` |
| Bible format | `/home/davis/Documents/DreamCatcher/src/domain/prompt/formatBibleForPrompt.ts` |
| Draft / story tools | `/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts` |
| World Map AI | `/home/davis/Documents/DreamCatcher/src/domain/worldmap/runWorldMapAi.ts` |
| Visualize | `/home/davis/Documents/DreamCatcher/src/domain/tools/runVisualize.ts` |
| Plugins | `/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts` (`runPlugin`) |

---

*End of design discussion 04. No code changes. Product locks in §9 should be confirmed or overridden before implementation tickets are cut.*
