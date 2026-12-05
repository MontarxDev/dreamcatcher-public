# Feature audit: Rewrite

**Scope:** Rewrite tool end-to-end — presets, multi-card, selection windowing, `pendingSource` freeze, History Replace / Preview / Insert / purple diff.  
**Primary sources:** `src/domain/tools/runRewrite.ts`, `selectionBudget.ts`, `resolveToolSource.ts`, `src/stores/rewriteSettings.ts`, `src/components/tools/rewrite/RewriteButton.tsx`, `src/domain/history/historyApply.ts`, `HistoryCardView.tsx`, `src/lib/editorRegistry.ts`, `HOW-IT-SHOULD-WORK.md` §1.3–1.4 / §3.2 / §8.3, `HOW-IT-WORKS.md` §24 known quirks.  
**Method:** Read-only code audit (no runtime).

---

## What code actually does

### Entry points
| Path | Behavior |
|------|----------|
| Toolbar **Rewrite** primary | `quickRephrase` → resolve source → freeze `pendingSource` → `runRewrite` with builtin `rephrase`. If no source / offline / busy → opens panel instead. |
| Toolbar chevron / panel | Opens `RewritePanel`; freezes current resolve on open. |
| Selection menu **Rewrite** (sentence+) | `captureRewriteSource` freezes exact selection (or text-only fallback) → floating `FloatingRewritePanel` near selection. |
| Command palette | `setOpenTool("rewrite")` only — **does not freeze** selection at open. |
| ToolBar host `rewritePanel` | Same `RewritePanel` as toolbar dropdown. |

### Source freeze & resolve
1. **Selection menu:** `DocumentEditor.captureRewriteSource` stores exact `{ text, from, to }` via `getExactEditorSelection`, else `{ text }` without synthesized range, else cursor-expand via `resolveToolSource({ allowCursorExpand: true })`.
2. **Document switch:** clears `pendingSource` (rewrite + spark + tone) — correct anti-stale.
3. **`resolveToolSource` priority** (text + range co-tiered):
   1. override text (+ override range only)
   2. live exact selection
   3. `pendingSource`
   4. optional cursor sentence expand (`getRewriteSourceText`)
4. **Never** fabricates `0…len` ranges from text alone (`hasValidSourceRange` / `validRange` require `to > from`).
5. **`runRewrite`:** re-resolves with override from panel + pending; re-writes `pendingSource` with full text and range when valid; does **not** shrink the stored range when windowing.

### Generation (`runRewrite`)
1. Resolve source; throw if empty: *“Select text to rewrite, or place the cursor in a sentence.”*
2. `windowSelection(fullText)` → default **first 1200 words** (whitespace-normalized join).
3. Toast soft-warn **only if** original words ≥ **6000** (not merely if truncated).
4. Prompt gets **windowed** text + truncation note when `truncated`.
5. `beforeSnippet` = **full** original text; `sourceFrom`/`sourceTo` = **full** captured range when valid.
6. `cardCount` loop (1–5, default 3), shared `AbortController`, sequential cards, temp **0.75**, `maxTokens` from `rewriteMaxTokens(windowWords, lengthMode)`.
7. Bible: one prebuilt `bibleContext` per batch; **slim** (900w) if original ≥400 words, else full (1500w); `contextText: windowed.text`.
8. Prompt stack: task label, preset instruction, length mode line, optional keep-style, tone tags, variant i/N, output-only, optional truncation note, `Original: """…"""`.

### Settings store (`rewriteSettings`)
| Key | Default | Persist |
|-----|---------|---------|
| `cardCount` | 3 (clamp 1–5) | yes |
| `lengthMode` | `same` \| `shorter` \| `longer` | yes |
| `keepOriginalStyle` | true | yes |
| `toneTags` | [] (Darker/Lighter/Formal/Casual/Urgent/Intimate) | yes |
| `customPresets` | [] | yes |
| `lastPresetId` | `rephrase` | yes |
| `customDraft` | "" | **no** |
| `pendingSource` | null | **no** (session only) |

**Builtins (11):** rephrase, shorter, longer, more-descriptive, show-not-tell, more-inner-conflict, more-intense, add-dialogue, change-tone-pov, sensory-focus, author-style.  
**Customize…** runs one-shot instruction; **Add to my presets** saves `custom:{uuid}` with label = first 40 chars of instruction.

### History apply (`historyApply` + `HistoryCardView`)
| Action | Rewrite behavior |
|--------|------------------|
| **Replace** | Allowlisted (`tool === "rewrite"`). Clears preview; if valid `sourceFrom`/`sourceTo` → `replaceRangeInEditor`; else live selection replace. |
| **Insert** | “Insert after” when range valid (`insertAfterRange`); else cursor insert. |
| **Preview** | Toggle; requires `beforeSnippet` + valid range. *(Review-time: `previewRewriteInEditor` swapped the text in; clear restored the passed `beforeSnippet`.)* **Now (PR #60):** a purple read-only decoration over the untouched original — nothing to restore, never saved. |
| **Copy / Edit version / thumbs / delete** | Standard. |
| **Diff** | On complete: `wordDiff(beforeSnippet, content)`; **adds** purple (`.dc-diff-add`); **deletions dropped** from view (`del → null`). |

No History **Retry/Regenerate** for rewrite text cards.

---

## Intent alignment

| Intent (`HOW-IT-SHOULD-WORK` / product docs) | Code | Align? |
|---------------------------------------------|------|--------|
| Propose → History → explicit Insert/Replace | Yes — never silent manuscript write | Yes |
| Freeze selection before menu dismiss | Yes — `captureRewriteSource` + floating panel | Yes |
| Resolve: live → pending → optional expand | Code: override → live → pending → expand | Mostly (override is correct for runs) |
| Empty selection: block | Error *or* cursor-sentence expand | **Partial** — expand is allowed; doc §3.2 says block, §1.3 allows tool opt-in |
| Cards 1–5 real control | Header segment + persist + loop | Yes |
| Length mode / tone / keep style | Real UI + prompt lines | Yes (with style caveats below) |
| Soft-warn ~6k; allow with truncation note | Toast at 6k; note in prompt when windowed | **Partial** — silent truncate 1201–5999w |
| Replace source range; Insert after | Yes when range stored | Yes |
| Purple card diff + preview mark | Purple adds; preview class | **Partial** — dels hidden; replace not purple |
| Document switch clears pending | Yes | Yes |
| Known quirk: windowed prompt vs full Replace | Explicit comment + `HOW-IT-WORKS` §24 | Documented but **unsafe for writers** |

---

## Gaps / missing

1. **No UI surface of frozen source** — Describe/Expand show “On: …” snippet; Rewrite panel does not show what will be rewritten/replaced.
2. **No toast / card badge when truncated below 6k** — only prompt-internal note + soft-warn at ≥6k.
3. **No stale-range guard** on Replace/Preview (text at `from`/`to` may no longer equal `beforeSnippet` after edits).
4. **No Retry** on failed rewrite cards.
5. **Command palette** open does not freeze selection.
6. **Busy mid-batch:** preset rows disabled; **card count / length / tone controls remain editable** (settings still read once at run start — UI lies about “live” mid-run).
7. **Custom draft** not cleared after run; not persisted (OK) but no “saved” feedback beyond lastPreset highlight.
8. **Per-tool Use Story Bible** toggle not on Rewrite (master Bible only) — OK if intentional.
9. **Diff does not show deletions** (struck/muted) despite §8.3.
10. **No product path** that windows the **Replace range** to match the prompt window (or refuses Replace when truncated).

---

## Bugs / incorrect (file:line)

### B1 — Windowed prompt vs full Replace range (critical trust / data loss)
```94:99:src/domain/tools/runRewrite.ts
  // History Replace still uses the full captured range; only the prompt is windowed.
  settings.setLastPresetId(options.preset.id);
  settings.setPendingSource(
    rangeOk && from != null && to != null
      ? { text: fullText, from, to }
      : { text: fullText },
```
```153:156:src/domain/tools/runRewrite.ts
          beforeSnippet: fullText,
          sourceFrom: rangeOk ? from : undefined,
          sourceTo: rangeOk ? to : undefined,
```
Model rewrites **first ~1200 words** only; Replace/`Preview` still target **entire** selection. Accepting Replace on a multi-page selection **deletes the un-windowed tail** and substitutes a short rewrite of the head. Documented in `HOW-IT-WORKS.md` §24 as a “known quirk,” but product-unsafe.

### B2 — Silent truncation between 1201 and 5999 words
```102:108:src/domain/tools/runRewrite.ts
  const windowed = windowSelection(fullText);
  if (windowed.softWarn) {
    toast(
      selectionSoftWarnMessage(windowed.originalWords, windowed.windowWords),
```
`windowSelection` sets `truncated: true` at >1200w; toast only when `softWarn` (≥6000). Writer gets no UI signal for typical chapter-section selections.

### B3 — Purple diff compares full `beforeSnippet` to windowed-length rewrite
```510:517:src/components/sidebar-right/HistoryCardView.tsx
          ) : card.content &&
            card.beforeSnippet &&
            card.status === "complete" &&
            (isSelectionRewrite || isExpand || isDescribe) ? (
            <RewriteDiffView
              before={card.beforeSnippet}
              after={card.content}
```
For long selections, LCS either marks nearly everything “new” or hits `MAX_LCS_CELLS` and falls back to whole-block del+add (`textDiff.ts` ~29–34). Diff is misleading and can be expensive before the guard.

### B4 — Diff hides deletions
```1042:1049:src/components/sidebar-right/HistoryCardView.tsx
        {parts.map((p, i) =>
          p.kind === "add" ? (
            <span key={i} className="dc-diff-add">
              {p.text}
            </span>
          ) : p.kind === "del" ? null : (
```
§8.3: deletions should be struck or muted. Current view shows only surviving + purple adds → incomplete change scan.

### B5 — Preview clear restores card `beforeSnippet`, not the live pre-preview slice
```204:211:src/components/sidebar-right/HistoryCardView.tsx
    if (
      previewRewriteInEditor(
        card.sourceFrom!,
        card.sourceTo!,
        card.beforeSnippet,
        card.content,
```
```187:200:src/lib/editorRegistry.ts
export function clearRewritePreview(): void {
  ...
      .insertContent(original.replace(/\n/g, "<br>"))
```
If the manuscript range was edited after generation, Preview **overwrites current prose** with AI text; Clear puts back **generation-time** snapshot — can **lose intermediate edits**.

> **Status 2026-09-25 (PR #60):** resolved differently: the Preview is now a ProseMirror **decoration**, not document text. The original stays in the chapter (hidden) and the rewrite is drawn over it as a purple, read-only widget, so a Preview is never saved, journaled or exported, and Clear never writes anything back. It closes itself when the chapter is left or reloaded, or when the hidden original is edited. See `HOW-IT-WORKS.md` §12 and `src/lib/rewritePreview.ts`.

### B6 — `keepOriginalStyle` + slim Bible drops style sample
```207:218:src/domain/prompt/formatBibleForPrompt.ts
  if (
    !slim &&
    included.has("style") &&
    data.overview.styleSample.trim()
  ) {
    parts.push(
      `You are writing in the style of: ${clipWords(
```
Rewrite slims Bible when selection ≥400 words (`shouldSlimBible`). Prompt still says *“use Story Bible style sample when provided”* (`runRewrite.ts` 48–51) but slim path **never injects** styleSample. Keep-style is largely a soft instruction only on longer selections.

### B7 — Cursor-expand range may desync ProseMirror positions
```144:146:src/lib/editorRegistry.ts
  const chunkFrom = start + sentenceStart;
  const chunkTo = chunkFrom + chunk.length;
  return { text: chunk, from: chunkFrom, to: Math.min(chunkTo, end) };
```
Uses string length as doc position delta after `textBetween`. Nested nodes / hard breaks can make `to` wrong → Replace/Preview corruption on cursor-expand path (toolbar Rewrite with no selection).

### B8 — Conflicting length / style instructions (prompt correctness)
- Builtin **Shorter/Longer** presets + independent **lengthMode** both inject length guidance (`buildRewritePrompt`).
- **Author Style** (Hemingway/Gothic/Romantic) + **Keep original style** can contradict.
- **Change Tone / POV** + tone tags may stack without priority.

### B9 — Whitespace normalization in window changes “original” for short texts too
```40:46:src/domain/tools/selectionBudget.ts
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  ...
      text: words.join(" "),
```
Even under the window, prompt `Original` is single-spaced flat text; paragraph structure is lost → model more likely to return flattened prose that Replace then applies over structured selection.

### B10 — Non-abort generation errors swallowed in loop (partial batches silent)
```161:166:src/domain/tools/runRewrite.ts
      } catch (err) {
        const aborted = ...
        if (aborted) break;
      }
```
Failed card is marked via `runGeneration` before throw; loop continues without user-visible batch summary. Acceptable-ish, but remaining variants still run after failure with no toast.

---

## AI soundness

**Strong**
- Output-only system + user close; temp 0.75 reasonable for rewrite diversity.
- Variant line when `cardCount > 1`.
- Token runaway mitigated (`rewriteMaxTokens` floors/caps; window default 1200).
- One Bible format per batch (no N× identical reformat).
- Truncation note when windowed (model-side honesty).
- Bible honor in system string when enabled.

**Weak / risky**
1. **Length-mode maxTokens vs task:** “shorter” caps at 1200 tokens of *output* from a 1200-word window — usually OK; “longer” 2400 tokens may still under-expand multi-paragraph windows.
2. **Author Style** invites celebrity-author mimicry even when styleSample empty — conflicts with §4.4 spirit (“do not invent a celebrity-author style”).
3. **Tone tags** are bare nouns (`Tone adjustments: Darker, Urgent`) with no application instruction.
4. **No recent manuscript context** outside selection + Bible — pure selection rewrite is correct for the tool, but long windowed head loses closing context of the selection itself.
5. **Multi-card sequential** “meaningfully different” is soft; no diversity temperature schedule.
6. **Slim Bible** drops styleSample exactly when keep-style matters most (long passages).
7. **Window keeps only the start** of selection — intentional, but mid/end of a multi-paragraph highlight never reaches the model; combined with full-range Replace this is catastrophic (B1).

---

## UX / trust risks

1. **Replace on long selection is a foot-gun** — highest severity trust break in Rewrite.
2. **Preview looks like “try before commit”** but can clobber post-generation edits (B5).
3. **Before: snippet** shows up to 220 chars of full text while model only saw windowed head — writer believes whole passage was rewritten.
4. **No “what’s selected”** on panel after freeze; after selection collapses, easy to run wrong pending source if an older freeze lingered until doc switch.
5. **Live selection beats pending** if anything remains selected when running — can surprise after freeze if user resizes selection while panel open (sometimes good, sometimes not).
6. **Quick Rephrase** vs full panel: same engine; offline/busy primary still opens panel (good). Offline banner + disabled presets (good).
7. **Duplicate card controls** (header 1–5 + “Generate N cards” checkbox) can confuse; checkbox forces 1↔3 not full range.
8. **Escape** clears rewrite preview (DocumentEditor) — good; Settings shortcut list documents it.
9. **Customize** one-shot id `customize` never becomes `lastPresetId` active highlight unless saved.
10. History opens automatically on pending card — good for discoverability.

---

## Findings (Severity + Evidence + Fix direction)

### F1 — critical — Windowed generation + full-range Replace deletes unrewritten tail
- **Evidence:** `runRewrite.ts:94–99,132–156`; `HistoryCardView.onReplace` → `replaceRangeInEditor(sourceFrom, sourceTo, content)`; `HOW-IT-WORKS.md` §24.1; `selectionBudget.SELECTION_WINDOW_DEFAULT = 1200`.
- **Fix direction (pick one product policy):**
  1. **Preferred:** Store `windowFrom`/`windowTo` (or recompute word-window offsets) and use **window range** for Replace/Preview; keep full text only as Before context / “partial” label; or  
  2. Refuse Replace when `truncated` (Copy / Insert after / “Rewrite selection in chunks” only); or  
  3. Window to full selection with hard cap + mandatory confirm modal listing words lost; or  
  4. Chunked multi-pass rewrite covering full range before Replace enabled.
- **Minimum interim:** Toast whenever `truncated` (not only ≥6k); History card badge “Partial · first ~Nw”; disable Replace when truncated unless user confirms “replace entire selection with excerpt rewrite”.

### F2 — high — Soft-warn threshold misaligned with actual truncation
- **Evidence:** toast iff `softWarn` (`runRewrite.ts:103–108`); truncate at 1200 (`selectionBudget.ts:36–58`); product table soft limit 6k with “truncation note **or** ask to shrink”.
- **Fix:** Toast on any `truncated`; optional confirm dialog above soft limit; show window size in panel before run.

### F3 — high — Preview/Replace without range integrity check
- **Evidence:** `HistoryCardView` `onReplace`/`onPreview` trust stored offsets; no compare of `doc.textBetween(from,to)` to `beforeSnippet`.
- **Fix:** Before mutate, verify range text equals `beforeSnippet` (or normalized); else block with “Selection moved — re-select or Insert/Copy”. Snapshot live text into previewState on enter, not only card snippet.

### F4 — medium — Diff UX incomplete + wrong scale for long selections
- **Evidence:** `RewriteDiffView` drops `del`; full vs windowed pair; LCS cap fallback.
- **Fix:** Show struck/muted deletions; when truncated, diff **windowed before** vs after (store `beforeWindow` on card or derive); never LCS full chapter against short rewrite.

### F5 — medium — `keepOriginalStyle` ineffective under slim Bible
- **Evidence:** styleSample only if `!slim` (`formatBibleForPrompt.ts:207–218`); rewrite slims at ≥400w.
- **Fix:** Always include clipped styleSample for rewrite-class tools even in slim mode (small fixed budget), or stop claiming style sample in keep-style line when slim.

### F6 — medium — Cursor expand allowed vs empty-selection product copy
- **Evidence:** `allowCursorExpand: true` in `runRewrite` / panel; §3.2 “Select text to rewrite.”
- **Fix:** Decide: either require intentional selection (spark-like `allowCursorExpand: false`) or update docs/UI copy to “selection or current sentence”.

### F7 — medium — Prompt instruction conflicts (length presets × length mode × style)
- **Evidence:** `buildRewritePrompt` always adds length line; builtins shorter/longer; author-style + keepOriginalStyle.
- **Fix:** When preset is shorter/longer, sync or override `lengthMode`; if keepOriginalStyle, soften author-style; document precedence in prompt (“Length mode overrides preset length intent” or inverse).

### F8 — medium — Cursor-expand position math
- **Evidence:** `editorRegistry.ts:144–146`.
- **Fix:** Map window-relative offsets with ProseMirror positions (iterate nodes / use `textBetween` with position tracking), not `chunk.length`.

### F9 — low — Silent mid-batch errors; no Retry
- **Evidence:** `runRewrite` catch continues; History has no rewrite regenerate.
- **Fix:** Toast on non-abort failure; optional Retry action reusing stored source + preset id.

### F10 — low — Panel missing frozen-source chip; palette doesn’t freeze
- **Evidence:** `RewriteButton.tsx` vs Describe pending snippet; `CommandPalette` rewrite open only.
- **Fix:** Show “On: …” snippet + word count + truncated flag; palette open should call same freeze as toolbar `openPanel`.

### F11 — low — Busy UI doesn’t lock advanced controls; dual card-count widgets
- **Evidence:** `RewriteButton.tsx` disables presets when busy, not length/tone/count; duplicate checkbox.
- **Fix:** Disable settings while `activeAbort`; remove redundant checkbox or wire it as pure mirror of count>1.

### F12 — question — Author Style celebrity mimicry
- **Evidence:** builtin instruction Hemingway/Gothic/Romantic; §4.4 styleSample policy.
- **Fix:** Product call — rewrite to “heightened literary style matching the passage / style sample” without named authors, or gate behind styleSample.

### F13 — question — Soft limit 6k vs hard window 1200
- **Evidence:** product soft limit table vs `SELECTION_WINDOW_DEFAULT`.
- **Fix:** Align numbers in docs and UI (either raise window for Rewrite or lower soft limit messaging to “first 1200 words used”).

---

## What works well

1. **Trust loop foundation:** generation always lands in History; closed Replace allowlist excludes advisory tools.
2. **Source freeze architecture:** pending + no synthesized `0…len` ranges — correct fix class for “Replace wiped doc start”.
3. **Doc switch clears pending** — prevents cross-document Replace.
4. **Floating panel `preventDefault` on mousedown** — preserves selection while picking preset.
5. **Real card count 1–5** with clamp, persist, and variant prompt lines — matches §3.0 for Rewrite.
6. **Token budgets:** window + maxTokens caps + slim Bible threshold — serious runaway prevention with tests (`selectionBudget.test.ts`, `resolveToolSource.test.ts`).
7. **Multi-card batch:** shared abort, single Bible format, History auto-focus.
8. **Offline honesty:** amber banner + disabled presets + `AI_OFFLINE_HINT`.
9. **Custom presets** with confirm delete; tone tags match product list.
10. **Apply semantics mostly right:** Replace range → Insert after → Copy; Preview purple (a decoration since PR #60); Escape clears preview.
11. **`resolveToolSource` tests** document range isolation hazards (override without range must not borrow).
12. **Intentional documentation** of window/Replace quirk in `HOW-IT-WORKS` / `01-writing-tools-prompts.md` — team is aware; still needs product fix (F1).

---

## Open questions

1. **Product policy for long selections:** Replace partial window, chunk rewrite, or block Replace when truncated?
2. **Should Rewrite require an intentional highlight** (no cursor sentence expand), matching §3.2 copy?
3. **Length mode vs Shorter/Longer presets:** which wins when both set?
4. **Should slim Bible still inject styleSample** for rewrite-class tools?
5. **Preview model:** temporary decoration-only (Tiptap mark without replacing doc text) vs current destructive swap — decoration would eliminate B5 data-loss class.
6. **Is 1200-word window still right** given 6k soft limit messaging, or should Rewrite use a larger window with stronger caps?
7. **Multi-card diversity:** temperature jitter / different system seeds worth it?
8. **Store window metadata on HistoryCard** (`truncated`, `windowWords`, `windowFrom`/`windowTo`) for honest UI and safe Replace?

---

## File map (absolute)

| Role | Path |
|------|------|
| Run path | `/home/davis/Documents/DreamCatcher/src/domain/tools/runRewrite.ts` |
| Window / tokens | `/home/davis/Documents/DreamCatcher/src/domain/tools/selectionBudget.ts` |
| Source resolve | `/home/davis/Documents/DreamCatcher/src/domain/tools/resolveToolSource.ts` |
| Settings | `/home/davis/Documents/DreamCatcher/src/stores/rewriteSettings.ts` |
| UI | `/home/davis/Documents/DreamCatcher/src/components/tools/rewrite/RewriteButton.tsx` |
| Freeze / float | `/home/davis/Documents/DreamCatcher/src/components/editor/DocumentEditor.tsx` |
| Apply policy | `/home/davis/Documents/DreamCatcher/src/domain/history/historyApply.ts` |
| Card UI apply/diff | `/home/davis/Documents/DreamCatcher/src/components/sidebar-right/HistoryCardView.tsx` |
| Editor mutate/preview | `/home/davis/Documents/DreamCatcher/src/lib/editorRegistry.ts` |
| Diff | `/home/davis/Documents/DreamCatcher/src/domain/tools/textDiff.ts` |
| Generation pipe | `/home/davis/Documents/DreamCatcher/src/domain/history/runGeneration.ts` |
| Intent | `/home/davis/Documents/DreamCatcher/docs/plans/HOW-IT-SHOULD-WORK.md` |
| Known quirk | `/home/davis/Documents/DreamCatcher/HOW-IT-WORKS.md` §24 |
