# Design discussion: Write + Rewrite

**Status:** Product + engineering design board  
**Inputs:** [HOW-IT-SHOULD-WORK.md](../../HOW-IT-SHOULD-WORK.md), [01-write.md](../features/01-write.md), [02-rewrite.md](../features/02-rewrite.md)  
**Date:** 2026-08-02  
**Scope:** Decisions only — no implementation in this doc

---

## Product intent recap

DreamCatcher’s north star is fixed:

```
Intent → Propose → Review → Apply (or not)
```

The manuscript is **sacred**. AI never silently rewrites prose. History is the inbox. Offline is honest. Bible is opt-in context. Source freeze prevents “Replace wiped the wrong place.”

**Write** is the heart of the app: continue-from-cursor (Auto / Guided / Tone Continue) with a strong coherence stack (lookback + Bible + chapter continuity + prior books). **Tone Restyle** is a selection rewrite sibling that lives under Write’s Tone panel but behaves like rewrite-class apply (Replace / Preview).

**Rewrite** is the craft scalpel: freeze a selection → multi-variant proposals → Preview (purple) → Replace or Insert after. Card counts are real. Soft limits exist so token budgets don’t explode on multi-page selections.

**Trust failures matter more than feature gaps.** A wrong lookback that Inserts at the caret while the model wrote from chapter-end, or a Replace that deletes un-rewritten tail text, is worse than missing a preset — it teaches the writer that AI is dangerous.

Both audits show the **trust loop skeleton is correct**: generation lands only in History; apply is explicit; cancel works; offline gating is real. The problems are **soundness of context**, **honesty of “Looked at”**, and **Replace/Preview integrity** under windowing and mid-edit edits.

---

## Write decisions

### W1 — Lookback ignores cursor (end-of-doc only)

**Finding:** `getRecentEditorText` takes the last ~1800 words of the **entire** document. Mid-chapter cursor + Insert at caret → model continues from chapter end; splice is incoherent. Audits rate this high; HOW §4.4 says “text before cursor / end of doc.”

#### 1. Right approach for the user?

**No.** End-of-doc lookback is right for the common “drafting at the bottom” path and matches typical long-context drafting. It is **wrong** as the only strategy: writers revise, insert scenes mid-chapter, and hop around. Current behavior is a silent trust break — the tool “works” but produces the wrong next beat relative to where they are.

#### 2. Alternatives

| Option | Pros | Cons |
|--------|------|------|
| **A. Strict before-cursor** (last N words of text before caret) | Matches mental model; Insert lands where model thought | Sparse if caret is near doc start; less “chapter voice” from later polish |
| **B. Hybrid** (prefer before-cursor; if &lt; min words, pad from doc end *after* a clear separator / or from nearest prior section) | Robust openings mid-doc | Slightly more complex; need careful prompt labeling |
| **C. Keep end-of-doc** + UI warning when caret not near end | Cheap | Still wrong when user ignores warning; warning fatigue |
| **D. Dual mode** (“Continue from cursor” vs “Continue from chapter end”) | Explicit power | Cognitive load; splits the primary Write button story |

#### 3. Recommended product decision

**Hybrid, default before-cursor (Option B with A as core):**

- Primary window: last **~1500–1800 words before the cursor** (preserve the product’s intentional long lookback vs HOW’s 400–600 — see Cross-cutting C1).
- If before-cursor has fewer than ~200 words, **pad** with additional earlier text (still before cursor), then if still sparse use empty-doc / sparse-branch prompt language — do **not** silently pull prose *after* the cursor into “recent” (post-cursor is future; spoils continuity for mid-doc insert).
- Exception: if selection is empty **and** caret is at (or within a few nodes of) document end, behavior equals today’s end-of-doc path.
- Unit-test pure windowing with fixtures (caret mid-chapter, start, end, empty).

Do **not** invent a second toolbar mode unless usability testing shows hybrid still confuses people.

#### 4. Priority

**P0.** This is the highest-frequency Write path and a direct “AI is wrong” failure at the caret. Fix before polish features.

---

### W2 — Stale Restyle `pendingToneSource` across document switch

**Finding:** Write audit: Tone panel freezes selection into `pendingToneSource`; document switch may not clear it (rewrite audit claims tone is cleared with rewrite/spark — **verify at implement time**; treat as product requirement either way). Stale `sourceFrom`/`sourceTo` on another doc → Replace risk.

#### 1. Right approach?

**No** if uncleared. HOW §1.3: document switch clears pending sources. Cross-doc numeric ranges are a data-integrity foot-gun.

#### 2. Alternatives

- Clear all pending sources (`rewrite`, `spark`, `tone`) on `selectDocument` / project switch (required baseline).
- Additionally: re-validate range text ≡ `beforeSnippet` before Replace/Preview (shared with Rewrite — Cross-cutting C3).
- Persist pending only per document id (map) — more complex; usually unnecessary if clear-on-switch is solid.

#### 3. Recommended decision

**Clear on document and project switch** for every pending source store, including `pendingToneSource`. Defense in depth: Replace integrity check (C3). No per-doc pending map in v1.

#### 4. Priority

**P0** if still uncleared in code; **P1** verification-only if rewrite path already clears tone and Write audit is stale. Product requirement is non-negotiable either way.

---

### W3 — Unlinked active document injects all outline chapters as “prior”

**Finding:** `activeIdx = outlineChapters.length` when active doc is not outline-linked → every outline chapter treated as prior, including **future** chapters. Spoilers / wrong era.

#### 1. Right approach?

**No.** Continuity should never invent a position that dumps future plot into the prompt. Silent spoiler injection is a worse failure than “no continuity.”

#### 2. Alternatives

| Option | Pros | Cons |
|--------|------|------|
| **A. Inject nothing** when unlinked | Safe default | Series writers lose free continuity until they link |
| **B. Only chapters marked complete / earlier by sort without “active position”** | Heuristic | Ambiguous without outline index |
| **C. Nearest prior by tree order** among docs, not outline | Works without outline | Weaker story structure |
| **D. Prompt user once** “Link this chapter?” | Explicit | Friction on first Write |

#### 3. Recommended decision

**A + soft invite:** When active doc is not outline-linked, **inject no chapter continuity**. Optionally show a one-line History chiclet or settings hint: “Link this document in the outline for chapter continuity.” Prefer safety over cleverness.

#### 4. Priority

**P0.** Wrong continuity is hard for the user to detect and can permanently taint multi-card batches they Insert.

---

### W4 — Long lookback (1800) vs HOW §4.4 (400–600) + slim Bible drops styleSample

**Finding:** Product intentionally drifted to ~1800 lookback (typical). Slim Bible triggers at lookback ≥400 words → with 1800 lookback, **almost always slim** → styleSample / synopsis / braindump / beats dropped while Style chiclet may still show.

#### 1. Right approach?

**Long lookback: yes for the user.** 500 words is often too short for chapter voice and mid-scene continuity. Audits and HOW-IT-WORKS already treat 1800 as accepted; HOW-IT-SHOULD-WORK is lagging.

**Slim dropping styleSample: no.** Voice contract is highest-leverage context per token. Dialogue-only lookback + no styleSample → generic model voice exactly when the writer most needs style.

#### 2. Alternatives

- Keep 1800 lookback; always inject **clipped styleSample** (e.g. ≤80–120 words) in slim mode for Write (and rewrite-class).
- Slim only synopsis/beats/outline; keep style + key details + mention-gated cast.
- Raise slim threshold so short docs get full Bible (less important if style always-on in slim).
- Dual budget: “voice block” (style + key details) never cut by slim; “plot block” slims.

#### 3. Recommended decision

1. **Officialize lookback band 1500–2000 (target ~1800)** in HOW-IT-SHOULD-WORK; stop thrashing audits against 500.
2. **Slim keeps a short styleSample always** when Bible is on and chiclet not excluded — fixed small budget.
3. Chiclets must match inclusion set (W5).

#### 4. Priority

**P1** for always-on slim styleSample + chiclet honesty. **P2** for doc alignment (HOW update) — important for team coherence, not user-facing.

---

### W5 — Chiclets over-claim “Looked at” under slim / mention-gating

**Finding:** Cards list Style / full cast / locations from `bible.chiclets()` even when format omitted them. Trust UI lies; Keep & continue excludes still work for future runs but education is wrong.

#### 1. Right approach?

**No.** Chiclets are the writer’s only lens into “what did AI see?” Dishonest chiclets break the trust loop’s Review step.

#### 2. Alternatives

- Emit chiclets from **same inclusion set** as the formatted block (preferred).
- Show all possible context but tag chips as `partial` / `not injected this run` (noisier).
- Hide Style when slim omitted it; keep cast chips only for mention-included + alwaysInclude.

#### 3. Recommended decision

**Inclusion-set chiclets only** for the generation that just ran. Keep & continue exclude list still keys off those ids. Optional later: “Available but not used” section — not v1.

#### 4. Priority

**P1.** Trust UX; pairs with W4. Not data-loss, but trains wrong mental model.

---

### W6 — Multi-card re-sends full continuity (up to ~20k words × N)

**Finding:** Bible + chapter continuity + prior books built once (good) but each card re-sends the full user prompt. Sequential N× cost/latency on local models is painful; wall-clock multiplies.

#### 1. Right approach?

**Partially.** One format per batch is correct engineering. N full continuity copies is honest (each variant needs context) but **over-budgeted** for multi-card Write on consumer GPUs/ollama.

#### 2. Alternatives

| Option | Pros | Cons |
|--------|------|------|
| Tighter Write continuity cap when `cardCount > 1` (e.g. 2–4k words) | Big win for local | Slightly weaker variants 2…N |
| Summarize prior chapters once per batch | Smaller tokens | Summary quality risk; extra call |
| Single shared “context prefix” caching if provider supports | Ideal | Ollama support uneven |
| Cap N to 3 when continuity huge | Simple | Fights card-count contract |

#### 3. Recommended decision

- Keep card count 1–5.
- When estimated prompt words exceed a threshold (e.g. &gt;6–8k), **auto-tighten chapter continuity** for the batch (prefer newest priors) and surface a quiet note in settings or card meta: “Continuity compressed for multi-card.”
- Do not add a second AI summarize call in v1 (latency + offline complexity).
- Optional later: show “~Xk context words” in Write settings for power users.

#### 4. Priority

**P2.** Cost/latency, not correctness. Local-first users will feel it; cloud users less so.

---

### W7 — Write “Use Story Bible” forces master Bible off

**Finding:** Toggle calls both `setUseStoryBible` and `setBibleEnabled`. Turning off for Write disables Bible for every tool.

#### 1. Right approach?

**No for per-tool mental model.** HOW says sync with master is OK for *enabling* discovery, but **two-way bind on off** is overshoot. Writers often want “Write without Bible noise this batch” while Rewrite still uses cast names.

#### 2. Alternatives

- Tool toggle only sets `useStoryBible`; master is sidebar-only.
- Turning off tool shows confirm: “Turn off Story Bible for all tools?” with [Write only] [All tools].
- One master toggle only; remove per-tool (simpler, less power).

#### 3. Recommended decision

**Per-tool off, master independent.**  
- Write `useStoryBible` AND master `enabled` both required to inject (current AND semantics keep).  
- UI must **not** call `setBibleEnabled(false)` when unchecking Write’s toggle.  
- Checking Write’s toggle when master is off may offer “Enable Story Bible globally?” once — optional delight.

#### 4. Priority

**P1.** Surprising global state change from a tool settings panel.

---

### W8 — Tone Restyle: thinner context, hybrid routing, Keep & continue behavior

**Findings:**

- Restyle omits prose craft, Write key details, chapter/prior continuity.
- `toneRestyle` not in hybrid routable tools → always local default.
- Keep & continue only on `write` cards; after Tone **Continue**, re-runs Auto and **drops tones**.

#### 1. Right approach?

**Thinner Restyle context: mostly yes.** Restyle is selection-local: preserve plot facts, change voice. Full chapter continuity can dilute the restyle task and bloat tokens. **But** missing key details / slim style is a real voice risk (same as W4).

**Hybrid routing gap: no.** Restyle should follow rewrite-class or write routing, not fall through to accidental local-only.

**Keep & continue drops tones: acceptable default, surprising power-user edge.** HOW says Keep & continue = Insert + Auto. Document in UI; optional “continue in same tones” later.

#### 2. Alternatives

- Restyle = pure local rewrite (status quo) + document in panel microcopy.
- Restyle inherits slim Bible style + Write key details; still no 20k chapter dump.
- Map `toneRestyle` routing to `rewrite` or `write` in hybrid matrix.
- Store last tones on card; Keep & continue offers preserve.

#### 3. Recommended decision

1. **Intentional thin Restyle** for chapter/prior blocks — keep.
2. **Inject clipped styleSample + optional Write key details** when Bible/key details on.
3. **Hybrid-map `toneRestyle`** with rewrite-class tools.
4. **Keep & continue stays Auto** in v1; microcopy on Tone Continue cards: “Keep & continue switches to Auto.” Optional P3 tone-preserve.

#### 4. Priority

**P1** hybrid routing. **P1** style/key details on Restyle. **P3** tone-preserving Keep & continue.

---

### W9 — Empty-editor chips, “3 Openings” mutates `cardCount`, proseModeAutoModel, batch silence

#### Empty chips (Rough Draft / 3 Openings / Chat About an Idea)

- **Right for delight?** Yes as progressive shortcuts; they exceed HOW §10.2 but serve zero-setup joy.
- **Decision:** Keep chips; update HOW to list them as allowed first-run affordances. Prefer not to regress to bland “Write · Guided · Open Bible” only — can *add* Open Bible as fourth chip if space.

#### “3 Openings” → `setCardCount(3)`

- **Right?** No. Side-effecting persisted settings from a one-shot chip is rude (user had cards=1, chip permanently forces 3).
- **Decision:** One-shot `cardCount` override on `runWrite` options; do not persist.
- **Priority:** **P2.**

#### `proseModeAutoModel` always on, no UI

- **Right?** Risky for mid-project surprise model swaps.
- **Decision:** Checkbox under Prose Mode: “Prefer matching local model” (default on for new users OK; power users opt out).
- **Priority:** **P2.**

#### Silent partial batches

- **Right?** No. Fail cards exist but aggregate silence when History is collapsed loses trust.
- **Decision:** Toast if any card failed or zero completed: “2 of 5 Write cards failed — check History.”
- **Priority:** **P1** (shared with Rewrite).

#### Restyle CTA enabled without selection

- **Decision:** Disable when no live/frozen selection; title explains Continue vs Restyle.
- **Priority:** **P3.**

#### Premise gated on Style chiclet exclude

- **Decision:** Separate premise/braindump exclude key (or always include premise when Bible on unless dedicated exclude). Cross-tool prompt fix.
- **Priority:** **P2.**

---

### W10 — Dual Tone modes (Continue + Restyle) vs HOW §3.1 single “Tone Shift”

#### 1. Right approach?

**Yes — dual modes are better product.** Continue-from-end vs Restyle-selection match real writer intents; single “Tone Shift” was underspecified. Align docs to code.

#### 2–3. Decision

Update HOW-IT-SHOULD-WORK §3.1 to document both CTAs; keep labels as implemented. No merge back into one mode.

#### 4. Priority

**P2** (documentation). Implementation is already the right design.

---

## Rewrite decisions

### R1 — Windowed generation + full-range Replace (deletes un-rewritten tail)

**Finding:** Model sees first ~1200 words; History Replace uses **full** selection range; accepting Replace **deletes the tail**. Documented as “known quirk” — product-unsafe. Highest severity trust break in either audit.

#### 1. Right approach for the user?

**Absolutely not.** Documenting a data-loss foot-gun does not make it acceptable. “Propose → Review → Apply” assumes Apply means “apply what I reviewed,” not “apply a head rewrite over the whole highlight.” This violates manuscript sacred.

#### 2. Alternatives

| Option | Pros | Cons |
|--------|------|------|
| **A. Replace/Preview only the window range** (store `windowFrom`/`windowTo` or recompute offsets) | Matches model output; safe default | Writer may think whole selection changed; need clear partial badge |
| **B. Disable Replace when truncated**; allow Copy / Insert after / explicit “Replace head only” with confirm | Maximum safety | Friction on long selections |
| **C. Confirm modal** listing words in selection vs words rewritten | Explicit consent | Dialog fatigue if common |
| **D. Chunked multi-pass** covering full selection before Replace enabled | Full coverage | Latency, stitch quality, complexity |
| **E. Raise window to full selection** with hard token fail | Simple mental model | Local models choke; 6k soft limit meaningless |

#### 3. Recommended product decision

**Primary policy: A + interim honesty (B/C guards):**

1. **Store window metadata on the card:** `truncated`, `windowWords`, `windowFrom`/`windowTo` (or equivalent), `beforeWindow` for diff.
2. **Replace and Preview target the window range**, not the full selection, when truncated.
3. **Card badge always when truncated:** “Partial · first ~N words.”
4. **Before snippet / panel “On:”** show windowed scope, not full multi-page illusion.
5. **Optional advanced:** “Replace entire selection with this rewrite” behind confirm that states tail will be **removed** (escape hatch for writers who selected too much on purpose).
6. **Chunked full rewrite (D)** is a later product, not a blocker for making Replace safe.

**Minimum ship gate:** Never full-range Replace when `truncated === true` without an explicit dangerous confirm. Until window offsets ship, **disable Replace** on truncated cards (Copy + Insert after remain).

#### 4. Priority

**P0.** Data loss on Apply is the worst class of bug in a writing app. Blocks “typical” claims until fixed.

---

### R2 — Silent truncation between 1201 and 5999 words

**Finding:** Toast only at ≥6000; window at 1200. Typical chapter sections truncate silently (prompt-internal note only).

#### 1. Right approach?

**No.** Soft-limit table promised warn + truncation note **or** ask to shrink. Silent window is invisible intent mismatch.

#### 2. Alternatives

- Toast on any `truncated`.
- Panel pre-run: “Will use first 1200 of M words.”
- Confirm dialog only above soft limit (6k); toast below.

#### 3. Recommended decision

- **Always toast** (or non-modal banner on History card) when truncated.
- **Panel freeze chip** shows word count + “first N used” before Generate.
- Soft limit 6k remains “this is large; consider shrinking selection” (stronger copy), not the first time the user learns about windowing.

#### 4. Priority

**P0** with R1 (honesty layer). Even if window-range Replace ships first, silent truncate remains a Review-step failure.

---

### R3 — Preview/Replace without range integrity; Preview clear restores generation-time snapshot

**Findings:**

- No compare of live `doc.textBetween(from,to)` to `beforeSnippet`.
- Preview overwrites live range with AI text; Clear restores **card** `beforeSnippet`, wiping intermediate edits.

#### 1. Right approach?

**No.** Preview marketed as “try before commit” must not clobber post-generation edits. Stale ranges after restructure are a classic silent corruption path.

#### 2. Alternatives

| Option | Pros | Cons |
|--------|------|------|
| **Integrity check** before Preview/Replace | Blocks wrong apply | User must re-select |
| **Decoration-only Preview** (mark without replacing doc text) | Eliminates clear-restore class | Harder Tiptap work; may not feel “in place” |
| **Snapshot live text on Preview enter**; Clear restores that snapshot | Fixes mid-preview edits | Still wrong if they edited *before* preview without check |
| **Integrity + snapshot** | Defense in depth | Slightly more code |

#### 3. Recommended decision

**Near term:** Integrity check — if live range text ≠ `beforeSnippet` (normalized whitespace-tolerant compare), **block** Preview/Replace with: “Passage changed — re-select or use Insert/Copy.”

**Preview model:** Prefer moving to **decoration-only / non-destructive overlay** (HOW §8.3 spirit) as the durable fix; until then, snapshot live text when Preview **enters**, and Clear restores that snapshot (not a stale card field if they differ).

#### 4. Priority

**P0** integrity check (cheap, high safety). **P1** non-destructive Preview architecture.

> **Status 2026-09-25 (PR #60):** resolved differently: the Preview is now a ProseMirror **decoration**, not document text. The original stays in the chapter (hidden) and the rewrite is drawn over it as a purple, read-only widget, so a Preview is never saved, journaled or exported, and Clear never writes anything back. It closes itself when the chapter is left or reloaded, or when the hidden original is edited. See `HOW-IT-WORKS.md` §12 and `src/lib/rewritePreview.ts`.

---

### R4 — Purple diff: deletions hidden; full before vs windowed after

**Finding:** Diff shows only adds in purple; dels dropped. Long selection LCS vs short rewrite is misleading/expensive (guard falls back to whole-block).

#### 1. Right approach?

**Partial.** Purple adds make a “what changed” scan possible; **hiding deletions** violates HOW §8.3 and under-reports cuts (Shorter preset). Full-vs-windowed diff is actively misleading under R1.

#### 2. Alternatives

- Struck/muted deletions on card.
- Diff `beforeWindow` vs `content` when truncated.
- Side-by-side for very large diffs; skip LCS when over cell budget with honest “too large to diff inline.”

#### 3. Recommended decision

1. Show **deletions** struck/muted.
2. Diff **windowed original vs output** when truncated (requires `beforeWindow` on card).
3. Keep purple as brand for inserts/changes.

#### 4. Priority

**P1.** Review quality; depends on R1 metadata.

---

### R5 — No “On: …” frozen source on Rewrite panel; palette doesn’t freeze

**Finding:** Describe/Expand show source snippet; Rewrite does not. Command palette opens tool without freeze.

#### 1. Right approach?

**Missing UX, not wrong engine.** After selection collapses, writer loses confirmation of target. Palette skip freeze is a real foot-gun.

#### 2–3. Decision

- Show **On: [snippet] · M words** (+ Partial if would window) on Rewrite panel and floating panel — same pattern as Describe.
- Palette open runs the same freeze path as toolbar `openPanel`.

#### 4. Priority

**P1.** Cheap trust; prevents wrong-source runs.

---

### R6 — Cursor-expand vs “Select text to rewrite”; position math risk

**Findings:** `allowCursorExpand: true` conflicts with §3.2 empty-selection copy. Cursor expand uses string length as PM position delta → possible wrong `to` with nested nodes.

#### 1. Right approach?

**Cursor expand is user-friendly for toolbar Rewrite without a highlight**, but it must be **honest in copy** and **correct in positions**. Silent wrong ranges are worse than requiring selection.

#### 2. Alternatives

- Require intentional selection only (`allowCursorExpand: false`).
- Keep expand; update copy to “selection or current sentence.”
- Fix PM position mapping; soft highlight expanded sentence before run.

#### 3. Recommended decision

**Keep cursor-sentence expand** for toolbar primary (low friction), with:

1. UI copy: “Uses selection, or the sentence at the cursor.”
2. **Correct ProseMirror mapping** for expand ranges (P1 correctness).
3. Flash/select the expanded range briefly so the writer sees the scope.
4. HOW §3.2 updated to allow tool opt-in expand (already in §1.3).

#### 4. Priority

**P1** position math. **P2** copy/HOW. Expand as feature: keep.

---

### R7 — `keepOriginalStyle` ineffective under slim; prompt instruction conflicts

**Findings:** Slim at ≥400w selection drops styleSample while keep-style claims Bible style. Shorter/Longer presets stack with lengthMode; Author Style + keepOriginalStyle; tone tags bare.

#### 1. Right approach?

**keepOriginalStyle without styleSample: wrong.** Author Style celebrity names conflict with “don’t invent celebrity style when styleSample empty” spirit.

#### 2–3. Decision

1. **Always inject clipped styleSample** for rewrite-class when Bible on (same as W4) — makes keep-style real.
2. **Length precedence:** If preset is builtin shorter/longer, **force lengthMode** to match (or hide lengthMode for those presets). If custom/rephrase, lengthMode wins. Prompt states single length intent.
3. **Author Style:** Prefer “match style sample / heightened literary register of the passage”; if keeping named styles (Hemingway…), gate with disclaimer and disable or soften when `keepOriginalStyle` is on.
4. Tone tags: one sentence of application instruction in prompt (“Shift atmosphere toward: … without changing plot facts”).

#### 4. Priority

**P1** styleSample in slim for rewrite. **P2** length/style precedence cleanup. **P2** Author Style product language.

---

### R8 — Whitespace normalization flattens Original in prompt

**Finding:** Window joins words single-spaced; paragraph structure lost → flatter model output applied over structured selection.

#### 1. Right approach?

**Wrong for prose craft.** Word budget can use whitespace-normalized **counts** without destroying **prompt text** structure.

#### 2–3. Decision

Window by word count on normalized metrics, but pass **structure-preserving** original text (paragraph breaks retained) into the prompt fence. Same for Restyle/Describe/Expand if they share `selectionBudget`.

#### 4. Priority

**P1.** Quality of every rewrite; shared module fix.

---

### R9 — Busy mid-batch editable controls; dual card-count widgets; no Retry; batch silence

#### Busy controls

- Settings snapshotted at run start but UI still editable → lies.
- **Decision:** Disable card count / length / tone while `activeAbort`.
- **Priority:** **P2.**

#### Dual card-count (segment + checkbox 1↔3)

- **Decision:** One control — segmented 1–5 only. Remove redundant checkbox or make it a pure mirror with no special 1↔3 logic.
- **Priority:** **P2.**

#### Retry / batch toast

- **Decision:** Toast on non-abort failures (shared with Write). Optional Retry reuses stored source + preset (nice-to-have).
- **Priority:** **P1** toast; **P3** Retry.

---

### R10 — Soft limit 6k vs hard window 1200 numbers

#### 1. Right approach?

**Two different concepts mixed in messaging.** Soft limit = “selection is huge.” Hard window = “model only sees first N.” Product table implied they were one story.

#### 2–3. Decision

- Keep **window ~1200 words** for offline token safety unless measurement shows local models can take more for rewrite quality (then raise carefully, e.g. 1500–2000).
- **Do not** pretend soft limit 6k means model sees 6k.
- UI copy: “Selections over ~1200 words use the beginning only (Partial). Over ~6000 words we recommend shrinking.”

#### 4. Priority

**P1** copy + panel numbers; **P2** whether to raise window (engineering experiment, not a moral decision).

---

## Cross-cutting (lookback, windowing, Replace integrity)

### C1 — Lookback philosophy (Write) vs windowing (Rewrite)

These are **different tools with different correct windows**:

| | Write | Rewrite / Restyle |
|--|-------|-------------------|
| Role | Continue the story | Transform a passage |
| Correct window | Text **before cursor** (long, ~1800w) | Selection (or sentence), **budget-capped** |
| Apply | Insert at caret | Replace **what the model rewrote** |
| Continuity extras | Chapter + prior books | Usually none / slim Bible |

**Decision:** Do not unify into one “recent text” helper with the same semantics. Share **utilities** (word clip, PM mapping, integrity checks) but keep product policies separate.

Officialize:

- Write lookback: **before-cursor, ~1800 words**, empty-doc opening branch.
- Rewrite window: **first N words of selection**, N≈1200, always honest in UI; Replace matches window.

---

### C2 — Slim Bible + styleSample (shared)

Both tools slim at ≥400 words of relevant text and currently drop styleSample.

**Decision:** Introduce a **voice budget** shared helper:

- Slim mode may drop synopsis/beats/outline/long braindump.
- **Never drop** (when enabled and not chiclet-excluded): clipped styleSample, key details (compact), alwaysInclude cast, magic rules as today.
- Chiclets = inclusion set (W5).

Applies to Write, Rewrite, Tone Restyle, and likely Describe/Expand (out of scope here but same principle).

---

### C3 — Replace / Preview integrity protocol (shared)

Any card with `sourceFrom`/`sourceTo` + `beforeSnippet` must:

1. **Validate** live range ≈ before (normalized) before mutate.
2. **Match apply range to generation scope** (window vs full — R1).
3. **Clear pending sources** on document/project switch (W2).
4. **Never synthesize** `0…len` ranges from text alone (already correct — keep).
5. Preview: non-destructive (decoration-only, shipped PR #60).

This is the **manuscript sacred** engineering checklist for selection tools.

---

### C4 — Multi-card batch UX (shared)

- Shared AbortController: keep.
- Sequential generation: keep (abort-friendly).
- On any non-abort failure: **toast summary**; failed cards remain in History.
- Disable settings that look “live” mid-batch.
- Variant differentiation line: keep; temperature jitter is optional P3, not required for v1 quality bar.

---

### C5 — Hybrid routing consistency

Selection-rewrite tools (`rewrite`, `toneRestyle`, expand/describe as applicable) must appear in `HYBRID_ROUTABLE_TOOLS` with intentional defaults — no silent local-only fallthrough for siblings of Write.

---

### C6 — Doc debt (HOW-IT-SHOULD-WORK)

Update should-work to match accepted product reality so future audits don’t thrash:

- Write lookback band 1500–2000 / before-cursor.
- Dual Tone modes.
- Honest prose mode labels (Literary / …).
- Empty chips as delight shortcuts.
- Rewrite: window honesty, Replace = generation scope, cursor-expand opt-in language.
- Soft limit vs hard window distinction.

**Priority:** **P2** (process health).

---

## Recommended priority order (numbered, P0 first)

1. **P0 — Rewrite: safe Replace under truncation (R1)**  
   Never delete un-rewritten tail. Window-range Replace/Preview + card partial badge; interim disable Replace if truncated until offsets exist.  
   *Why:* Direct manuscript destruction on Apply — violates north star.

2. **P0 — Rewrite: honest truncation signal (R2)**  
   Toast + panel “first N of M” whenever windowed, not only at 6k.  
   *Why:* Review step requires knowing what was proposed.

3. **P0 — Write: cursor-relative lookback (W1)**  
   Before-cursor window with end-of-doc equivalence when caret at end.  
   *Why:* Heart-of-app path; Insert/model mismatch is daily trust damage.

4. **P0 — Write: unlinked doc continuity (W3)**  
   No chapter continuity when active doc not outline-linked (no future spoilers).  
   *Why:* Silent wrong-plot injection.

5. **P0 — Replace/Preview integrity check (R3 / C3)**  
   Block apply when live text ≠ beforeSnippet; clear all pending sources on doc switch (W2).  
   *Why:* Prevents stale-range corruption; shared by Rewrite + Restyle.

6. **P1 — Slim Bible always keeps clipped styleSample (W4 / R7 / C2)**  
   Voice contract for Write + rewrite-class.  
   *Why:* Highest quality-per-token fix under long lookback / long selections.

7. **P1 — Inclusion-set chiclets (W5)**  
   “Looked at” matches prompt.  
   *Why:* Trust loop Review honesty.

8. **P1 — Rewrite panel “On:” + palette freeze (R5); structure-preserving window text (R8)**  
   *Why:* Scope clarity + prose structure quality.

9. **P1 — Cursor-expand ProseMirror positions (R6); purple diff dels + windowed before (R4); non-destructive Preview (R3 rest — done PR #60)**  
   *Why:* Apply/diff correctness after R1.

10. **P1 — Write Bible toggle not master-off (W7); toneRestyle hybrid route + style/key details (W8); batch failure toasts (W9/R9)**  
    *Why:* Settings trust + routing parity + visible failures.

11. **P2 — Continuity multi-card budget (W6); one-shot cardCount for chips (W9); proseModeAutoModel UI; length/preset precedence (R7); busy lock controls (R9); dual count UI cleanup; HOW doc alignment (C6, W10); soft limit copy (R10)**  
    *Why:* Polish, cost, and team coherence — not data loss.

12. **P3 — Tone-preserving Keep & continue; Restyle disabled sans selection; Retry on rewrite cards; Author Style language; temperature diversity; premise chiclet split**  
    *Why:* Edge delight / cleanup after the trust bar is green.

---

## Explicit product questions for the human

Answer these to lock intent; recommended defaults are in brackets.

1. **Write lookback:** Confirm **before-cursor ~1800 words** as official (replacing HOW 400–600), with no post-cursor padding? **[Yes — recommend]**

2. **Unlinked chapters:** Confirm **no chapter continuity** until the open doc is outline-linked (vs tree-order heuristic)? **[Yes — empty until linked]**

3. **Truncated Rewrite Replace policy:** Prefer **(A)** Replace only the windowed head by default, with optional confirmed “replace entire selection,” vs **(B)** always disable Replace when truncated? **[A with dangerous confirm escape]**

4. **Chunked full-selection rewrite:** Is multi-pass covering the whole highlight a **v1 requirement** or **later**? **[Later — safety first]**

5. **Rewrite window size:** Keep **1200** or raise toward **1500–2000** for quality if local models allow? **[Keep 1200 until measured; honesty first]**

6. **Cursor-expand Rewrite:** Keep “sentence at cursor” or require explicit selection always? **[Keep expand + honest copy + flash range]**

7. **Tone Restyle context:** Confirm **no chapter/prior blocks**, but **yes** clipped style + Write key details? **[Yes]**

8. **Keep & continue after Tone Continue:** Stay Auto-only, or invest in “continue in same tones”? **[Auto-only v1; microcopy]**

9. **Use Story Bible toggle:** Confirm **per-tool only** (do not flip master off)? **[Yes]**

10. **Empty-editor chips:** Keep Rough Draft / 3 Openings / Chat, and update HOW? **[Keep + update HOW]**

11. **Author Style preset:** Keep celebrity labels, rewrite to style-sample-relative language, or both? **[Style-sample-relative primary; optional named as secondary flavor]**

12. **Non-destructive Preview:** Is decoration-only Preview worth a dedicated engineering slice this cycle, or integrity check + snapshot sufficient interim? **[Interim integrity+snapshot; schedule decoration-only as P1 follow-on]** → decoration-only Preview shipped in PR #60.

13. **Multi-card continuity compression:** Auto-tighten when prompt huge, or always show a user-facing “context size” control? **[Auto-tighten quietly first; optional size readout later]**

14. **Doc authority:** May we update HOW-IT-SHOULD-WORK in the same release train as P0 fixes so audits stop citing 500-word lookback and single Tone mode? **[Yes — strongly recommend]**

---

## Summary stance

| Area | Verdict |
|------|---------|
| Trust loop shell (History, no silent apply, cancel, offline) | **Keep — correct architecture** |
| Write coherence stack (Bible + chapter + series) | **Keep — ambitious and right for offline novel work** |
| Write lookback end-of-doc only | **Fix — before-cursor is non-negotiable** |
| Rewrite window + full Replace | **Fix immediately — product-unsafe** |
| Slim dropping styleSample | **Fix — voice is not optional filler** |
| Chiclet honesty | **Fix — Review depends on it** |
| Dual Tone modes / long lookback / empty chips | **Accept and document** |
| Chunked full rewrite / tone Keep & continue / Retry | **Defer until sacred-path is green** |

**Ship bar for “Write + Rewrite are trustworthy”:** items **1–5** in the priority list (all P0). Everything else improves quality and delight on a foundation that no longer ambushes the manuscript.
