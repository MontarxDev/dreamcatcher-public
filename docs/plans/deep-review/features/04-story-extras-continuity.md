# Feature audit: Story extras + Continuity

**Feature IDs:** Sensory Rewrite · Shrink Ray · Quick Edit · Feedback · Continuity Coach · Promise Tracker  
**Date:** 2026-08-02  
**Type:** Read-only implementation audit (Wave 1)  
**Scope:** Propose → History → apply paths for advisory and selection rewrite extras  
**North star:** `docs/plans/HOW-IT-SHOULD-WORK.md` (manuscript sacred; Continuity must not Replace)  
**How-it-works:** `HOW-IT-WORKS.md` §9–10 · `docs/how-it-works/01-writing-tools-prompts.md` · `docs/architecture/assistive_ai.md`

---

## 0. Executive verdict

| Tool | Trust (propose→apply) | Usefulness / quality | Range / window safety | Verdict |
|------|------------------------|----------------------|------------------------|---------|
| **Feedback** | Strong — History only, Replace hidden | Acceptable bare 5-point critique | Windowed (start); fixed 700 tok | **Ship-ready with medium polish** |
| **Shrink Ray** | Strong — History only, Replace hidden | Useful beats list; start-window hurts long chapters | Windowed (start); fixed 500 tok | **Ship-ready; usefulness medium** |
| **Sensory Rewrite** | **Broken on long selections** — windowed prompt + full-range Replace | Craft system prompt good | **High risk** | **Fix before relying on Replace** |
| **Quick Edit** | Good allowlist + ranges when frozen | Instruction path solid; no craft system | **Unwindowed input**; maxTokens hard-cap can truncate replace | **Mostly sound; range/token edge cases** |
| **Continuity Coach** | **Replace correctly suppressed** | Structured advisory digest | Tail window 1100w; slim Bible | **Meets AC-1 contract** |
| **Promise Tracker** | Never mutates manuscript | Extract is brittle / noisy | N/A (checklist) | **Works; extract quality medium-low** |

**Headline:** Continuity **does not** show Replace (closed allowlist + tests). Feedback / Shrink Ray invent-on-empty and Replace denylist are solid. The most dangerous live bug is **Sensory Rewrite: model sees first ~1200 words, History stores full `sourceFrom`/`sourceTo` → Replace can delete the unwindowed tail of the selection.**

---

## 1. Intent vs implementation map

### 1.1 Product intent (HOW-IT-SHOULD-WORK)

| Requirement | Source |
|-------------|--------|
| Tools land in History; manuscript only changes on explicit apply | HOW §1 |
| Selection freeze: exact → pending → optional cursor expand → clear error | HOW §1.3 |
| **Continuity: suppress Replace**; prefer Copy / Track promises | HOW §1.4, §8.2 |
| Feedback / Continuity under sentence+ **More** | HOW §2.2 |
| Quick Edit freezes source → instruction → History with range | HOW §2.1–2.2 |
| Track promises: Continuity cards only | HOW §1.4, §8.2 |
| Replace allowlist: rewrite / expand / describe / sensory / quickEdit / toneRestyle | HOW-IT-WORKS History; `historyApply.ts` |

### 1.2 Code entry points

| Path | Files |
|------|-------|
| Runners | `/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts` |
| Continuity runner | `/home/davis/Documents/DreamCatcher/src/domain/tools/runContinuityCoach.ts` |
| Continuity prompt | `/home/davis/Documents/DreamCatcher/src/domain/tools/buildContinuityPrompt.ts` |
| Promise extract | `/home/davis/Documents/DreamCatcher/src/domain/continuity/promiseTracker.ts` |
| Replace policy | `/home/davis/Documents/DreamCatcher/src/domain/history/historyApply.ts` |
| History UI | `/home/davis/Documents/DreamCatcher/src/components/sidebar-right/HistoryCardView.tsx` |
| More / panels | `/home/davis/Documents/DreamCatcher/src/components/tools/extra/ExtraTools.tsx` |
| Selection menu wiring | `/home/davis/Documents/DreamCatcher/src/components/editor/DocumentEditor.tsx` |
| Toolbar | `/home/davis/Documents/DreamCatcher/src/components/shell/ToolBar.tsx` |
| Promise panel | `/home/davis/Documents/DreamCatcher/src/components/continuity/PromiseTrackerPanel.tsx` |
| Promise store | `/home/davis/Documents/DreamCatcher/src/stores/promiseTrackerStore.ts` |
| Window / maxTokens | `/home/davis/Documents/DreamCatcher/src/domain/tools/selectionBudget.ts` |
| Source resolve | `/home/davis/Documents/DreamCatcher/src/domain/tools/resolveToolSource.ts` |

### 1.3 Tool IDs (card.tool vs UI id)

| UI / registry id | `runGeneration` tool string | Replace? |
|------------------|----------------------------|----------|
| `feedback` | `feedback` | **No** |
| `shrinkRay` | `shrink` | **No** |
| `sensoryRewrite` | `sensory` | **Yes** |
| `quickEdit` | `quickEdit` | **Yes** |
| `continuity` | `continuity` | **No** |
| `promiseTracker` | (no AI) | N/A |

Note: `canReplaceFromHistory("sensoryRewrite")` is false (correct) — cards use `"sensory"`.

---

## 2. Continuity Coach — Replace suppressed? (deep)

### 2.1 Verdict: **YES — Replace is suppressed**

Closed allowlist in `historyApply.ts`:

```9:17:/home/davis/Documents/DreamCatcher/src/domain/history/historyApply.ts
export const HISTORY_REPLACE_ALLOWLIST = [
  "rewrite",
  "expand",
  "describe",
  "sensory",
  "quickEdit",
  /** Tone Shift · Restyle selection (Q4) */
  "toneRestyle",
] as const;
```

`HistoryCardView` gates UI exclusively through `canReplaceFromHistory(card.tool)`:

```111:112:/home/davis/Documents/DreamCatcher/src/components/sidebar-right/HistoryCardView.tsx
  /** Closed allowlist: rewrite/expand/describe/sensory/quickEdit/toneRestyle only. */
  const showReplace = canReplaceFromHistory(card.tool);
```

Tests lock this in:

- `historyApply.test.ts` — `"continuity"` not in allowlist; `canReplaceFromHistory("continuity") === false`
- Explicit case / whitespace / alias rejection (`"Continuity"`, padded, etc.)

### 2.2 Continuity History actions (actual)

| Action | Present? | Notes |
|--------|----------|-------|
| **Replace** | **Hidden** | Contract met |
| **Insert notes** | Yes | Label overridden to `"Insert notes"` when `card.tool === "continuity"` |
| **Copy** | Yes | Primary safe path |
| **Track promises** | Yes | Only when `isContinuity && complete && content` |
| **Preview / Edit this version** | No (selection-rewrite only) | HOW matrix marks Edit version ✓ for Continuity — **gap (low)** |
| **Keep & continue** | No | Correct (write-only) |

Track promises wiring:

```867:888:/home/davis/Documents/DreamCatcher/src/components/sidebar-right/HistoryCardView.tsx
            {isContinuity && card.status === "complete" && card.content && (
              <Action
                label="Track promises"
                onClick={() => {
                  const projectId = useProjectStore.getState().activeProjectId;
                  if (!projectId) {
                    flash("Open a project");
                    return;
                  }
                  const items = extractPromisesFromContinuity(card.content);
                  if (items.length === 0) {
                    flash("No open questions found");
                    return;
                  }
                  usePromiseTrackerStore
                    .getState()
                    .addFromTexts(projectId, items);
                  flash(`Tracked ${items.length}`);
                }}
              >
```

### 2.3 Continuity generation contract

| Spec | Code | Match? |
|------|------|--------|
| Do not rewrite passage | `CONTINUITY_SYSTEM` + user “Check this text only. Do not rewrite it.” | Yes |
| Sections: Contradictions / flags / Open questions / Author asks | Exact H2 names in system prompt | Yes |
| Passage ~1100 words **tail** | `windowPassage` keeps **last** `maxWords` | Yes |
| Slim Bible 700 | `bibleFormat: { mode: "slim", maxWords: 700, contextText: text }` | Yes |
| Temp 0.35 | Hardcoded | Yes |
| maxTokens | `min(1200, defaultMaxTokens + 400)` | Yes (settings-coupled) |
| Empty → clear error | `"Select a passage or write some prose first."` | Yes |
| Hybrid default local | `DEFAULT_HYBRID_TOOL_SOURCE.continuity = "local"` | Yes |
| Entry: More / Selection / Ctrl+K | ExtraTools runAi · DocumentEditor · CommandPalette | Yes |

### 2.4 Continuity gaps (not Replace)

| ID | Severity | Finding |
|----|----------|---------|
| C-1 | **medium** | **No `excludeFromAi` guard.** Feedback/Shrink use `recentProseForStoryTools(..., excludeFromAi)`. Continuity uses `getRecentEditorText(1200)` / selection text with no document exclude check → research docs marked exclude-from-AI can still feed Continuity via toolbar/palette/recent path. |
| C-2 | **medium** | **No pending freeze on More / toolbar / palette.** Selection menu passes `{ text }` only (OK for coach). Toolbar/More call `runContinuityCoach()` live — if focus blur clears selection, falls back to recent window, not the highlight the user thought they had. |
| C-3 | **low** | **Double windowing:** `passageForCoach` windows, then `buildContinuityPrompt` windows again. Harmless but redundant. |
| C-4 | **low** | `beforeSnippet` is first 400 chars of *already tail-windowed* text — fine for display; not used for Replace. |
| C-5 | **low** | HOW “Edit version” for Continuity not exposed (only selection-rewrite tools get Edit/Preview buttons). Content is still readable; no card body edit affordance without a general edit path. |
| C-6 | **question** | Insert notes still available — intentional per assistive plan (“optional Insert as notes”). Risk: user pastes a long critique into manuscript by habit. Mitigated by label “Insert notes” + no Replace. |

### 2.5 Continuity trust summary

```
Intent → runContinuityCoach → History card (tool:"continuity")
       → UI: Insert notes | Track promises | Copy
       → Replace: HARD BLOCK (allowlist)
       → Manuscript/Bible/Canvas: never auto-mutated
```

**Continuity Replace suppressed: PASS (high confidence).**

---

## 3. Feedback — quality & trust

### 3.1 Implementation

```170:181:/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts
export async function runFeedback(): Promise<string> {
  const prep = prepareStoryToolSelection(selectionOrRecent());
  toastSoftWarnIfNeeded(prep);
  return runGeneration({
    tool: "feedback",
    label: "Feedback • 5-point critique",
    userPrompt: `Give a 5-point critique of this passage (clarity, character, pacing, prose, emotional impact). Be specific.\n\n"""\n${prep.text}\n"""`,
    useBible: true,
    temperature: 0.5,
    maxTokens: FEEDBACK_MAX_TOKENS,
    beforeSnippet: prep.beforeSnippet,
  });
}
```

| Dimension | Value |
|-----------|-------|
| Empty gate | `requireStoryToolSource` — `"Select text or write some prose first."` |
| excludeFromAi | Honored on recent fallback |
| Window | `windowSelection` start-biased, default **1200** words |
| Soft warn | ≥ **6000** words toast |
| maxTokens | **700** fixed |
| temp | **0.5** |
| System | Default fiction assistant (+ Bible continuity hint when Bible on) |
| Bible | `useBible: true` with **default full** format (up to ~1500w) — not slim |
| Replace | **No** (`feedback` off allowlist) |
| Hybrid default | **cloud** (`DEFAULT_HYBRID_TOOL_SOURCE.feedback`) |
| Entries | Selection → open Feedback panel (freezes spark pending); More section; toolbar pin |

### 3.2 Trust assessment

| Check | Status |
|-------|--------|
| Invent-on-empty hard block | **Pass** (`storyToolsTrust.test.ts`) |
| Replace hidden | **Pass** |
| History-only | **Pass** |
| Insert still shown | Yes — can paste critique into MS (same class of “notes” risk as Continuity) |
| Selection freeze | Selection menu freezes spark source; panel uses `resolveToolSource` via `selectionOrRecent` (cursor expand + recent) |

### 3.3 Feedback quality assessment

| Strength | Weakness |
|----------|----------|
| Clear five axes (clarity, character, pacing, prose, emotional impact) | No system craft prompt (unlike Sensory) — model freestyles structure |
| Fixed 700 tok keeps cost bounded | 700 may truncate deep multi-paragraph critiques |
| Hybrid default cloud favors stronger critique models when BYOK | Local mode still routes feedback to Ollama (weaker critique) |
| Bible inject can ground cast/world notes | Full Bible + 1200w passage is token-heavy for a critique |
| Specificity asked | No required format (numbered list / severity / quote anchors) — inconsistent output |
| Soft-warn on huge selections | **Start-window**: pacing/ending critique of a long selection is blind to the tail |

**Quality grade: C+ / usable.** Good enough as a familiar “quick critique,” not a structured beta-reader suite. Overlaps with plugin “Simulate Beta Reader” / “Find Plot Holes.”

### 3.4 Feedback findings

| ID | Severity | Finding |
|----|----------|---------|
| F-1 | medium | No specialized system prompt or output schema → uneven quality |
| F-2 | medium | Start-biased window mis-critiques long selections (ending invisible) |
| F-3 | low | Full Bible default is wasteful for critique; Continuity uses slim |
| F-4 | low | `beforeSnippet` capped at 400 chars of windowed text — OK for advisory |
| F-5 | low | Selection menu opens Feedback **panel** (extra click) vs Continuity runs immediately — inconsistent UX |
| F-6 | question | Should Feedback offer “Track issues” into Promise tracker? Currently Continuity-only |

---

## 4. Shrink Ray — usefulness & trust

### 4.1 Implementation

```186:197:/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts
export async function runShrinkRay(): Promise<string> {
  const prep = prepareStoryToolSelection(selectionOrRecent());
  toastSoftWarnIfNeeded(prep);
  return runGeneration({
    tool: "shrink",
    label: "Shrink Ray",
    userPrompt: `Summarize this chapter/passage into numbered story beats (bullet list).\n\n"""\n${prep.text}\n"""`,
    useBible: true,
    temperature: 0.4,
    maxTokens: SHRINK_RAY_MAX_TOKENS,
    beforeSnippet: prep.beforeSnippet,
  });
}
```

| Dimension | Value |
|-----------|-------|
| Empty gate | Same invent-on-empty hard block |
| Window | Start ~1200 words |
| maxTokens | **500** fixed |
| temp | **0.4** |
| Replace | **No** (`shrink` off allowlist) |
| Hybrid | Unlisted tool → **local** default |
| System | Default + Bible hint |

### 4.2 Usefulness assessment

| Intended job | Reality |
|--------------|---------|
| Compress chapter → numbered beats | Works for ≤1200w passages |
| Outline / scene planning aid | Beats land only in History (Insert / Copy). **No** one-click → Draft scenes / Canvas cards / Bible beats |
| Full chapter | Start-window drops climax/resolution — **major usefulness hole** for “chapter” framing in the prompt |
| Token budget 500 | Enough for ~8–15 short beats; long multi-POV chapters will compress poorly even when fully in context |

**Usefulness grade: B- for short selections; C for true chapter-length.** Prompt says “chapter/passage” but input path is selection-window, not document/chapter scope.

### 4.3 Shrink findings

| ID | Severity | Finding |
|----|----------|---------|
| SR-1 | **medium** | Start-biased window + “chapter” prompt = missing ending beats |
| SR-2 | medium | No structured handoff to Draft/Canvas/outline (History-only dead-end for planners) |
| SR-3 | low | Overlap with plugin “Chapter Summary” (prose synopsis vs beats) — labels help, but cognitive load |
| SR-4 | low | maxTokens 500 may cut mid-list on dense passages |
| SR-5 | low | No craft system prompt (“output only numbered beats”) — preamble risk |
| SR-6 | **pass** | Replace suppressed; invent-on-empty blocked; windowing tested |

---

## 5. Sensory Rewrite — trust, window, Replace

### 5.1 Implementation

```210:250:/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts
export async function runSensoryRewrite(): Promise<string> {
  const source = resolveToolSource({
    pending: useSparkSettings.getState().pendingSource,
    allowCursorExpand: true,
  });
  const fullText = source?.text.trim() || selectionOrRecent();
  const windowed = windowSelection(fullText);
  // ... soft warn, slim bible ...
  return runGeneration({
    tool: "sensory",
    label: "Sensory Rewrite",
    userPrompt: buildSensoryUserPrompt(windowed.text, windowed.truncated),
    // ...
    maxTokens: rewriteClassMaxTokens(
      windowed.windowWords,
      SENSORY_MAX_TOKENS_FLOOR,
    ),
    // Full original for History Replace/diff; prompt alone is windowed.
    beforeSnippet: fullText,
    sourceFrom: source?.from,
    sourceTo: source?.to,
    system: sparkSystemPrompt("sensory"),
  });
}
```

| Dimension | Value |
|-----------|-------|
| Prompt window | First **1200** words (`windowSelection`) |
| Truncation note in prompt | Yes when truncated |
| beforeSnippet | **Full** `fullText` (unbounded) |
| sourceFrom/To | **Full** selection range when known |
| maxTokens | `rewriteClassMaxTokens(windowWords, floor 250)` ≤ **1800** |
| temp | **0.75** |
| Bible | Slim 700, contextText = windowed |
| System | Sensory craft prompt (output-only, preserve meaning) |
| Replace | **Yes** (allowlist) |
| Preview / wordDiff | Yes (`isSelectionRewriteHistoryTool("sensory")`) |
| Hybrid | Unlisted → local |

### 5.2 Critical range / window mismatch

```
User selects 3000 words  [from=A, to=B]
Model receives words 1…1200 only
Card stores sourceFrom=A, sourceTo=B, beforeSnippet=all 3000 words
User clicks Replace
→ Editor deletes A…B (all 3000) and inserts rewrite of 1200
→ Words 1201…3000 are destroyed without model having seen them
```

This is **silent manuscript truncation via explicit Replace** — still user-initiated, but the UI does not warn that Replace is partial. Soft-warn only fires at ≥6000 words; truncation starts at 1200 with only a prompt-side note the user may never read.

| ID | Severity | Finding |
|----|----------|---------|
| S-1 | **critical / high** | **Windowed rewrite + full-range Replace = tail data loss.** Prefer: (a) clamp source range to windowed span, (b) refuse Replace when truncated, (c) rewrite full selection without window, or (d) store windowed beforeSnippet + range only. |
| S-2 | **high** | `beforeSnippet: fullText` can bloat History cards and blow `wordDiff` LCS (`n×m > 50_000` coarse fallback) on long selections |
| S-3 | medium | More Tools / toolbar one-shot does **not** freeze pending before run — blur may lose exact range (falls back to recent without range → Replace uses live selection / insert) |
| S-4 | medium | When range missing, `replaceSelectionInEditor` on empty selection **inserts** — “Replace” mislabeled |
| S-5 | low | No selection menu entry for Sensory (More/toolbar only) — discoverability |
| S-6 | **pass** | Craft system prompt; slim Bible; maxTokens hard-capped; soft-warn ≥6k |
| S-7 | **pass** | Output-only instruction; History propose path |

**Sensory is the worst trust offender in this feature set** despite being on the “good” Replace allowlist.

---

## 6. Quick Edit — range safety

### 6.1 Implementation

```253:272:/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts
export async function runQuickEdit(instruction: string): Promise<string> {
  const source = resolveToolSource({
    pending: useSparkSettings.getState().pendingSource,
    allowCursorExpand: true,
  });
  const text = source?.text.trim() || selectionOrRecent();
  return runGeneration({
    tool: "quickEdit",
    label: "Quick Edit",
    userPrompt: `Apply this edit instruction exactly:\n${instruction}\n\nOriginal:\n"""\n${text}\n"""\n\nOutput only the edited text.`,
    useBible: true,
    temperature: 0.55,
    maxTokens: rewriteClassMaxTokens(
      countPromptWords(text),
      QUICK_EDIT_MAX_TOKENS_FLOOR,
    ),
    beforeSnippet: text,
    sourceFrom: source?.from,
    sourceTo: source?.to,
  });
}
```

UI (`QuickEditPanel`):

- Shows source snippet from `resolveToolSource` (pending + cursor expand)
- Disables Apply when instruction empty or AI offline
- Selection menu freezes spark pending via `captureSparkSource` then opens More → Quick Edit

### 6.2 Range safety analysis

| Scenario | Behavior | Safe? |
|----------|----------|-------|
| Selection menu → freeze range → Apply | `sourceFrom`/`sourceTo` stored; Replace uses range | **Yes** (if editor doc unchanged) |
| Exact selection still live | resolve prefers exact + range | **Yes** |
| Pending text without range (fallback freeze) | Text only; Replace falls to live selection | **Partial** — correct policy, easy to mis-apply |
| Cursor expand (`allowCursorExpand: true`) | May capture unintended sentence + range | **Medium risk** — silent scope expansion |
| Recent prose fallback via `selectionOrRecent` | No range; invent-on-empty blocked if excludeFromAi + empty | **OK** for text; Replace is live-selection-dependent |
| Stale range after heavy edit | `replaceRangeInEditor` still applies offsets | **High if user edited** — same class as Rewrite; no version stamp |
| Long selection (no window) | Full text in prompt; maxTokens ≤1800 | **Context blow-up** + **truncated output** risk on Replace |
| Empty instruction | UI blocks; runner does not re-validate | **Low** (direct API only) |
| Invalid ranges | `hasValidSourceRange` requires `to > from`; never synthesizes 0…len | **Pass** (resolveToolSource tests) |

### 6.3 Asymmetry vs Sensory

| | Quick Edit | Sensory |
|--|------------|---------|
| Prompt input | **Full** selection | Windowed 1200 start |
| Replace range | Full selection | Full selection |
| Consistency prompt↔range | Aligned (both full) | **Misaligned** when truncated |
| Token risk | Input unbounded; output capped | Input windowed; output capped |

Quick Edit is **safer than Sensory for Replace correctness**, but **riskier for provider context limits** on chapter selections.

### 6.4 Quick Edit findings

| ID | Severity | Finding |
|----|----------|---------|
| Q-1 | **high** | No `windowSelection` — long selections can exceed model context or produce incomplete edits under 1800 maxTokens, then Replace overwrites good prose with truncated edit |
| Q-2 | medium | `allowCursorExpand: true` can scope to a sentence the user did not highlight (panel open without selection) |
| Q-3 | medium | No specialized system prompt (default fiction assistant) — preamble / chatty model risk despite “Output only the edited text” |
| Q-4 | medium | Full Bible default for a local surgical edit is wasteful |
| Q-5 | low | No wordDiff/Preview unless complete + beforeSnippet — actually **has** Preview/diff (selection rewrite set includes quickEdit) — OK |
| Q-6 | **pass** | On Replace allowlist intentionally; invent-on-empty via selectionOrRecent; range not synthesized |
| Q-7 | **pass** | Selection menu freezes spark source before dismiss |

**Range safety grade: B when selection frozen; C+ on long/cursor/recent paths.**

---

## 7. Promise Tracker — extract quality

### 7.1 Extract algorithm

```5:37:/home/davis/Documents/DreamCatcher/src/domain/continuity/promiseTracker.ts
export function extractPromisesFromContinuity(content: string): string[] {
  // Enter section on "## Open questions" (flex heading)
  // Exit on other ## headings or bare Contradictions/Continuity/Author asks
  // Collect bullets (- * • 1. 1) ) when:
  //   inOpen OR text ends with ? OR starts with who|what|why|when|where|how
  // Length 8..280; case-insensitive dedupe
}
```

### 7.2 Store / UI

| Aspect | Behavior |
|--------|----------|
| Storage | Zustand persist `dreamcatcher.promise-tracker` by `projectId` |
| Add | `addFromTexts` dedupes, opens panel |
| Actions | Toggle resolved, remove, clear resolved |
| Manuscript | **Never** touches editor/Bible |
| Empty UX | “No open threads yet” + copy “History → Track promises” |

### 7.3 Extract quality matrix

| Case | Handled? |
|------|----------|
| `## Open questions` + `- Who…?` | Yes |
| `Open questions:` bare line | Yes |
| Numbered `1. …` | Yes |
| Questions in **Continuity flags** ending with `?` | **Yes globally** — can pollute tracker with flags not “promises” |
| **Author asks** non-question bullets | **No** (unless who/what… or `?`) — many “Consider slowing act 2” style asks dropped |
| Paragraph open questions (no bullet) | **No** |
| Nested bullets / bold markdown | Partial (trim only) |
| Duplicate across cards | Store-level dedupe by exact lowercased text |
| Link to source card / doc / quote | **None** |
| Manual add without Continuity | **None** (panel is read/manage only) |
| Unit tests | **One** happy-path test — no adversarial section/noise cases |

### 7.4 Promise findings

| ID | Severity | Finding |
|----|----------|---------|
| P-1 | **medium** | Global `?` / wh-word capture outside Open questions creates noise (flags/contradictions) |
| P-2 | medium | Author asks largely ignored unless phrased as questions |
| P-3 | medium | No source attribution (which chapter / card / quote) — checklist becomes orphan |
| P-4 | low | No manual “add promise” UI |
| P-5 | low | Thin tests vs brittle markdown parsers |
| P-6 | **pass** | Never mutates manuscript; Continuity-only Track button; project-scoped persist |
| P-7 | **pass** | Panel copy states advisory-only |

**Extract quality grade: C.** Works on clean Continuity digests; degrades with freeform model output.

---

## 8. Shared infrastructure

### 8.1 Invent-on-empty (Feedback / Shrink / Quick Edit / Plugins)

```34:50:/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts
export const STORY_TOOL_EMPTY_SOURCE_ERROR =
  "Select text or write some prose first.";

export function requireStoryToolSource(
  selectionOrPending: string | null | undefined,
  recentProse: string | null | undefined,
): string {
  const text =
    selectionOrPending?.trim() || recentProse?.trim() || "";
  if (!text) {
    throw new Error(STORY_TOOL_EMPTY_SOURCE_ERROR);
  }
  return text;
}
```

- **Pass** with unit tests  
- Continuity uses a **sibling** error string and **does not** use this helper  
- Sensory uses `selectionOrRecent()` only as fallback after resolveToolSource — same hard block path when both empty  

### 8.2 Windowing helper (Feedback / Shrink)

`prepareStoryToolSelection` + `feedbackShrinkWindowing.test.ts`:

- Default window 1200, soft-warn 6000, beforeSnippet ≤400 from **windowed** text  
- **Pass** for token hygiene  
- Start-bias is a product choice (rewrite tools keep start; Continuity keeps **tail**) — wrong default for Shrink “chapter”  

### 8.3 maxTokens rewrite-class (Sensory / Quick Edit)

`rewriteClassMaxTokens`: `max(floor, words*3)` capped at **1800** — tested; closes historical runaway.

### 8.4 Replace allowlist (closed)

| Tool | Replace | Insert | Preview/diff |
|------|---------|--------|--------------|
| feedback | no | yes (generic) | no |
| shrink | no | yes | no |
| sensory | **yes** | Insert after | yes |
| quickEdit | **yes** | Insert after | yes |
| continuity | **no** | Insert notes | no |

Tests in `historyApply.test.ts` and `storyToolsTrust.test.ts` are authoritative.

### 8.5 AI routing

| Tool | Hybrid map | Default |
|------|------------|---------|
| feedback | yes | cloud |
| continuity | yes | local |
| shrink / sensory / quickEdit | **no** | local (unknown → local) |

Writers expecting cloud quality for Quick Edit / Sensory in hybrid mode must rely on global cloud mode — **not** per-tool map (**low/question**).

### 8.6 Offline gating

| Entry | Gated? |
|-------|--------|
| ExtraTools Feedback / Quick Edit panels | `useCanUseAi` disable + banner |
| More Tools AI rows | `requiresAi` + busy |
| Toolbar RunAi buttons | disabled when offline |
| Selection Continuity | toast + Settings CTA |
| Command palette Continuity | canUseAi check |
| Selection Feedback | opens panel (panel shows offline banner) |

---

## 9. Entry-point matrix (exhaustive)

| Entry | Feedback | Shrink | Sensory | Quick Edit | Continuity | Promises |
|-------|----------|--------|---------|------------|------------|----------|
| Selection menu (sentence+) | Panel (freeze spark) | — | — | Panel section (freeze) | Immediate run `{text}` | — |
| Selection menu (word) | — | — | — | Yes | — | — |
| More Tools | Section | runAi | runAi | Section | runAi | Panel open |
| Toolbar pin | Pill panel | One-shot | One-shot | Pill panel | One-shot | Panel open |
| Command palette | — | — | — | — | Yes | — |
| History Track promises | — | — | — | — | Source only | Consumes |

**Freeze discipline:** Strong for selection-driven Quick Edit / Feedback. **Weak** for one-shot More/toolbar Sensory / Shrink / Continuity (live resolve only).

---

## 10. Test coverage snapshot

| Area | Coverage | Gaps |
|------|----------|------|
| invent-on-empty / excludeFromAi | `storyToolsTrust.test.ts` | No integration run* tests |
| Replace allowlist | `historyApply.test.ts` | — |
| Feedback/Shrink window | `feedbackShrinkWindowing.test.ts` | Soft-warn toast not integration-tested |
| rewriteClassMaxTokens | `selectionBudget.test.ts` | Sensory full-range vs window not tested |
| Continuity prompt/window | `buildContinuityPrompt.test.ts` | excludeFromAi, entry freeze |
| Promise extract | **1** happy path | Noise sections, Author asks, no bullets |
| Promise panel | Smoke + empty stability | Track promises click path |
| resolveToolSource | Solid pure tests | — |

**Missing high-value tests:**

1. Sensory: when truncated, stored range must not exceed windowed text (or Replace disabled).  
2. Continuity: `canReplaceFromHistory` already tested; add HistoryCardView showReplace false for continuity card (component).  
3. Promise extract adversarial suite.  
4. Quick Edit maxTokens vs long selection Replace completeness policy.

---

## 11. Severity-ranked findings (all features)

### Critical / High

| ID | Sev | Feature | Finding | Suggested fix direction |
|----|-----|---------|---------|-------------------------|
| S-1 | **critical→high** | Sensory | Windowed prompt + full Replace range truncates manuscript tail | Align range/beforeSnippet to window; or block Replace when `truncated`; or warn in UI |
| S-2 | high | Sensory | Full `beforeSnippet` on long selections | Cap beforeSnippet; diff against windowed source |
| Q-1 | high | Quick Edit | Unwindowed input + 1800 maxTokens → incomplete Replace | Window + soft-warn; or scale maxTokens with hard cap messaging; refuse Replace if output << input |

### Medium

| ID | Sev | Feature | Finding |
|----|-----|---------|---------|
| C-1 | medium | Continuity | No excludeFromAi on recent/selection path |
| C-2 | medium | Continuity / one-shots | No pending freeze on toolbar/More |
| F-1 | medium | Feedback | Weak prompt structure / no system craft |
| F-2 | medium | Feedback | Start-window blinds ending critique |
| SR-1 | medium | Shrink Ray | Start-window misses chapter ending beats |
| SR-2 | medium | Shrink Ray | No handoff to Draft/Canvas |
| S-3 | medium | Sensory | One-shot freeze gap |
| Q-2 | medium | Quick Edit | Cursor expand may widen scope silently |
| Q-3 | medium | Quick Edit | No craft system prompt |
| P-1 | medium | Promises | Global `?` noise from non-open sections |
| P-2 | medium | Promises | Author asks under-extracted |
| P-3 | medium | Promises | No source attribution |

### Low / Question

| ID | Sev | Feature | Finding |
|----|-----|---------|---------|
| C-3–C-5 | low | Continuity | Double window; limited edit affordance |
| F-3–F-5 | low | Feedback | Full Bible cost; panel vs immediate; overlap plugins |
| SR-3–SR-5 | low | Shrink | Overlap, preamble, 500 tok |
| S-4–S-5 | low | Sensory | Replace→Insert fallback; discoverability |
| Q-4 | low | Quick Edit | Full Bible for surgical edit |
| P-4–P-5 | low | Promises | No manual add; thin tests |
| F-6 | question | Feedback | Track into promises? |
| C-6 | question | Continuity | Keep Insert notes vs Copy-only stricter mode |
| R-1 | question | Routing | Map shrink/sensory/quickEdit into hybrid UI? |

---

## 12. Continuity must not Replace — acceptance checklist

| Check | Result |
|-------|--------|
| `continuity` ∉ `HISTORY_REPLACE_ALLOWLIST` | **PASS** |
| `canReplaceFromHistory("continuity") === false` | **PASS** |
| History UI `showReplace` false for continuity cards | **PASS** (derived) |
| Unit tests forbid continuity Replace | **PASS** |
| Continuity does not call editor mutate APIs | **PASS** |
| Track promises only mutates promise store | **PASS** |
| Insert notes is explicit opt-in | **PASS** (labeled) |
| System prompt forbids rewrite | **PASS** |

**Product contract “Continuity must not Replace”: SATISFIED.**

---

## 13. Per-feature scorecard

### Feedback
- **Trust:** A−  
- **Quality:** C+  
- **Efficiency:** B (fixed tok; full Bible drag)  
- **UX:** B  

### Shrink Ray
- **Trust:** A−  
- **Usefulness:** C+ / B− (length-dependent)  
- **Efficiency:** A−  
- **UX:** B− (one-shot, no freeze)  

### Sensory Rewrite
- **Trust:** **D** on long selections; B on short  
- **Quality:** B+ (craft system)  
- **Efficiency:** B  
- **UX:** B−  

### Quick Edit
- **Trust:** B / B+ with frozen range  
- **Quality:** B  
- **Efficiency:** C on long selections  
- **UX:** B+ (panel + freeze)  

### Continuity Coach
- **Trust:** **A** (Replace) / B+ overall (excludeFromAi gap)  
- **Quality:** B+ (structured system)  
- **Efficiency:** A− (slim bible, tail window)  
- **UX:** A−  

### Promise Tracker
- **Trust:** **A**  
- **Extract quality:** C  
- **UX:** B  

---

## 14. Recommended fix priority (for Wave 3 synthesis)

1. **P0 — Sensory window/Replace alignment (S-1, S-2)**  
2. **P1 — Quick Edit long-selection policy (Q-1)** + soft-warn/window parity with rewrite-class  
3. **P1 — Continuity excludeFromAi (C-1)** + optional pending freeze for one-shots (C-2 / S-3)  
4. **P2 — Promise extract tighten (P-1, P-2)** + tests; optional Author asks section  
5. **P2 — Feedback system prompt + optional slim Bible (F-1, F-3)**  
6. **P2 — Shrink Ray tail/chapter window option (SR-1)** or document-scoped mode  
7. **P3 — Hybrid routing map for sensory/quickEdit/shrink; manual promise add; Edit on Continuity cards**

---

## 15. File reference index (absolute)

| Role | Path |
|------|------|
| Story runners | `/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts` |
| Continuity runner | `/home/davis/Documents/DreamCatcher/src/domain/tools/runContinuityCoach.ts` |
| Continuity prompt | `/home/davis/Documents/DreamCatcher/src/domain/tools/buildContinuityPrompt.ts` |
| Promise extract | `/home/davis/Documents/DreamCatcher/src/domain/continuity/promiseTracker.ts` |
| History apply policy | `/home/davis/Documents/DreamCatcher/src/domain/history/historyApply.ts` |
| History card UI | `/home/davis/Documents/DreamCatcher/src/components/sidebar-right/HistoryCardView.tsx` |
| Extra tools UI | `/home/davis/Documents/DreamCatcher/src/components/tools/extra/ExtraTools.tsx` |
| Selection wiring | `/home/davis/Documents/DreamCatcher/src/components/editor/DocumentEditor.tsx` |
| Toolbar | `/home/davis/Documents/DreamCatcher/src/components/shell/ToolBar.tsx` |
| Promise panel | `/home/davis/Documents/DreamCatcher/src/components/continuity/PromiseTrackerPanel.tsx` |
| Promise store | `/home/davis/Documents/DreamCatcher/src/stores/promiseTrackerStore.ts` |
| Selection budget | `/home/davis/Documents/DreamCatcher/src/domain/tools/selectionBudget.ts` |
| Tool source | `/home/davis/Documents/DreamCatcher/src/domain/tools/resolveToolSource.ts` |
| Generation pipe | `/home/davis/Documents/DreamCatcher/src/domain/history/runGeneration.ts` |
| HOW should | `/home/davis/Documents/DreamCatcher/docs/plans/HOW-IT-SHOULD-WORK.md` |
| Assistive plan | `/home/davis/Documents/DreamCatcher/docs/plans/assistive-ai.md` |

---

## 16. Audit meta

- **Read-only:** no code changes in this pass  
- **Method:** source + unit tests + HOW-IT-SHOULD-WORK / HOW-IT-WORKS / assistive docs  
- **Not exercised:** live model quality A/B; E2E browser Replace on truncated sensory  
- **Confidence:** High on Replace allowlist / Continuity suppression / invent-on-empty; High on Sensory window/range mismatch (static proof); Medium on real-world promise extract noise  

---

*End of Wave 1 feature audit `04-story-extras-continuity`.*
