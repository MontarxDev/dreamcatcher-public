# Design discussion: Spark extras + story assist tools

**Wave:** 2 — is this best for the user / intent?  
**Date:** 2026-08-02  
**Write target:** `docs/plans/deep-review/design/02-spark-extras-design.md`  
**North star:** `docs/plans/HOW-IT-SHOULD-WORK.md`  
**Evidence:**  
- `docs/plans/deep-review/features/03-spark-describe-expand-brainstorm.md`  
- `docs/plans/deep-review/features/04-story-extras-continuity.md`  

**Scope of tools:** Describe · Expand · Brainstorm · Related Words · Sensory Rewrite · Shrink Ray · Quick Edit · Feedback · Continuity Coach · Promise Tracker  

**This doc does not prescribe code.** It decides *what should be true for the writer*, ordered by risk to trust, cost, and craft usefulness.

---

## 0. Intent (product job)

DreamCatcher’s assist surface is not “another chat.” It is a **craft toolkit** with two clusters:

| Cluster | Job | Mental model |
|---------|-----|--------------|
| **Spark (selection craft)** | Make *this* phrase/passage better or longer, or invent side-ideas | Select → propose variants → Insert/Replace |
| **Story extras (assist)** | Critique, compress, continuity-check, surgical instruction | Select/recent → advise or rewrite → safe apply |

Shared contract (non-negotiable from north star):

```
Intent → Propose (History) → Review → Apply (or not)
Manuscript sacred · Offline honest · Bible opt-in · Failures visible
```

**Opinionated product stance for this set:**

1. **Trust beats cleverness.** A tool that can silently truncate half a selection on Replace is worse than a tool that refuses Replace.
2. **Defaults should match task size.** Micro-tasks (synonyms) default cheap; exploration (Brainstorm) can be wider; heavy rewrite (Expand, Sensory) should not multiply cost by accident.
3. **Advisory tools must not look like rewrite tools.** Continuity/Feedback/Shrink should never offer Replace; primary actions are Copy / Track / Insert notes.
4. **Multi-card is for comparison, not for “feels generative.”** If the user cannot meaningfully pick among N outputs, N is waste.
5. **Windowing must never lie about Replace scope.** Prompt window ≡ apply range, or Replace is blocked / re-labeled.

---

## 1. What is already right (keep)

Do not redesign away strengths the audits already verified.

| Strength | Why it matters |
|----------|----------------|
| Spark runners only `runGeneration` | Manuscript sacred path is real, not aspirational |
| Source freeze on selection menu for Describe/Expand/Related Words/Quick Edit/Feedback | Selection collapse no longer empties intent |
| `allowCursorExpand` false at **run** for Describe/Expand | No invented “sentence under cursor” as fake selection |
| Continuity **off** Replace allowlist + tests | AC-1 contract met; critiques cannot clobber prose |
| Brainstorm Replace hidden; Keepers + Add to Bible explicit | Ideas are suggestions, not manuscript mutations |
| Tool-scoped Bible budgets (Related Words 300 → Describe 700 → Expand conditional full) | Cost/control better than “always dump full Bible” |
| Expand maxTokens hard cap 2400; Describe intensity-bounded | Caps prevent runaway local GPU bills |
| Feedback/Shrink invent-on-empty hard block | No hallucinated critique of a blank page |
| Promise Tracker never touches manuscript | Correct separation of advisory checklist vs prose |

Wave 2 should **preserve** these contracts while fixing defaults, Replace semantics, and a few trust edges.

---

## 2. Decisions per tool

Each subsection: **job**, **verdict**, **decisions**, **why**, **anti-patterns**.

---

### 2.1 Related Words

**Job:** Instant lexical/flavor help for a single word or short token. Writer wants alternatives *now*, usually picks one word, pastes or types it.

**Verdict:** **Keep the tool; change defaults and apply chrome.** Related Words is the clearest product mismatch in the spark family: micro-intent, multi-card cost, rewrite-shaped apply.

#### Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **D-RW-1 Default cards** | **Force 1 card** on dedicated Related Words path (word menu). Optional “More variants” (2–3) only from Describe preset footer or a secondary control. | Audit R1/W1: 3 full round-trips for synonyms is pure waste. Comparison value for synonyms is low vs Describe prose variants. |
| **D-RW-2 Settings inheritance** | **Do not inject** Describe senses / tags / intensity into `related-words` prompts. Use fixed mild temp + synonym craft system only. | Audit R2/D1: “Make it poetic” + all six senses pollutes synonym lists. Isolation is product correctness, not micro-optimization. |
| **D-RW-3 Primary apply** | **Copy-first chrome.** Hide Replace by default for synonym cards, *or* demote Replace behind overflow, *or* separate History tool id `related-words` off Replace allowlist. | Replace of a multi-line synonym dump over a single word is the most common “I wrecked my sentence” path. Copy matches mental model. |
| **D-RW-4 Range** | Keep threading full `ToolSource` (fixed). If Replace remains available for Describe-preset path only, require single-token output or confirm. | Range loss was fixed; product risk is now *what* Replace does, not whether range exists. |
| **D-RW-5 Dual entry** | Keep word-menu **immediate run** + Describe preset. Menu path = thrift defaults; preset path may show card count (capped 1–3, default 1). | Immediate is delightful for thesaurus UX; panel is for writers who want more variants. |

#### Why multi-card is wrong here

Multi-card earns its keep when variants are **prose alternatives** (Describe emotional vs gritty, Expand dialogue vs slow scene). Synonym lists are **sets**, not passages. Generating three overlapping lists forces the writer to scan 3× noise for one word. One good list (or a compact structured list in one card) is better UX and cheaper.

#### Anti-patterns

- Treating Related Words as “just another Describe preset” for settings and apply policy.
- Defaulting to 3 because “everything defaults to 3.”
- Showing purple wordDiff of word vs list as if it were a rewrite.

---

### 2.2 Expand

**Job:** Lengthen a selected passage without changing plot facts (unless preset says next beat). Primary apply: **Replace** or **Insert after**.

**Verdict:** **Keep Expand as the heavy spark tool; fix cost defaults and be explicit about multi-variant expense.** Highest intentional token cost in spark — that is OK if the writer asked for it, bad if defaulted into thrift-blind UX.

#### Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **D-EX-1 Default cards** | **Default 2** (not 3). Range remains 1–5. | Audit E1/W2: 3 × (≤1200w in + ≤2400 out + bible) is the main bill. Two variants still enable A/B; third is rare. Writers who want 3–5 still can. |
| **D-EX-2 Token scaling** | When `cardCount > 1`, scale per-card maxTokens down (e.g. ÷√N or soft floor), **or** show estimate chip “~N× length · heavy.” | Sequential resend of full context means wall-clock and tokens both scale with N. Honest cost UI beats silent thrift. |
| **D-EX-3 Bible policy** | Keep **full Bible only on short selections (&lt;400w)**; slim on long. | Correct craft tradeoff: voice help when passage is thin; avoid double-bloat when passage is fat. |
| **D-EX-4 Apply** | Keep **Replace + Insert after**; still no Preview if Preview is rewrite-only in v1 — **but Preview is desirable P2** for Expand (same class as Rewrite). | Expand is in-place lengthening; Insert after is the non-destructive twin. Preview would raise confidence before clobber. |
| **D-EX-5 Entry** | Sentence+ menu primary; **not** word menu. More Tools pin optional. | Expanding a single word is nonsense; Describe/Related Words own that. |

#### Cost philosophy

Expand should feel like “I am rewriting a beat,” not like Write Auto. Defaults:

- Prefer **one strong expansion** for first-run / low-power profiles (optional global “thrifty defaults”).
- Remember last `expandCardCount` so power users keep 3–5 without fighting defaults every session.

#### Anti-patterns

- Lowering maxTokens so aggressively that Expand becomes “slightly longer paraphrase” (kills the product job).
- Parallel generation without shared abort (HOW: one cancel channel).
- Auto-applying the “best” expansion.

---

### 2.3 Describe

**Job:** Generate rich description variants for a frozen selection (senses, emotion, visual, action). Not a thesaurus by default — that is Related Words.

**Verdict:** **Solid product; polish isolation and defaults.** Trust model passes. Remaining issues are settings pollution of Related Words preset and minor UX honesty.

#### Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **D-DE-1 Card default** | Keep **3**, range 1–5. | Description benefits from comparison more than Expand cost-wise (much smaller maxTokens ~180–420). 3 is justified here. |
| **D-DE-2 Preset click = generate** | Keep immediate preset fire (familiar). | Extra “Generate” click is friction for a craft preset strip. Card count still real and store-driven. |
| **D-DE-3 Senses vs preset** | When preset is **Visual Only** or **Emotional**, auto-bias sense toggles in the **prompt** even if footer toggles are stale; or grey out irrelevant senses. | Audit D5: all six senses default on fights Visual Only. Product should not require “open Sense settings” to make preset honest. |
| **D-DE-4 Toolbar quick** | Keep five-senses quick path; chevron for last preset. Document in tooltip. | Predictable one-click beat “remember last” surprise on main button. |
| **D-DE-5 Insert semantics** | Keep cursor **Insert** for Describe (not insert-after). Expand owns insert-after. | Describe often produces a *block to place nearby*, not a strict lengthening of the selection. Replace remains for in-place swap. |
| **D-DE-6 Related Words preset** | Same isolation as §2.1 when `presetId === "related-words"`. | One code path, two product policies. |

#### Anti-patterns

- Forcing Preview on Describe before shipping Expand/Rewrite Preview quality.
- Per-tool Use Story Bible for Describe alone (prefer master toggle until writers ask).

---

### 2.4 Brainstorm

**Job:** Divergent idea generation into History; keepers; optional Add to Bible / Use in scene. **Not** a manuscript rewriter.

**Verdict:** **Keep exploration bias, but align defaults with thrift and honesty.** Spec §3.0 vs §3.5 disagree; implementation (1–6, default 5) matches exploration. Product should choose one story and stick to it.

#### Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **D-BR-1 Card range** | **1–6** remains. Exploration needs headroom past 5. | Align HOW §3.0 table to §3.5 / code; stop claiming 1–5. |
| **D-BR-2 Default cards** | **Default 3** (not 5). Persist last used. | Audit B1/W3: default 5 sequential × bible × context is spendy for “I just opened Brainstorm.” 3 is enough to scan; power users raise to 5–6. **Exploration without thrift friction.** |
| **D-BR-3 Context honesty** | Always show **“On: …”** (selection / pending / cursor-expanded sentence / “No selection — invent”). | Audit B3: silent cursor context violates “writer understands what AI saw.” |
| **D-BR-4 Add to Bible** | **Confirm** once: “Add to {Character|Location|…}?” with short preview. Soft path: Undo toast 5s if store supports revert; else confirm is mandatory. | Audit B2: one-click permanent Bible mutation is asymmetric with Analyze review. Confirm is cheap trust. |
| **D-BR-5 Replace** | Stay **hidden**. | Ideas are not prose replacements. |
| **D-BR-6 Names → Character** | Keep routing, but confirm copy should say “Create character from name list?” or route Names to Key Details by default with “Promote to Character.” | Audit B5: name lists become cast clutter. Prefer Key Details for Names unless user confirms Character. **Opinion: Names → Key Details default; Characters category → Character.** |
| **D-BR-7 Empty selection** | Keep invent-from-Bible/recent allowed. | Brainstorm is Write-like ideation; requiring selection kills toolbar primary use. |

#### Anti-patterns

- Confirm dialogs on Keep/Dismiss (those are ephemeral rankings).
- Auto-Add to Bible after generation.
- Forcing selection (turns Brainstorm into Describe).

---

### 2.5 Sensory Rewrite

**Job:** Rewrite selection with sensory richness while preserving meaning. History card with Replace / Preview / Insert after — **rewrite-class**.

**Verdict:** **Must fix window↔Replace alignment before treating as trustworthy.** Craft system is good; apply contract is the worst trust hole in this feature set (audit S-1).

#### Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **D-SE-1 Window/Replace** | **P0: Align scopes.** Preferred policy stack: (1) Store `sourceFrom`/`sourceTo`/`beforeSnippet` for the **windowed span only** when truncated; (2) Banner on card: “Only first ~N words were rewritten — Replace affects that span”; (3) If full-range Replace is ever kept, **block Replace when truncated** and offer “Replace windowed span” instead. | Full-range Replace after windowed prompt **deletes unseen tail**. User-initiated still counts as product failure — they cannot know the model never saw the tail. |
| **D-SE-2 beforeSnippet** | Cap / store windowed text for diff; never unbounded full selection for LCS. | Audit S-2: wordDiff blow-up. |
| **D-SE-3 Soft-warn** | Soft-warn (or confirm) when selection **&gt; window** (1200w), not only ≥6000. | Truncation starts at 1200; current warn threshold is too late for the real hazard. |
| **D-SE-4 Freeze** | One-shot More/toolbar should freeze pending source like selection menu. | Audit S-3: blur loses range → Replace becomes live-selection roulette. |
| **D-SE-5 Discoverability** | Keep under More Tools; optional pin. Not primary selection menu ( overcrowds; Describe/Expand cover sensory-ish jobs). | Progressive disclosure (§10.5). |
| **D-SE-6 Overlap with Describe** | Sensory Rewrite = **in-place passage rewrite**; Describe = **new descriptive prose** (often Insert). Keep both. | Different apply intent; merge would confuse Replace vs Insert mental models. |

#### Why this is P0

North star: *Manuscript is sacred* and *failures are visible*. Destroying unwindowed prose on Replace is a **silent partial apply**. Continuity correctly blocked Replace; Sensory got Replace without matching prompt fidelity — inverted risk.

#### Anti-patterns

- “User clicked Replace so it’s their fault.”
- Raising window to 6k without raising maxTokens / quality strategy (trades one problem for context blow-up).
- Auto-chunk multi-window Sensory without a multi-card batch design.

---

### 2.6 Quick Edit

**Job:** Freeform instruction on frozen selection (“make this angrier,” “fix the name”). Surgical, rewrite-class, Replace-capable.

**Verdict:** **Keep as the escape hatch; harden long-selection policy.** Safer Replace *consistency* than Sensory (full text in prompt), worse *completeness* risk (maxTokens 1800 can truncate output then Replace).

#### Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **D-QE-1 Long selection** | Soft-warn ≥ ~1500–2000 words; window **or** refuse Replace if `outputWords << inputWords` (e.g. &lt; 40% without user confirm). | Audit Q-1: incomplete edit + full Replace is the second-worst data-loss path after Sensory. |
| **D-QE-2 Cursor expand** | When opened from selection menu with freeze: **no** expand. When opened empty from More: expand OK but show “On: …” and treat as optional. | Audit Q-2: silent sentence capture feels like a bug. |
| **D-QE-3 Craft system** | Add slim craft system: output-only edited text; preserve unmentioned facts; no preamble. | Audit Q-3: userPrompt alone is weaker than Sensory’s system. |
| **D-QE-4 Bible** | Prefer **slim** Bible for surgical edits (or off by default for micro-edits). | Full Bible on “fix one word” is waste and can over-constrain. |
| **D-QE-5 Entry** | Keep word + sentence selection; panel with instruction required. | Differentiates from preset Rewrite. |

#### Anti-patterns

- Making Quick Edit multi-card (instruction edits want one interpretation, then iterate).
- Allowing empty instruction through any path.

---

### 2.7 Feedback

**Job:** Fast 5-point critique (clarity, character, pacing, prose, emotional impact). Advisory.

**Verdict:** **Ship-ready as a light beta-reader snack; not a structured suite.** Overlap with plugins is OK if labeled clearly.

#### Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **D-FB-1 Replace** | Stay **hidden**. | Critique is not prose. |
| **D-FB-2 Window** | Prefer **balanced or tail-aware** window for long selections (or dual: “opening + ending” snippets). Start-only blinds pacing/ending notes. | Audit F-2: start-window is wrong for critique job (same class as Shrink). |
| **D-FB-3 Prompt quality** | Add short system craft + required numbered 5 axes + “quote a short span when criticizing.” | Audit F-1: freestyle structure is uneven. Fixed 700 tok stays. |
| **D-FB-4 Bible** | Slim Bible default for critique (cast names, not full dumps). | Audit F-3: full Bible is expensive for advisory. |
| **D-FB-5 Insert** | Keep Insert but label **“Insert notes”** (parity Continuity). Prefer Copy as visual primary. | Paste-critique-into-MS is a habit risk, not a hard block. |
| **D-FB-6 Entry** | Selection may stay panel-gated (settings later) **or** immediate run like Continuity — **prefer immediate** for sentence+ More to reduce inconsistency. | Audit F-5. |
| **D-FB-7 Promises** | **No** “Track issues” into Promise tracker by default. Continuity owns open questions. | Avoid mixing craft critique with plot promises. Optional later if schema separates “craft debt” vs “plot promises.” |

#### Anti-patterns

- Building a full editorial suite inside Feedback (plugins/Analyze own depth).
- Auto-applying “fixes” from critique.

---

### 2.8 Shrink Ray

**Job:** Passage → numbered story beats for outline/planning. Advisory.

**Verdict:** **Useful for short/medium selections; misnamed for full chapters until window policy matches “chapter.”** Trust is strong; usefulness is length-dependent.

#### Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **D-SR-1 Replace** | Stay **hidden**. | Beats are not manuscript. |
| **D-SR-2 Window** | For “chapter” framing: use **document/chapter scope** or **tail+head** / multi-chunk summarize when selection ≫ 1200w. Minimum: rename prompt to “passage” until chapter mode exists. | Audit SR-1: start-window drops climax — fatal for beat lists. |
| **D-SR-3 Handoff** | P2: “Send beats to Draft / Canvas” as explicit propose — never silent. | Audit SR-2: History dead-end hurts planners; still must be propose→apply. |
| **D-SR-4 Craft system** | Output-only numbered beats; no preamble. | Audit SR-5. |
| **D-SR-5 Overlap** | Keep distinct from plugin Chapter Summary (beats vs synopsis). Labels matter. | Cognitive load is OK with clear naming. |

#### Anti-patterns

- Auto-filling Draft scenes from Shrink without review.
- Claiming “whole chapter” while only seeing the opening.

---

### 2.9 Continuity Coach

**Job:** Advisory continuity digest (contradictions, flags, open questions, author asks). Prefer Copy / Track promises. **Never Replace.**

**Verdict:** **Success story — protect it.** Trust contract is met with high confidence. Polish remaining honesty gaps (excludeFromAi, freeze on one-shots).

#### Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **D-CO-1 Replace** | **Forever off allowlist.** Tests stay green. | HOW §1.4 / §8.2. This is the template for all advisory tools. |
| **D-CO-2 Primary actions** | Copy · Track promises · Insert notes (secondary). | Already good; do not add Replace “for power users.” |
| **D-CO-3 excludeFromAi** | Honor `excludeFromAi` on recent/selection paths (parity Feedback/Shrink). | Audit C-1: research docs marked private must not feed coach via toolbar. |
| **D-CO-4 Freeze** | Freeze passage text when launched from selection; toolbar/More should capture current selection into pending before blur. | Audit C-2: wrong-window coach is a trust-adjacent miss. |
| **D-CO-5 Window** | Keep **tail** window (~1100w) for coach. | Correct bias: continuity problems often in *recent* prose vs Bible. Do not “fix” to start-window. |
| **D-CO-6 Insert notes** | Keep labeled Insert notes; do not remove. | Intentional escape hatch; mitigated by no Replace. Stricter Copy-only mode is optional power setting, not default. |
| **D-CO-7 Edit version** | Low priority card-body edit; not required for success. | Audit C-5. |

#### Why Continuity “succeeds”

It got the hard product call right: **advisory tools are not rewrite tools.** Sensory got rewrite power without rewrite safety. Expand got power with selection discipline. Continuity got safety first — and still delivers structured value (system prompt sections, slim Bible, Track promises bridge).

#### Anti-patterns

- Softening allowlist for “Apply fixes from Continuity.”
- Merging Continuity output into automatic manuscript patches.
- Feeding excluded research docs into coach.

---

### 2.10 Promise Tracker

**Job:** Project-scoped checklist of open threads extracted from Continuity cards. Never mutates manuscript/Bible.

**Verdict:** **Keep as thin Continuity companion; improve extract precision before expanding scope.** Trust A; quality C.

#### Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **D-PR-1 Source** | Track promises **from Continuity only** (v1). | HOW §1.4. Avoid Feedback/plugin pollution. |
| **D-PR-2 Extract** | Prefer bullets under **Open questions**; optionally **Author asks**. Stop global `?` harvest from Contradictions/Flags unless in Open questions section. | Audit P-1/P-2: noise vs miss tradeoff — precision over recall for a checklist people trust. |
| **D-PR-3 Attribution** | Store optional `sourceCardId` / doc title / short quote when tracking. | Audit P-3: orphan checklist items lose actionability. |
| **D-PR-4 Manual add** | P3: simple “Add promise” in panel. | Completes the loop when AI miss-extracts. |
| **D-PR-5 Manuscript** | Never auto-insert promises into prose. | Sacred manuscript. |

#### Anti-patterns

- Turning Promise Tracker into a full issue tracker (status workflows, assignees).
- Extracting from every History tool.

---

## 3. Cross-cutting design principles (this surface)

### 3.1 Apply policy by tool class

| Class | Tools | Replace | Primary actions |
|-------|-------|---------|-----------------|
| **Rewrite-class** | Expand, Sensory, Quick Edit, (Describe) | Yes, when range ≡ model input | Replace / Insert after / Preview |
| **Describe-class** | Describe | Yes with range | Insert / Replace |
| **Lexical micro** | Related Words | Prefer no / demoted | **Copy** |
| **Ideation** | Brainstorm | No | Keep · Use in scene · Add to Bible |
| **Advisory** | Continuity, Feedback, Shrink | No | Copy · Track · Insert notes |

### 3.2 Windowing rules of thumb

| Job | Window bias |
|-----|-------------|
| Rewrite / Sensory / Expand | Start-biased **only if** apply range clamped to same span |
| Critique (Feedback) | Balanced or head+tail |
| Beats (Shrink “chapter”) | Full chapter mode or multi-pass; else admit “passage” |
| Continuity | **Tail** (recent continuity) |
| Brainstorm context | Short window or invent |

**Rule:** *If the model did not see it, Replace must not delete it.*

### 3.3 Card count economics

| Tool | Default N | Why |
|------|-----------|-----|
| Related Words | **1** | Micro task |
| Expand | **2** | Heavy; A/B enough |
| Describe | **3** | Comparison cheap enough |
| Brainstorm | **3** (was 5) | Exploration without default bill shock |
| Feedback / Shrink / Continuity / Sensory / Quick Edit | **1** | Single digest or single edit |

Multi-card without comparison value is theater.

### 3.4 Defaults vs power

- **Thrifty defaults** for offline/local GPU users.
- **Remember last N** for Expand/Brainstorm/Describe so experts are not punished.
- Optional global “Performance profile: Thrifty | Balanced | Rich” later — not required if per-tool defaults are sane.

---

## 4. Priority order (P0–P3)

Priorities optimize for **trust (data loss / wrong apply)** first, then **default cost**, then **craft quality**, then **polish**.

### P0 — Trust / data integrity (ship blockers for “rely on Replace”)

| ID | Item | Evidence | Design outcome |
|----|------|----------|----------------|
| **P0-1** | **Sensory: windowed prompt vs full-range Replace** | Audit S-1 critical | Clamp range + beforeSnippet to window **or** block Replace when truncated; card banner; soft-warn at window boundary |
| **P0-2** | **Sensory beforeSnippet / diff bloat** | S-2 | Cap beforeSnippet to windowed source |

*Continuity Replace suppression is already P0-done — do not regress.*

### P1 — High-impact defaults & honesty

| ID | Item | Evidence | Design outcome |
|----|------|----------|----------------|
| **P1-1** | **Related Words multi-card waste + senses pollution** | R1, R2, W1, D1 | Force count 1; strip senses/tags; Copy-first / demote Replace |
| **P1-2** | **Quick Edit long-selection incomplete Replace** | Q-1 | Soft-warn; completeness check before Replace; craft system |
| **P1-3** | **Expand default cost** | E1, W2 | Default cards 2; optional maxTokens scale with N; cost honesty |
| **P1-4** | **Brainstorm default 5 → 3** + On: snippet | B1, B3, W3 | Thrift default + context honesty |
| **P1-5** | **Continuity excludeFromAi + freeze on one-shots** | C-1, C-2 | Parity with Feedback/Shrink trust hygiene |

### P2 — Usefulness & trust polish

| ID | Item | Evidence | Design outcome |
|----|------|----------|----------------|
| **P2-1** | Add to Bible confirm (+ Names routing rethink) | B2, B5 | Confirm; Names → Key Details default |
| **P2-2** | Related Words apply policy / tool id | R3 | Product-clear Copy primary |
| **P2-3** | Promise extract precision + attribution | P-1–P-3 | Section-scoped extract; source link |
| **P2-4** | Feedback system prompt + window bias + slim Bible | F-1–F-3 | Better critique, less waste |
| **P2-5** | Shrink chapter/tail honesty or chapter mode | SR-1 | Don’t lie about scope; optional Draft handoff propose |
| **P2-6** | Sensory/QE one-shot freeze | S-3, Q-2 | Pending capture before blur |
| **P2-7** | Expand Preview (rewrite-class parity) | product | Confidence before Replace |
| **P2-8** | Batch partial-failure toast (spark multi-card) | 03 audit loop-errors | Visible partial fails |

### P3 — Progressive disclosure, docs, nice-to-haves

| ID | Item | Evidence | Design outcome |
|----|------|----------|----------------|
| **P3-1** | Align HOW §3.0 Brainstorm row with §3.5 / code | B6, docs | Spec single source of truth |
| **P3-2** | Describe sense toggles vs Visual/Emotional presets | D5 | Prompt honesty |
| **P3-3** | Manual add promise; Edit version on Continuity | P-4, C-5 | Completeness |
| **P3-4** | Hybrid map for sensory/quickEdit/shrink | 04 R-1 | Power routing transparency |
| **P3-5** | Shrink → Draft/Canvas propose handoff | SR-2 | Planner loop |
| **P3-6** | Feedback immediate run consistency | F-5 | Selection UX parity |
| **P3-7** | Global thrifty profile / first-run card defaults | W4 | Optional later |
| **P3-8** | Integration tests (Sensory truncated Replace, related-words count, Continuity UI Replace hidden) | both audits | Lock contracts |

---

## 5. Focus deep-dives (requested)

### 5.1 Related Words multi-card — **No (default)**

**User need:** “What’s another word for *glimmer* that fits my voice?”  
**Current:** 3 AI calls, Describe intensity/senses, Replace allowed.  
**Best:** 1 call, synonym craft only, Copy primary, optional “More” for 2–3 lists.

Multi-card is a **Write/Rewrite/Describe** pattern misapplied to a **dictionary** moment. DreamCatcher should not spend like a generative workshop for a thesaurus glance.

**Acceptance:** Word menu → one History card in &lt; latency of a single local call → writer copies one word without multi-card scanning.

### 5.2 Expand cost — **Default down, capability up**

Expand *should* be expensive when the writer asks for substantial multi-variant expansions of a long beat. It should *not* be expensive by invisible default.

| Lever | Decision |
|-------|----------|
| Default N | 2 |
| Max N | 5 (unchanged) |
| maxTokens | Keep substantial headroom; scale when N&gt;1 if needed |
| Bible | Keep short=full / long=slim |
| UX | Label `Generate 2 cards` · optional “heavy” hint when length slider high |

**Do not** gut Expand quality to save tokens — that destroys the job. Cut **multiplicity** and **accidental full-bible-on-long-passage** (already largely done).

### 5.3 Sensory window + Replace — **Fix or quarantine**

This is the only item in the set that can **destroy prose the model never read** through a normal happy-path click.

**Best product resolution (preferred order):**

1. **Clamp apply range to windowed span** + honest card copy.  
2. Else **disable Replace** when `truncated === true`, leave Copy / Insert.  
3. Else full-document chunked Sensory with multi-card per chunk (large project — not Wave 2 default).

Until (1) or (2): treat Sensory Replace as **unsafe on long selections** in any user-facing quality bar.

### 5.4 Continuity success — **Template, not exception**

Continuity works because:

- Structured system prompt (not freestyle).
- Tail window matches “what did I just write vs Bible.”
- Slim Bible.
- Replace hard-blocked.
- Track promises bridges to a lightweight checklist without manuscript mutation.

**Export this pattern** to Feedback and Shrink (advisory class). Do not export Replace to them. Do not import Sensory’s “rewrite power without scope honesty.”

Remaining Continuity work is **hygiene** (excludeFromAi, freeze), not re-architecture.

### 5.5 Brainstorm defaults — **3 cards, show context, confirm Bible**

| Default | Decision |
|---------|----------|
| Cards | **3** (range 1–6, remember last) |
| Context line | Always visible |
| Add to Bible | Confirm |
| Empty selection | Allowed |
| Spec | Document 1–6 / default 3 (or “last used”) |

Default 5 optimizes for “AI feels generative” at the expense of offline users and scan fatigue. Default 3 optimizes for **decision-ready shortlists**. Surprise Me can still bump temperature; it need not bump count.

---

## 6. Product questions (need explicit owner answers)

Resolvable defaults are proposed above; these still warrant a product stamp.

| ID | Question | Recommendation | Alternatives |
|----|----------|----------------|--------------|
| **Q1** | Should Related Words ever show Replace / purple diff? | **No** (Copy primary; Replace only if single-token output heuristic). | Soft Replace with confirm “Replace word with entire list?” |
| **Q2** | Describe Insert: after range or cursor? | **Cursor Insert** (keep). Expand owns after-range. | Insert-after when range known for Describe too (more Rewrite-like). |
| **Q3** | Per-tool Use Story Bible for spark? | **No for v1** (master toggle only). | Per-tool toggles if writers complain about Brainstorm vs Expand needs. |
| **Q4** | Brainstorm default 3 vs 5? | **3**, remember last. | Keep 5 for “exploration-first” brand; add thrifty profile. |
| **Q5** | Force single-card Related Words always? | **Force 1** on word-menu path; allow 1–3 on Describe preset. | Always 1 everywhere. |
| **Q6** | Sensory when truncated: clamp range vs block Replace? | **Clamp range + banner** (keeps Replace useful). | Block Replace entirely when truncated (safer, less useful). |
| **Q7** | Names Brainstorm → Character or Key Details? | **Key Details** default; promote to Character on confirm. | Keep Character as an explicit promote option. |
| **Q8** | Feedback → Promise tracker? | **No** (Continuity-only). | Separate “Craft notes” list later. |
| **Q9** | Continuity: remove Insert notes? | **Keep** labeled Insert notes. | Copy-only strict mode in settings. |
| **Q10** | Shrink: real chapter mode or rename to passage? | **Rename honesty now**; chapter mode P2. | Invest immediately in multi-chunk chapter beats. |
| **Q11** | Expand default 2 vs 1 vs 3? | **2**. | 1 for thrift-max; 3 for parity with Describe. |
| **Q12** | Quick Edit: hard window or full text + completeness gate? | **Completeness gate on Replace** + soft-warn; window only if provider context forces. | Always window like Sensory (but then must clamp range). |

---

## 7. What “best for the user” means here

A writer mid-scene wants:

1. **Synonym in 1 second** — Related Words, one card, Copy.  
2. **Richer paragraph options** — Describe ×3, Insert or Replace.  
3. **Longer beat without plot change** — Expand ×2, Preview/Replace/Insert after.  
4. **Idea spray without wrecking chapter** — Brainstorm ×3, Keep, maybe Add to Bible with confirm.  
5. **“Does this contradict my world?”** — Continuity, Copy/Track, never Replace.  
6. **“Make this smell like rain”** — Sensory that only rewrites what it saw.  
7. **“Do this exact edit”** — Quick Edit that won’t replace 2000 words with 400.  
8. **Quick critique / beats** — Feedback / Shrink as notes, not false rewrites.

If any tool violates (5)–(7), delight elsewhere does not compensate. Continuity already models the safe advisory path; Sensory must model safe rewrite; Related Words must model thrift; Expand/Brainstorm must model honest cost defaults.

---

## 8. Out of scope (this design note)

- Rewrite preset deep redesign (separate design doc if needed).  
- Write Auto / Keep & continue economics.  
- Cloud router maxTokens strip (cross-cutting AI routing).  
- Full Draft/Canvas integration beyond Shrink handoff intent.  
- Implementation patches (Wave 3 / engineering).

---

## 9. Summary table (opinionated)

| Tool | Keep? | Biggest change | Priority |
|------|-------|----------------|----------|
| **Related Words** | Yes | Cards=1; isolate craft; Copy-first | P1 |
| **Expand** | Yes | Default cards 2; cost honesty | P1 |
| **Describe** | Yes | Preset/senses honesty; RW isolation | P1/P3 |
| **Brainstorm** | Yes | Default 3; On:; Bible confirm | P1/P2 |
| **Sensory** | Yes after fix | Window ≡ Replace range | **P0** |
| **Quick Edit** | Yes | Long-selection Replace safety | P1 |
| **Feedback** | Yes | Structure + window bias | P2 |
| **Shrink Ray** | Yes | Scope honesty / chapter mode | P2 |
| **Continuity** | **Yes — protect** | excludeFromAi + freeze only | P1 hygiene |
| **Promises** | Yes | Tighter extract + attribution | P2 |

---

## 10. Meta

| | |
|--|--|
| Role | Product + engineering design discussant |
| Inputs | HOW-IT-SHOULD-WORK · feature audits 03 & 04 |
| Output | Design decisions + priorities + open questions |
| Code changes | **None** |

*End of Wave 2 design note `02-spark-extras-design.md`.*
