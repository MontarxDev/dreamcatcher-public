# Feature audit: Write

**Scope:** Write tool — Auto, Guided, Tone Shift · Continue, Tone Shift · Restyle  
**Primary paths:** `src/domain/tools/runWrite.ts`, `toneShiftPrompt.ts`, `writeSettingsLogic.ts`, `assembleChapterContinuity.ts`, `src/domain/series/assemblePriorBookContinuity.ts`, `src/stores/writeSettings.ts`, `src/components/tools/write/*`, `src/domain/history/runGeneration.ts`  
**Intent docs:** `docs/plans/HOW-IT-SHOULD-WORK.md` (§1 trust loop, §3.1 Write, §4 memory), `HOW-IT-WORKS.md` §6  
**Audit date:** 2026-08-02  
**Method:** Read-only implementation review (no app source edits)

---

## What code actually does (detailed step-by-step for each mode)

### Shared infrastructure

#### Settings (`src/stores/writeSettings.ts` + `writeSettingsLogic.ts`)

| Setting | Default | Range / values | Persisted? |
|---------|---------|----------------|------------|
| `cardCount` | 3 | 1–5 | yes |
| `lengthPreset` | 150 | 50 / 150 / 300 / custom | yes |
| `customLength` | 200 | 40–600 | yes |
| `creativity` | 0.7 | 0–1 → temperature `0.3 + c×0.7` | yes |
| `proseMode` | `muse-1.5` (UI label **Literary**) | 4 craft profiles | yes |
| `keyDetailsEnabled` / `keyDetails` | true / `""` | session extras for Write | yes (enabled + text) |
| `useStoryBible` | true | AND’d with bible master `enabled` | yes |
| `proseModeAutoModel` | true | prefer installed Ollama tag on mode pick | yes |
| `guidedInstruction` | `""` | Guided text | **no** |
| `selectedTones` / `customTone` | [] / `""` | Tone Shift | **no** |
| `pendingToneSource` | null | Restyle freeze | **no** (always reset on rehydrate) |
| `dropdownPanel` / `settingsOpen` | menu / false | UI | **no** |

Lookback constants (product, not HOW §4.4 literal):

- `WRITE_LOOKBACK_WORDS = 1800` (band 1500–2000)
- Slim Bible when lookback words ≥ `400` (`WRITE_SLIM_BIBLE_LOOKBACK_THRESHOLD`)
- `writeMaxTokens(words) = max(120, round(words × 2.2))`

#### Entry points

1. **Toolbar primary** (`WriteButton`): click **Write** → `runWrite({ mode: "auto" })`
2. **Toolbar chevron / panel:** Auto | Guided | Tone Shift | Write settings
3. **More Tools / palette** (`panelOnly`): same options panel without primary split button
4. **History Keep & continue** (`HistoryCardView`): insert card text → `runWrite({ mode: "auto", excludeIds: card.removedChicletIds })` — only when `card.tool === "write"`
5. **Empty editor chips** (`DocumentEditor`): Guided shortcuts (“Rough Draft”, “3 Openings”, “Chat About an Idea”)

#### Generation pipeline (`runGeneration`)

1. Resolve Bible use: `input.useBible && bible.enabled` (or default to bible.enabled if `useBible` omitted)
2. Bible block: use prebuilt `bibleContext` if provided; else `formatForPrompt`
3. Chiclets: `bible.chiclets()` + `extraChiclets`, filtered by `excludeIds`
4. Full prompt: `"{bibleBlock}\n\nUser request: {userPrompt}"` when bible present
5. System: caller `system` **or** default fiction assistant; continuity append **only** if `useBible && !input.system`
6. History `addPending` → stream tokens → `completeCard` / `failCard`
7. **Never** mutates manuscript

Write paths pass custom `system` (`WRITE_SYSTEM_PROMPT` or restyle system), so the extra “Honor Story Bible…” append is **not** applied (already embedded in Write system / user stack).

---

### Mode A — Auto

**UI:** Primary Write button, or menu → Auto.

**`runWrite({ mode: "auto" })` sequence:**

1. Read settings: `cardCount`, `targetWordCount()`, `creativity`, `proseMode`, key details, `useStoryBible`
2. **Lookback:** If active doc has `excludeFromAi` → `recentText = ""`; else `getRecentEditorText(1800)` = **last 1800 whitespace-words of the full editor plain text** (document end, not cursor-relative)
3. Resolve tones (unused for Auto except empty list)
4. Instruction: settings `guidedInstruction` (unused for Auto mode line)
5. `slimBible = lookbackWords ≥ 400`
6. **Bible once per batch:** `formatForPrompt(excludeIds, { mode: slim|full, contextText: recentText })` when `useStoryBible && bible.enabled`
7. **Chapter Continuity once:** `assembleChapterContinuity({ activeDocId, outlineChapters, documents, excludeIds })`
8. **Prior-book continuity once:** if project is in a series and `injectPriorBooks`, assemble synopses + timeline (≤1200 words, newest prior first; timeline ≤300 extra)
9. Shared `AbortController` on history store
10. For `i in 0..cardCount-1`:
    - Build user prompt via `buildWriteUserPrompt` (mode `auto`)
    - `runGeneration({ tool: "write", label: "Write • Auto", system: WRITE_SYSTEM_PROMPT, bibleContext, extraChiclets: prior+chapter, temperature, maxTokens, manageAbort: false })`
    - Non-abort errors: swallow and continue remaining cards; abort: stop batch
11. Clear abort; return card ids

**`WRITE_SYSTEM_PROMPT` (exact):**

```
You are a fiction writing assistant. Write vivid prose only. Do not explain your choices.
Continue seamlessly from the recent prose; keep names, relationships, and world rules consistent.
Honor prior Chapter Continuity and series (prior-book) facts when provided.
Match the requested prose craft profile and established style.
```

**User prompt stack (Auto)** — `buildWriteUserPrompt`:

1. Prose mode craft line, e.g. Literary:  
   `"Prose mode Literary craft: literary, emotionally intelligent, character-interior, precise diction, avoid purple clichés, favor subtext and lived sensory detail."`
2. `Creativity: 0.xx (0=least, 1=most)`
3. `Target length: about N words`
4. Optional `Key details: …` (Write-session field, not Bible keyDetails)
5. If multi-card: `This is variant i+1 of N. Make it meaningfully different from other variants.`
6. Mode line:  
   `"Mode: Auto — continue the story naturally from the recent prose in the established voice. Output only the continuation, no preamble."`
7. Prior-book block (if any)
8. Chapter Continuity block (if any)
9. Recent prose fenced in `"""…"""` **or** empty-doc:  
   `"The document is empty — write a strong opening passage for a novel scene."`

**Apply path:** History **Insert** at cursor (`insertIntoEditor`). **No Replace** (`write` not on `HISTORY_REPLACE_ALLOWLIST`). **Keep & continue** available.

---

### Mode B — Guided

**UI:** Menu → Guided → instruction textarea → Generate (disabled if instruction blank or busy/offline).

**Runtime:** Same as Auto except:

- `mode: "guided"`
- Instruction: `options.instruction ?? settings.guidedInstruction`
- Mode lines:  
  `"Mode: Guided — follow these instructions exactly for what happens next:\n{instruction}"`  
  fallback if empty string reaches builder: `"Continue interestingly."`  
  plus `"Output only the new prose, no preamble."`
- Label: `"Write • Guided"`
- Still full coherence stack (lookback, Bible, chapter continuity, prior books)

Empty-editor chips force Guided with hard-coded instructions (and “3 Openings” also `setCardCount(3)` as a **side effect** on persisted settings).

---

### Mode C — Tone Shift · Continue in tone

**UI:** Tone panel → pick tags / custom → **Continue in this tone** (requires ≥1 tone).

**Runtime:** `runWrite({ mode: "toneShift", tones })` — **same** coherence assembly as Auto/Guided (Bible, chapter continuity, prior books, lookback, key details, prose mode, card count).

**User prompt:** `buildToneContinuePrompt` via `buildWriteUserPrompt` when `mode === "toneShift"`:

- Prose mode, creativity, target words, key details, variant line
- Mode line:  
  `"Mode: Tone Shift · Continue in tone — continue the story from the end of the recent prose, shifting into this tone: {toneList}. Do not rewrite earlier text. Output only the new continuation, no preamble."`
- Empty tones in prompt layer fall back via `toneListLabel` → `"subtle tonal shift"` (UI normally prevents empty)
- Continuity: prior-book + chapter blocks **joined** into single `continuityBlock` for tone continue
- Recent prose / empty opening (tone-aware opening copy)

**Label:** `"Write • Tone Shift · Continue"`  
**tool id:** still `"write"` → Insert + Keep & continue (not Replace)

Opening Tone panel **freezes** exact selection into `pendingToneSource` (for Restyle sibling), but Continue ignores selection and uses lookback.

---

### Mode D — Tone Shift · Restyle selection

**UI:** Tone panel → **Restyle selection** (requires tones; selection optional at click — errors if none).

**`runToneRestyle` sequence (separate from `runWrite`):**

1. `resolveToolSource({ override, pending: pendingToneSource, allowCursorExpand: false })`  
   Priority: override → live selection → pending freeze → **no** cursor expand
2. No text → throw:  
   `"Select text to restyle in a new tone. (Restyle needs a highlight — use Continue in tone for write-from-cursor.)"`
3. Freeze/update `pendingToneSource` (with range if valid)
4. `windowSelection(text)` — **leading** 1200 words (rewrite-class window); soft-warn toast if original ≥ 6000 words
5. Bible: `shouldSlimBible(originalWords)` (≥400) → slim 900 words / else full 1500; `contextText = windowed text`
6. **No** chapter continuity, **no** prior-book block, **no** Write key details, **no** prose-mode craft line in user prompt
7. For each card: `buildToneRestylePrompt` + `runGeneration({ tool: "toneRestyle", label: "Tone Shift • Restyle", beforeSnippet: fullText, sourceFrom/To if range valid, maxTokens: rewriteMaxTokens(windowWords, "same") })`

**Restyle system (exact):**

```
You are a fiction rewriting assistant. Return only the restyled prose. Preserve plot facts and continuity while applying the requested tone.
```

**Restyle user prompt core:**

```
Task: Tone Shift · Restyle selection
Rewrite the selected passage so it fully adopts this tone: {toneList}. Preserve plot facts, who is present, and continuity. Change voice, diction, pacing, and atmosphere to match the tone.
Keep roughly the same length as the original.
…
Output only the restyled passage. No preamble or explanation.
Original:
"""
…
"""
```

**Apply:** `toneRestyle` is on Replace allowlist + selection-rewrite tools → Replace / Preview / Insert after / Before snippet. **No** Keep & continue.

---

### Continuity assemblers (Write Auto/Guided/Continue only)

#### Chapter Continuity (`assembleChapterContinuity.ts`)

- Prior outline chapters relative to active doc’s outline index
- Prefer linked manuscript body (`htmlToPlain`); fallback outline summary
- Skip deleted / non-document / `excludeFromAi` docs
- Budget: **20 000 words / 25 docs**, fill **newest-first**, emit chronological
- Tail-window long chapters (`takeTrailingWords`)
- Header (exact):

```
## Chapter Continuity (prior linked chapters)
Use these earlier chapters for plot, character, and world continuity only.
Do not rewrite or summarize them back; continue consistently from recent prose.
```

- Chiclets: `cc:doc:{id}` / `cc:outline:{id}` for Keep & continue exclusion

#### Prior-book (`assemblePriorBookContinuity.ts`)

- Members **before** current in series reading order only
- Book synopses (newest prior first) + optional series timeline clip
- Header: `"Prior books in this series (established facts — do not contradict):"`
- Chiclets: `pb:book:{projectId}`, `pb:timeline`
- Empty if `injectPriorBooks === false`, not in series, first book, or no synopses

---

## Intent alignment (HOW-IT-SHOULD-WORK + typical offline writing partner)

| Intent | Alignment |
|--------|-----------|
| **Propose → review → apply**; manuscript sacred | **Strong.** History-only; Insert/Replace explicit; no silent apply language in prompts |
| **1–5 cards, default 3**, real control | **Strong.** Settings dropdown + clamps + loop over `cardCount` |
| **Length / creativity / key details / Use Story Bible** | **Strong.** Real controls; Bible toggle syncs master via `setBibleEnabled` |
| **Auto / Guided / Tone** | **Strong + evolved.** Dual Tone modes (Continue + Restyle) exceed HOW §3.1 table (single “Tone Shift”); matches `HOW-IT-WORKS.md` §6 and Q4 product notes |
| **Empty doc → strong opening** | **Strong.** Explicit empty branch |
| **Offline honest** | **Strong.** `useCanUseAi` + amber banner + Settings CTA |
| **Shared cancel for multi-card** | **Strong.** One AbortController per batch |
| **Keep & continue = Insert + Auto with chiclet excludes** | **Strong** for `tool === "write"` cards |
| **Source freeze for selection tools** | **Partial.** Restyle freezes on Tone panel open; **document switch does not clear** `pendingToneSource` (HOW §1.3) |
| **Lookback ~400–600 (HOW §4.4)** | **Intentional drift.** Code uses **1800** (typical); documented in `writeSettingsLogic` + HOW-IT-WORKS; HOW-IT-SHOULD-WORK still says 400–600 |
| **styleSample when Bible on** | **Partial.** Full Bible includes style; **slim mode (≥400 lookback) omits styleSample** while Style chiclet may still show |
| **Prose modes honest (not fake cloud SKUs)** | **Strong** in UI labels + craft prompts; internal ids remain legacy (`muse-1.5`, etc.) |
| **Zero setup first prose** | **Strong.** Auto works with empty Bible/lookback |
| **Empty chips: Write · Guided · Open Bible** | **Drift.** Chips are Rough Draft / 3 Openings / Chat About an Idea |
| **typical coherence** (long lookback + chapter + series) | **Largely implemented** for continue-from-cursor modes; Restyle is intentionally thinner |

---

## Gaps / missing behavior

1. **Cursor-relative lookback** — HOW: “Text before cursor / end of doc.” Code always takes the **end of the whole document**. Mid-chapter / mid-doc cursor is not the continuation point the model sees.
2. **Document switch does not clear `pendingToneSource`** — Restyle can carry a stale range into another document’s History Replace.
3. **Chiclet honesty vs slim/mention-gated Bible** — Cards list Style / all characters / locations even when slim mode or mention-gating omitted them from the prompt block.
4. **Restyle outside hybrid tool map** — `toneRestyle` not in `HYBRID_ROUTABLE_TOOLS` / defaults → always falls through to hybrid “local” default, independent of Write’s hybrid cloud setting.
5. **No UI for `proseModeAutoModel`** — always on by default; switching craft mode may rewrite global Ollama model with no opt-out control in Write settings.
6. **Restyle omits** prose craft profile, Write key details, chapter continuity, prior books (may be intentional; not product-documented for users).
7. **HOW empty-state chips** not implemented as specified.
8. **HOW §3.1 Prose Mode labels** — UI uses Literary / Commercial Excellent / Clear & Direct / Experimental; keep the should-work doc in sync.
9. **No visible “context used” summary** beyond chiclets (user cannot see that 1800 words + up to 20k continuity were injected).
10. **“Generate 3 Openings” mutates persisted `cardCount`** rather than one-shot override.
11. **Busy mid-batch** disables Write primary, but settings modal can still open (low risk — batch already snapshotted settings).
12. **Keep & continue** not offered on Tone Restyle cards (correct for tool id); Tone Continue cards re-run **Auto**, dropping tone tags (matches HOW; may surprise users who continued in tone).

---

## Bugs / incorrect behavior (with file:line)

1. **Lookback ignores cursor position**  
   - `src/lib/editorRegistry.ts:84–89` — `getRecentEditorText` = last N words of `editor.getText()`  
   - `src/domain/tools/runWrite.ts:180–182` — always uses that for Write  
   - **Effect:** Writing in the middle of a long chapter continues from the **chapter end**, not the prose above the caret. Insert still lands at cursor → incoherent splice.

2. **Stale Restyle source across document switches**  
   - Freeze: `WriteButton.tsx:86–101`  
   - Store: `writeSettings.ts` — no clear on `selectDocument`  
   - **Effect:** Restyle History card can store `sourceFrom`/`sourceTo` from doc A while user is on doc B; Replace may corrupt the wrong buffer if ranges still “valid” numerically.

3. **Chiclets over-claim “Looked at” content under slim Bible**  
   - Write slim: `runWrite.ts:194–202`  
   - Chiclets: `runGeneration.ts:68–74` uses full `bible.chiclets()`, not format-included set  
   - Slim omits style: `formatBibleForPrompt.ts:207–218`  
   - **Effect:** Style sample chiclet visible while styleSample not in prompt; removing it on Keep & continue still works for future excludes, but trust UI lies.

4. **Unlinked active document treats all outline chapters as “prior”**  
   - `assembleChapterContinuity.ts:100–108` — if active not in outline, `activeIdx = outlineChapters.length`  
   - **Effect:** Future linked chapters can inject as continuity (spoiler / wrong era).

5. **Write settings “Use Story Bible” forces global Bible off**  
   - `WriteSettingsPanel.tsx:244–248` — `setUseStoryBible(on); setBibleEnabled(on)`  
   - **Effect:** Turning off for Write alone disables Bible for every tool (HOW says sync, but UX may overshoot if user wanted per-tool only).

6. **Silent partial batch on non-abort errors**  
   - `runWrite.ts:277–283` / `runToneRestyle.ts:382–387` — catch continue without toast  
   - Failures do become error cards (via `runGeneration`), but empty `ids` if all fail and UI swallows (`WriteButton.tsx:81–83`) → easy to miss if History collapsed.

7. **Restyle button not disabled without selection**  
   - `WriteButton.tsx:401–405` — only `!hasTones` disables  
   - **Effect:** Extra error path; recoverable via toast, not a data bug.

8. **Premise (braindump) gated on Style chiclet exclude**  
   - `formatBibleForPrompt.ts:326–330` — `!exclude.has("style")` for Premise  
   - Not Write-only, but affects Write full-Bible batches: removing Style chiclet also drops Premise on Keep & continue.

---

## AI soundness (prompts, bible slim, lookback, multi-card tokens, continuity)

### Prompt design

| Aspect | Assessment |
|--------|------------|
| Prose-only, no preamble | Good (mode lines + system) |
| Continuity instructions | Good for continue modes; Restyle lighter |
| Variant differentiation | One line only — weak but present |
| Creativity dual-channel | In prompt **and** temperature — redundant, OK |
| Tone tags | Clear list; empty → “subtle tonal shift” |
| Restyle preserve facts | Explicit; no length/creativity/prose-mode in user prompt |

### Bible slim

- Threshold 400 words lookback: with **always 1800 target window**, any doc with ≥400 words of lookback is almost always slim → **styleSample / synopsis / braindump / beats / outline dropped** in typical use.
- Cast still injected (mention-gated + alwaysInclude); world rules + key details remain in slim.
- Sound for token control; **risk** if lookback is stylistically thin (dialogue-only) and styleSample was the real voice contract.

### Lookback

- 1800 trailing words is typical for end-of-doc drafting.
- **Not cursor-aware** — primary soundness failure for mid-document authoring.
- `excludeFromAi` correctly blanks lookback.

### Multi-card tokens

- Bible + continuity + prior-book **built once** per batch (good).
- Each card still re-sends full user prompt including up to ~20k continuity + 1800 lookback + bible ≤900/1500 + prior ≤1200 → **very large multi-card cost** (N full copies).
- maxTokens per card scales with target words only (not continuity size) — correct for **output** budget; input is the expensive part.
- Sequential generation (not parallel) — abort-friendly, slower wall-clock.

### Continuity

- Chapter newest-first fill is correct for budget.
- Prior-book depends on filled `bookSynopses` — empty synopses = silent no-op even with inject on.
- Series codex merge into Bible when `injectCodex` (via `bibleStore.formatForPrompt`) — separate from prior-book block; can add cast/world without prior synopses.

### Restyle window

- Keeps **start** of selection (1200 words) — consistent with rewrite tools; long selection soft-warn.
- `rewriteMaxTokens(..., "same")` caps output (≤1800 tokens) — good runaway guard.

---

## UX / trust risks

1. **Mid-doc Write feels “psychic” wrong** — continues from chapter end while Insert drops at cursor (trust-breaking).
2. **Chiclets say more was looked at than was injected** (slim + mention gate).
3. **Prose Mode bars** (creativity/instruction/unfiltered) are decorative bar charts — not independent knobs; only craft text + optional Ollama prefer. Honesty copy helps; bars can still imply model SKU quality.
4. **Auto-switch Ollama model** on prose mode click may surprise users mid-project.
5. **Tone Continue vs Restyle** dual CTA is clear in microcopy; Restyle enabled without selection is slightly sloppy.
6. **Keep & continue after Tone Continue** drops tone and runs Auto — may undo intentional tone shift.
7. **No progress on “why only 2 of 5 cards?”** beyond scanning History error cards.
8. **Empty chips mutate cardCount** for “3 Openings.”
9. **Global Bible disable** from Write settings.
10. **Restyle range after doc switch** — Replace could hit wrong place (trust / data integrity).

---

## Findings list

1. **Severity: high**  
   **Evidence:** `editorRegistry.ts:84–89`; `runWrite.ts:180–182`; HOW §4.4 “before cursor / end of doc.”  
   **Suggested fix direction:** Window lookback as text **before (and optionally a short after) the cursor**, with end-of-doc fallback when selection is empty at end; unit-test pure windowing.

2. **Severity: high**  
   **Evidence:** `WriteButton.tsx:86–101`; no clear in `projectStore.selectDocument`; HOW §1.3 document switch clears pending sources.  
   **Suggested fix direction:** Clear `pendingToneSource` (and peer pending sources) on document/project switch; optionally re-validate range against active editor before Replace.

3. **Severity: high**  
   **Evidence:** `assembleChapterContinuity.ts:100–108` unlinked → all outline chapters prior.  
   **Suggested fix direction:** When active doc is not linked, inject nothing (or only chapters marked complete / lower sort), never “all including future.”

4. **Severity: medium**  
   **Evidence:** `runGeneration.ts:68–74` vs slim omit style `formatBibleForPrompt.ts:207–218`; mention-gated cast vs all character chiclets.  
   **Suggested fix direction:** Emit chiclets from the **same inclusion set** as the formatted block (or tag “partial”); hide Style when slim.

5. **Severity: medium**  
   **Evidence:** Slim default for any lookback ≥400 + 1800 lookback (`writeSettingsLogic.ts:33,86–88`; `runWrite.ts:192–194`).  
   **Suggested fix direction:** Always inject a short styleSample line even in slim (e.g. ≤80 words), or slim only synopsis/beats and keep style.

6. **Severity: medium**  
   **Evidence:** Multi-card re-sends full continuity up to 20k words × N (`runWrite.ts:244–275`; `CHAPTER_CONTINUITY_MAX_WORDS`).  
   **Suggested fix direction:** Cap Write continuity tighter (e.g. 2–4k for multi-card), or cache/summarize prior chapters; show estimated context size in settings.

7. **Severity: medium**  
   **Evidence:** `WriteSettingsPanel.tsx:244–248` couples tool toggle to master Bible.  
   **Suggested fix direction:** Tool toggle only sets `useStoryBible`; master remains sidebar-only (or confirm dialog when turning master off).

8. **Severity: medium**  
   **Evidence:** `toneRestyle` not in `HYBRID_ROUTABLE_TOOLS` (`ai/types.ts:36–48`); `resolveProvider.ts:26–31` defaults unknown → local.  
   **Suggested fix direction:** Map `toneRestyle` → same route as `write` or `rewrite`.

9. **Severity: medium**  
   **Evidence:** `DocumentEditor.tsx:477–482` `setCardCount(3)` on chip.  
   **Suggested fix direction:** Pass one-shot `cardCount` into `runWrite` options without persisting.

10. **Severity: medium**  
    **Evidence:** `runWrite.ts:277–283`; `WriteButton.tsx:81–83` empty catch.  
    **Suggested fix direction:** Toast summary if any card failed / zero completed; don’t swallow aggregate failure.

11. **Severity: medium**  
    **Evidence:** Restyle path omits prose mode, key details, chapter/prior continuity (`runToneRestyle` vs `runWrite`).  
    **Suggested fix direction:** Product call — if intentional, document in UI; else inject slim Bible + key details + short continuity.

12. **Severity: low**  
    **Evidence:** `proseModeAutoModel` has setter but no Write settings control (`writeSettings.ts:80–81,115–117`).  
    **Suggested fix direction:** Checkbox “Prefer matching local model” under Prose Mode.

13. **Severity: low**  
    **Evidence:** Restyle CTA not disabled when `!hasSelection` (`WriteButton.tsx:401–405`).  
    **Suggested fix direction:** Disable + stronger title when no freeze/live selection.

14. **Severity: low**  
    **Evidence:** HOW §3.1 / §4.4 / empty chips drift vs code and HOW-IT-WORKS.  
    **Suggested fix direction:** Update HOW-IT-SHOULD-WORK lookback band, dual Tone modes, honest prose labels, chip copy.

15. **Severity: low**  
    **Evidence:** Keep & continue always Auto (`HistoryCardView.tsx:144–147`) after Tone Continue cards.  
    **Suggested fix direction:** Optional “continue in same tones” if last card label was Tone Shift · Continue.

16. **Severity: low**  
    **Evidence:** `formatBibleForPrompt.ts:326–330` Premise tied to style exclude.  
    **Suggested fix direction:** Separate premise chiclet or independent exclude key.

17. **Severity: question**  
    **Evidence:** Product chose 1800 lookback vs HOW 500; slim drops style.  
    **Suggested fix direction:** Confirm with product: long lookback + slim is the accepted voice strategy.

18. **Severity: question**  
    **Evidence:** Empty chips invent Guided workflows not in HOW §10.2.  
    **Suggested fix direction:** Keep as delight affordances or align to Write/Guided/Open Bible.

19. **Severity: question**  
    **Evidence:** Creativity slider vs temperature mapping `0.3–1.0` (`writeSettingsLogic.ts:76–78`) — no model-specific calibration.  
    **Suggested fix direction:** Whether local vs cloud needs different curves.

---

## What works well

1. **Trust loop is real** for Write: History-only proposals; Insert vs Replace correctly separated (`write` vs `toneRestyle` allowlists in `historyApply.ts`).
2. **Coherence stack is ambitious and structured**: craft system prompt + prose mode + lookback + Bible (slim/full) + chapter continuity + prior books + series codex merge.
3. **Dual Tone modes** are clearly labeled in UI and prompts; Restyle freezes selection before menu dismissal — correct pattern.
4. **Batch efficiency** for Bible format (once per N cards) and shared abort.
5. **Pure, testable** prompt/settings/continuity modules with solid unit tests (`writeSettingsLogic.test.ts`, `toneShiftPrompt.test.ts`, continuity tests).
6. **excludeFromAi** honored for lookback and continuity sources.
7. **Prose mode honesty** (Literary / Commercial / Clear & Direct / Experimental + backend “Will run” line) matches offline-partner positioning better than fake SKU claims.
8. **Offline gating** with actionable Settings CTA.
9. **Empty document** path is deliberate, not an error.
10. **Chiclet exclude plumbing** for Bible + `cc:` + `pb:` on Keep & continue is end-to-end wired.
11. **Selection window + soft-warn + maxTokens caps** on Restyle prevent rewrite-class token runaways.
12. **Defaults** (3 cards, 150 words, creativity 0.7, Bible on) match the card-count contract and “heart of the app” first-run story.

---

## Open questions for product

1. Should Write lookback be **strictly before cursor**, last N of whole doc, or hybrid (before-cursor preferred, min words from end if sparse)?
2. Is **dropping styleSample whenever lookback ≥400** acceptable for voice fidelity, or should slim keep a short style contract?
3. Should **Tone Restyle** inherit Write craft profile / key details / series continuity, or stay a pure local rewrite of the highlight?
4. After **Tone Continue**, should Keep & continue preserve tones?
5. Confirm **chapter continuity when the open doc isn’t outline-linked** — empty vs all-prior vs nearest chapter heuristics.
6. Cap **multi-card continuity tokens** for cost/latency vs single long-context card quality?
7. Keep **Use Story Bible** two-way bound to master toggle, or per-tool only?
8. Are empty-editor chips the right first-run UX vs HOW’s Write · Guided · Open Bible?
9. Should **hybrid routing** treat `toneRestyle` as rewrite-class cloud/local map entry?
10. Update HOW-IT-SHOULD-WORK lookback (500 → 1800 band) as official intent so audits don’t thrash?

---

## File index (absolute)

| Path | Role |
|------|------|
| `/home/davis/Documents/DreamCatcher/src/domain/tools/runWrite.ts` | `runWrite`, `runToneRestyle`, `buildWriteUserPrompt`, `WRITE_SYSTEM_PROMPT` |
| `/home/davis/Documents/DreamCatcher/src/domain/tools/toneShiftPrompt.ts` | Continue / Restyle pure prompts |
| `/home/davis/Documents/DreamCatcher/src/domain/tools/writeSettingsLogic.ts` | Clamps, lookback, tokens, temperature, slim gate |
| `/home/davis/Documents/DreamCatcher/src/domain/tools/assembleChapterContinuity.ts` | Q6 chapter continuity |
| `/home/davis/Documents/DreamCatcher/src/domain/series/assemblePriorBookContinuity.ts` | Q10 prior-book block |
| `/home/davis/Documents/DreamCatcher/src/stores/writeSettings.ts` | Zustand Write settings + prose mode catalog |
| `/home/davis/Documents/DreamCatcher/src/components/tools/write/WriteButton.tsx` | Toolbar UX + modes |
| `/home/davis/Documents/DreamCatcher/src/components/tools/write/WriteSettingsPanel.tsx` | Settings modal |
| `/home/davis/Documents/DreamCatcher/src/domain/history/runGeneration.ts` | Shared History + AI pipeline |
| `/home/davis/Documents/DreamCatcher/src/domain/history/historyApply.ts` | Replace allowlist (`toneRestyle` in; `write` out) |
| `/home/davis/Documents/DreamCatcher/src/lib/editorRegistry.ts` | Lookback + insert |
| `/home/davis/Documents/DreamCatcher/src/domain/prompt/proseModeHints.ts` | Craft prompt strings |
| `/home/davis/Documents/DreamCatcher/src/domain/prompt/formatBibleForPrompt.ts` | Bible full/slim + chiclets |
| `/home/davis/Documents/DreamCatcher/docs/plans/HOW-IT-SHOULD-WORK.md` | Intent (trust loop, §3.1, §4) |
| `/home/davis/Documents/DreamCatcher/HOW-IT-WORKS.md` | Current-behavior Write §6 |
