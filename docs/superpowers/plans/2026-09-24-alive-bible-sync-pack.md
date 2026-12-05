# Alive Bible Sync Pack Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Flush manuscript (and dirty Bible) on chapter switch / Home / blur / Cmd+S; give selection AI tools capped lookback + genre guard; Related Words History Insert-after; ship Approach B `bibleSync` (heuristic harvest chips, manual + quiet idle chapter update with safe Supporting auto-create and review queue).

**Architecture:** Keep TipTap 600ms debounce autosave; add explicit flush paths. Add pure selection lookback + genre-guard helpers consumed by rewrite-class runners. Extend History Insert-after eligibility for Related Words (`describe` + related-words). New dedicated `src/domain/bibleSync/` service owns harvest, chapter sync orchestration, apply policy, and review queue — Analyze stays the full-pass UI and is not replaced.

**Tech Stack:** TypeScript, React, Zustand (+ persist), TipTap, Vitest (node + happy-dom), existing `callAI` / History / `formatForPromptDetailed`.

**Spec:** `docs/superpowers/specs/2026-09-24-alive-bible-sync-pack-design.md`  
**Path map:** `/workspace/DreamCatcher-QA/alive-bible-pack-path-map.md` (use REAL PATHS below)

## Global Constraints

- Worktree: `/workspace/DreamCatcher-main-retest` on branch `feat/alive-bible-sync-pack`.
- Never dump full manuscript into selection or sync prompts.
- Auto-apply **only** safe Supporting character / location **creates** (name ± one-line note); all updates, promotions, relationships, world rules, deletes, and ambiguous merges → review queue.
- Chapter sync: manual button **plus** quiet idle (debounced, chapter-scoped, content-hash skip).
- Quiet bible updates default **ON**; Settings toggle `"Quiet bible updates while writing"` via explicit `setQuietBibleUpdates(boolean)` (settingsStore pattern).
- Honor `excludeFromAi` documents and `aiHiddenFields`.
- Do **not** force-push main; PR → squash-merge when green. Never log API keys. No Cursor cloud agents.
- Standing loop: failing test → minimal impl → pass → commit per task.
- After this pack ships: deferred OOS (background whole-project Analyze engine, Insert before) — see plan footer only; **not** tasks here.

---

## File structure map

| Area | Files | Responsibility |
|------|--------|----------------|
| Autosave flush | `src/components/editor/DocumentEditor.tsx`, `src/stores/projectStore.ts`, `src/stores/bibleStore.ts`, `src/lib/navigationHistory.ts`, `src/lib/useMenuBridge.ts`, `src/lib/flushPendingSaves.ts` (new) | Flush pending manuscript + Bible timers on unmount / selectDocument / Home / close / blur / Cmd+S; stop lying `saveStatus: "saved"` on select |
| Lookback + genre | `src/domain/tools/selectionLookback.ts` (new), `selectionLookback.test.ts`, `src/domain/tools/genreWorldGuard.ts` (new), `genreWorldGuard.test.ts` | Capped words-before-selection + chapter chip + shared craft line |
| Wire tools | `src/domain/tools/runRewrite.ts`, `runSpark.ts`, `runStoryTools.ts` | Inject lookback into prompts + `contextText`; Looked-at honesty for lookback / unlisted harvest |
| Related Words Insert | `src/domain/history/historyApply.ts`, `historyApply.test.ts`, `src/components/sidebar-right/HistoryCardView.tsx`, `historyCardWindowReplace.test.tsx` | Insert-after for Related Words (`describe` + related-words path) |
| bibleSync harvest | `src/domain/bibleSync/harvestProperNames.ts`, `harvestProperNames.test.ts`, `types.ts`, `index.ts` | Heuristic proper-name chips not in Bible/Series Codex |
| Chapter sync + policy | `src/domain/bibleSync/applyPolicy.ts`, `applyPolicy.test.ts`, `chapterSync.ts`, `chapterSync.test.ts`, `reviewQueue.ts`, `src/stores/bibleSyncStore.ts` | Manual chapter update; safe auto-create; review queue |
| Idle + settings | `src/domain/bibleSync/contentHash.ts`, `idleChapterSync.ts`, `src/stores/settingsStore.ts`, `src/components/settings/SettingsModal.tsx` | 30–60s idle debounce, hash skip, quiet toggle default ON |
| UI entry | `src/components/bible/BibleModal.tsx` and/or `src/components/analyze/AnalyzePanel.tsx`, harvest chips near selection / History | “Update bible from this chapter”; harvest “Add as Supporting”; review toast |
| Spec / plan | `docs/superpowers/specs/2026-09-24-alive-bible-sync-pack-design.md`, this plan | Locked design + executable steps |

---

### Task 1: Autosave flush + Cmd+S

**Files:**
- Create: `src/lib/flushPendingSaves.ts`
- Create: `src/lib/flushPendingSaves.test.ts`
- Modify: `src/stores/bibleStore.ts` (export `flushPendingBiblePersist`)
- Modify: `src/stores/projectStore.ts` (`selectDocument`, `closeProject` await flush)
- Modify: `src/components/editor/DocumentEditor.tsx` (unmount flush; blur / visibilitychange; export/register pending)
- Modify: `src/lib/navigationHistory.ts` (`applyHomeNavigation` flush before close)
- Modify: `src/lib/useMenuBridge.ts` (Cmd/Ctrl+S → flush)

**Interfaces:**
- Consumes: `persistDocumentBody`, `setDocumentBodyLocal`, `saveStatus`, bible `persist` / module `saveTimer`
- Produces:
  - `flushPendingManuscriptSave(): Promise<void>`
  - `flushPendingBiblePersist(): Promise<void>`
  - `flushAllPendingSaves(): Promise<void>` (manuscript then bible)
  - `registerManuscriptFlush(fn: (() => Promise<void>) | null): void` (DocumentEditor registers live flush; clears on unmount after calling once)

- [ ] **Step 1: Write the failing flush unit tests**

```ts
// src/lib/flushPendingSaves.test.ts
import { describe, expect, it, vi, beforeEach } from "vitest";

const persistDoc = vi.fn(async () => {});
const persistBible = vi.fn(async () => {});

vi.mock("@/stores/projectStore", () => ({
  useProjectStore: {
    getState: () => ({
      saveStatus: "dirty",
      activeDocumentId: "doc-1",
      documents: [{ id: "doc-1", body: "<p>edited</p>" }],
      persistDocumentBody: persistDoc,
    }),
  },
}));

describe("flushPendingSaves", () => {
  beforeEach(() => {
    persistDoc.mockClear();
    persistBible.mockClear();
  });

  it("flushAllPendingSaves calls registered manuscript flush then bible flush", async () => {
    const { registerManuscriptFlush, registerBibleFlush, flushAllPendingSaves } =
      await import("@/lib/flushPendingSaves");
    registerManuscriptFlush(async () => {
      await persistDoc("doc-1", "<p>edited</p>");
    });
    registerBibleFlush(async () => {
      await persistBible();
    });
    await flushAllPendingSaves();
    expect(persistDoc).toHaveBeenCalledWith("doc-1", "<p>edited</p>");
    expect(persistBible).toHaveBeenCalled();
  });

  it("flushAllPendingSaves is a no-op when nothing registered and status saved", async () => {
    const { registerManuscriptFlush, registerBibleFlush, flushAllPendingSaves } =
      await import("@/lib/flushPendingSaves");
    registerManuscriptFlush(null);
    registerBibleFlush(null);
    await flushAllPendingSaves();
    expect(persistDoc).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /workspace/DreamCatcher-main-retest && npx vitest run src/lib/flushPendingSaves.test.ts`  
Expected: FAIL — module or exports not found.

- [ ] **Step 3: Minimal flush module + bible flush export**

```ts
// src/lib/flushPendingSaves.ts
type FlushFn = () => Promise<void>;

let manuscriptFlush: FlushFn | null = null;
let bibleFlush: FlushFn | null = null;

export function registerManuscriptFlush(fn: FlushFn | null): void {
  manuscriptFlush = fn;
}

export function registerBibleFlush(fn: FlushFn | null): void {
  bibleFlush = fn;
}

export async function flushAllPendingSaves(): Promise<void> {
  if (manuscriptFlush) await manuscriptFlush();
  if (bibleFlush) await bibleFlush();
}
```

In `bibleStore.ts`, after the module `saveTimer` / `persist`:

```ts
export async function flushPendingBiblePersist(): Promise<void> {
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
  await useBibleStore.getState().persist();
}

// inside create(...), after persist definition is fine — register once at module load:
import { registerBibleFlush } from "@/lib/flushPendingSaves";
registerBibleFlush(() => flushPendingBiblePersist());
```

- [ ] **Step 4: DocumentEditor — flush on unmount / blur / visibility hidden**

Replace the clearTimeout-only cleanup. Keep `AUTOSAVE_MS = 600`. Sketch:

```ts
const flushNow = useCallback(async () => {
  if (saveTimer.current) {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
  }
  const id = docIdRef.current;
  const ed = editor; // capture from closure / ref
  if (!ed) return;
  const html = ed.getHTML();
  const body = html === "<p></p>" ? "" : html;
  setDocumentBodyLocal(id, body);
  await persistDocumentBody(id, body);
}, [editor, persistDocumentBody, setDocumentBodyLocal]);

useEffect(() => {
  registerManuscriptFlush(() => flushNow());
  return () => {
    void flushNow().finally(() => registerManuscriptFlush(null));
  };
}, [flushNow]);

useEffect(() => {
  const onBlur = () => { void flushAllPendingSaves(); };
  const onVis = () => {
    if (document.visibilityState === "hidden") void flushAllPendingSaves();
  };
  window.addEventListener("blur", onBlur);
  document.addEventListener("visibilitychange", onVis);
  return () => {
    window.removeEventListener("blur", onBlur);
    document.removeEventListener("visibilitychange", onVis);
  };
}, []);
```

- [ ] **Step 5: selectDocument / closeProject / Home / Cmd+S**

`projectStore.ts` — do **not** set `saveStatus: "saved"` until flush completes:

```ts
selectDocument: async (id) => {
  await flushAllPendingSaves();
  set({ activeDocumentId: id, saveStatus: "saved" });
},

closeProject: async () => {
  await flushAllPendingSaves();
  set({
    activeProjectId: null,
    activeDocumentId: null,
    documents: [],
    saveStatus: "saved",
    liveWordCount: 0,
  });
},
```

Update callers that assume sync `selectDocument` / `closeProject` to `void selectDocument(id)` / `await` where already async. `applyHomeNavigation` already calls `closeProject()` — make it `await closeProject()` (make `applyHomeNavigation` async).

`useMenuBridge.ts` keydown:

```ts
if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
  event.preventDefault();
  void flushAllPendingSaves();
}
```

- [ ] **Step 6: Run flush tests + navigation smoke unit**

Run: `npx vitest run src/lib/flushPendingSaves.test.ts src/lib/navigationHistory.test.ts`  
Expected: PASS (update navigationHistory tests if `closeProject` became async).

- [ ] **Step 7: Commit**

```bash
git add src/lib/flushPendingSaves.ts src/lib/flushPendingSaves.test.ts \
  src/stores/bibleStore.ts src/stores/projectStore.ts \
  src/components/editor/DocumentEditor.tsx \
  src/lib/navigationHistory.ts src/lib/useMenuBridge.ts
git commit -m "feat(autosave): flush pending manuscript and Bible on switch, home, blur, Cmd+S"
```

---

### Task 2: Selection lookback helper + genre guard

**Files:**
- Create: `src/domain/tools/selectionLookback.ts`
- Create: `src/domain/tools/selectionLookback.test.ts`
- Create: `src/domain/tools/genreWorldGuard.ts`
- Create: `src/domain/tools/genreWorldGuard.test.ts`

**Interfaces:**
- Consumes: plain text + optional `from` index; chapter title string; bible genre/world strings (from Story Bible data)
- Produces:
  - `LOOKBACK_MAX_WORDS = 250`
  - `extractLookbackBeforeSelection(fullPlain: string, selectionFromChar: number, maxWords?: number): string`
  - `buildSelectionContinuityBlock(opts: { lookback: string; chapterTitle?: string | null }): string`
  - `GENRE_WORLD_GUARD_LINE: string` (stable craft line)
  - `buildGenreWorldGuard(opts: { genre?: string; worldRules?: string }): string`

- [ ] **Step 1: Write failing lookback + guard tests**

```ts
// src/domain/tools/selectionLookback.test.ts
import { describe, expect, it } from "vitest";
import {
  LOOKBACK_MAX_WORDS,
  extractLookbackBeforeSelection,
  buildSelectionContinuityBlock,
} from "@/domain/tools/selectionLookback";

describe("extractLookbackBeforeSelection", () => {
  it("returns empty when selection starts at 0", () => {
    expect(extractLookbackBeforeSelection("Hello world", 0)).toBe("");
  });

  it("caps at LOOKBACK_MAX_WORDS before selection", () => {
    const words = Array.from({ length: 400 }, (_, i) => `w${i}`).join(" ");
    const from = words.length; // caret at end
    const look = extractLookbackBeforeSelection(words, from, LOOKBACK_MAX_WORDS);
    expect(look.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(LOOKBACK_MAX_WORDS);
    expect(look).toContain("w399");
    expect(look).not.toContain("w0");
  });

  it("buildSelectionContinuityBlock labels continuity-only and chapter", () => {
    const block = buildSelectionContinuityBlock({
      lookback: "Mara drew her blade.",
      chapterTitle: "The Gate",
    });
    expect(block).toMatch(/continuity/i);
    expect(block).toContain("Chapter: The Gate");
    expect(block).toContain("Mara drew her blade.");
  });
});
```

```ts
// src/domain/tools/genreWorldGuard.test.ts
import { describe, expect, it } from "vitest";
import {
  GENRE_WORLD_GUARD_LINE,
  buildGenreWorldGuard,
} from "@/domain/tools/genreWorldGuard";

describe("genreWorldGuard", () => {
  it("always includes shared craft line", () => {
    const g = buildGenreWorldGuard({});
    expect(g).toContain(GENRE_WORLD_GUARD_LINE);
  });

  it("includes genre and world rules when provided", () => {
    const g = buildGenreWorldGuard({
      genre: "Secondary-world fantasy",
      worldRules: "No firearms.",
    });
    expect(g).toContain("Secondary-world fantasy");
    expect(g).toContain("No firearms.");
  });
});
```

- [ ] **Step 2: Run tests — expect RED**

Run: `npx vitest run src/domain/tools/selectionLookback.test.ts src/domain/tools/genreWorldGuard.test.ts`  
Expected: FAIL — modules not found.

- [ ] **Step 3: Minimal implementation**

```ts
// src/domain/tools/selectionLookback.ts
export const LOOKBACK_MAX_WORDS = 250;

export function extractLookbackBeforeSelection(
  fullPlain: string,
  selectionFromChar: number,
  maxWords = LOOKBACK_MAX_WORDS,
): string {
  const before = fullPlain.slice(0, Math.max(0, selectionFromChar));
  const words = before.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  return words.slice(-maxWords).join(" ");
}

export function buildSelectionContinuityBlock(opts: {
  lookback: string;
  chapterTitle?: string | null;
}): string {
  const parts: string[] = [];
  if (opts.chapterTitle?.trim()) {
    parts.push(`Chapter: ${opts.chapterTitle.trim()}`);
  }
  if (opts.lookback.trim()) {
    parts.push(
      "Continuity lookback (do not rewrite; nearby context only):\n" +
        opts.lookback.trim(),
    );
  }
  return parts.join("\n\n");
}
```

```ts
// src/domain/tools/genreWorldGuard.ts
export const GENRE_WORLD_GUARD_LINE =
  "Honor Genre and world rules; no anachronistic tech, weapons, or factions; do not invent named cast or places unless asked.";

export function buildGenreWorldGuard(opts: {
  genre?: string;
  worldRules?: string;
}): string {
  const parts = [GENRE_WORLD_GUARD_LINE];
  if (opts.genre?.trim()) parts.push(`Genre: ${opts.genre.trim()}`);
  if (opts.worldRules?.trim()) parts.push(`World rules: ${opts.worldRules.trim()}`);
  return parts.join("\n");
}
```

- [ ] **Step 4: Run tests — expect GREEN**

Run: `npx vitest run src/domain/tools/selectionLookback.test.ts src/domain/tools/genreWorldGuard.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/tools/selectionLookback.ts src/domain/tools/selectionLookback.test.ts \
  src/domain/tools/genreWorldGuard.ts src/domain/tools/genreWorldGuard.test.ts
git commit -m "feat(tools): selection lookback helper and genre/world guard"
```

---

### Task 3: Wire lookback into rewrite / expand / describe / quickEdit / sensory + Looked-at

**Files:**
- Modify: `src/domain/tools/runRewrite.ts`
- Modify: `src/domain/tools/runSpark.ts` (`runDescribe`, `runExpand`; Related Words via `runRelatedWords` → describe)
- Modify: `src/domain/tools/runStoryTools.ts` (`runSensoryRewrite`, `runQuickEdit`)
- Create: `src/domain/tools/buildSelectionToolContext.ts` (shared glue)
- Create: `src/domain/tools/buildSelectionToolContext.test.ts`
- Do **not** change Brainstorm invent behavior.

**Interfaces:**
- Consumes: Task 2 helpers; `getActiveEditor` / doc plain text; `useBibleStore.formatForPromptDetailed`; active document title from `projectStore`
- Produces:
  - `buildSelectionToolContext(opts: { selectionText: string; sourceFrom?: number | null; chapterTitle?: string | null }): { continuityBlock: string; genreGuard: string; contextText: string; lookback: string }`
  - Runners pass `contextText: continuity + selection` into `formatForPromptDetailed`
  - History `lookedAtChiclets` remain bible chiclets. Widen `BibleChiclet.kind` in `src/domain/bible/types.ts` with `"lookback" | "unlisted"`. When lookback non-empty, append `{ id: "lookback", label: "Lookback", kind: "lookback" }`. When harvest line used, append `{ id: "unlisted", label: "Unlisted names", kind: "unlisted" }`.

- [ ] **Step 1: Failing glue test**

```ts
// src/domain/tools/buildSelectionToolContext.test.ts
import { describe, expect, it } from "vitest";
import { buildSelectionToolContext } from "@/domain/tools/buildSelectionToolContext";

describe("buildSelectionToolContext", () => {
  it("joins lookback + selection for mention-gate contextText and never embeds full manuscript filler", () => {
    const plain =
      "Alpha Bravo Charlie Delta Echo Foxtrot. " +
      "SELECTION_HERE and more.";
    const from = plain.indexOf("SELECTION_HERE");
    const ctx = buildSelectionToolContext({
      fullPlain: plain,
      selectionText: "SELECTION_HERE",
      sourceFrom: from,
      chapterTitle: "Ch 2",
      genre: "Fantasy",
      worldRules: "No guns.",
    });
    expect(ctx.lookback.length).toBeGreaterThan(0);
    expect(ctx.contextText).toContain("SELECTION_HERE");
    expect(ctx.contextText).toContain("Foxtrot");
    expect(ctx.continuityBlock).toContain("Chapter: Ch 2");
    expect(ctx.genreGuard).toMatch(/Honor Genre/);
    expect(ctx.promptPrefix).toContain(ctx.continuityBlock);
    expect(ctx.promptPrefix).toContain(ctx.genreGuard);
  });
});
```

- [ ] **Step 2: Run — expect RED**

Run: `npx vitest run src/domain/tools/buildSelectionToolContext.test.ts`  
Expected: FAIL.

- [ ] **Step 3: Implement glue**

```ts
// src/domain/tools/buildSelectionToolContext.ts
import {
  buildSelectionContinuityBlock,
  extractLookbackBeforeSelection,
} from "@/domain/tools/selectionLookback";
import { buildGenreWorldGuard } from "@/domain/tools/genreWorldGuard";

export type SelectionToolContextInput = {
  fullPlain: string;
  selectionText: string;
  sourceFrom?: number | null;
  chapterTitle?: string | null;
  genre?: string;
  worldRules?: string;
};

export type SelectionToolContext = {
  lookback: string;
  continuityBlock: string;
  genreGuard: string;
  contextText: string;
  promptPrefix: string;
};

export function buildSelectionToolContext(
  opts: SelectionToolContextInput,
): SelectionToolContext {
  const from = opts.sourceFrom ?? 0;
  const lookback = extractLookbackBeforeSelection(opts.fullPlain, from);
  const continuityBlock = buildSelectionContinuityBlock({
    lookback,
    chapterTitle: opts.chapterTitle,
  });
  const genreGuard = buildGenreWorldGuard({
    genre: opts.genre,
    worldRules: opts.worldRules,
  });
  const contextText = [lookback, opts.selectionText].filter(Boolean).join("\n");
  const promptPrefix = [genreGuard, continuityBlock].filter(Boolean).join("\n\n");
  return { lookback, continuityBlock, genreGuard, contextText, promptPrefix };
}
```

- [ ] **Step 4: Wire runners (rewrite sketch — mirror in spark/storyTools)**

In `runRewrite.ts`, after resolving windowed selection, obtain full plain from active editor (`editor.state.doc.textBetween(0, doc.content.size, "\n")` or existing helper). Build context:

```ts
import { buildSelectionToolContext } from "@/domain/tools/buildSelectionToolContext";
import { getActiveEditor } from "@/lib/editorRegistry";
import { useProjectStore } from "@/stores/projectStore";

const ed = getActiveEditor();
const fullPlain = ed ? ed.state.doc.textBetween(0, ed.state.doc.content.size, "\n") : windowed.text;
const chapterTitle = useProjectStore.getState().activeDocument()?.title ?? null;
const bible = useBibleStore.getState();
const toolCtx = buildSelectionToolContext({
  fullPlain,
  selectionText: windowed.text,
  sourceFrom: from ?? 0,
  chapterTitle,
  genre: bible.data.overview.genre,
  worldRules: bible.data.world.magicRules,
});

const bibleFormatted = bible.enabled
  ? bible.formatForPromptDetailed(undefined, {
      mode: shouldSlimBible(windowed.wordCount) ? "slim" : undefined,
      contextText: toolCtx.contextText,
    })
  : { block: "", chiclets: [] };

// Prepend toolCtx.promptPrefix to the user prompt string before callAI / runGeneration.
// Pass lookedAtChiclets: bibleFormatted.chiclets; if toolCtx.lookback, ensure History UI can show a Lookback chiclet — follow existing BibleChiclet shape in formatBibleForPrompt.ts.
```

Repeat the same `buildSelectionToolContext` + `contextText` + `promptPrefix` pattern in:
- `runSpark.ts` — `runDescribe` and `runExpand` (not brainstorm invent path)
- `runStoryTools.ts` — `runSensoryRewrite` and `runQuickEdit`

- [ ] **Step 5: Run focused tool / prompt tests**

Run: `npx vitest run src/domain/tools/buildSelectionToolContext.test.ts src/domain/tools/selectionLookback.test.ts src/domain/prompt/formatBibleForPrompt.test.ts`  
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/domain/tools/buildSelectionToolContext.ts \
  src/domain/tools/buildSelectionToolContext.test.ts \
  src/domain/tools/runRewrite.ts src/domain/tools/runSpark.ts \
  src/domain/tools/runStoryTools.ts
git commit -m "feat(tools): wire selection lookback and genre guard into rewrite-class runners"
```

---

### Task 4: Related Words Insert-after

**Files:**
- Modify: `src/domain/history/historyApply.ts`
- Modify: `src/domain/history/historyApply.test.ts`
- Modify: `src/components/sidebar-right/HistoryCardView.tsx`
- Modify: `src/components/sidebar-right/historyCardWindowReplace.test.tsx` (or add `historyCardRelatedWordsInsert.test.tsx`)

**Interfaces:**
- Consumes: stored `sourceFrom` / `sourceTo` on History cards; `insertAfterRange`
- Produces:
  - `usesInsertAfterFromHistory(tool: string, label?: string): boolean` — true for selection-rewrite tools, `expand`, **and** Related Words cards
  - Related Words detection: History `tool === "describe"` **and** (`label` matches /related\s*words/i **or** card stores `presetId === "related-words"` if present). Prefer a dedicated helper `isRelatedWordsHistoryCard(card)`.

- [ ] **Step 1: Failing policy tests**

```ts
// append to src/domain/history/historyApply.test.ts
import {
  isRelatedWordsHistoryCard,
  usesInsertAfterFromHistory,
} from "@/domain/history/historyApply";

describe("Related Words insert-after", () => {
  it("detects related words describe cards", () => {
    expect(
      isRelatedWordsHistoryCard({ tool: "describe", label: "Related Words" }),
    ).toBe(true);
    expect(
      isRelatedWordsHistoryCard({ tool: "describe", label: "Describe senses" }),
    ).toBe(false);
  });

  it("usesInsertAfterFromHistory includes related words and expand", () => {
    expect(usesInsertAfterFromHistory("expand")).toBe(true);
    expect(usesInsertAfterFromHistory("rewrite")).toBe(true);
    expect(
      usesInsertAfterFromHistory("describe", "Related Words"),
    ).toBe(true);
    expect(usesInsertAfterFromHistory("describe", "Describe")).toBe(false);
  });
});
```

- [ ] **Step 2: Run — expect RED**

Run: `npx vitest run src/domain/history/historyApply.test.ts`  
Expected: FAIL — exports missing.

- [ ] **Step 3: Implement helpers**

```ts
// src/domain/history/historyApply.ts — add:
export function isRelatedWordsHistoryCard(card: {
  tool: string;
  label?: string;
  presetId?: string;
}): boolean {
  if (card.tool !== "describe") return false;
  if (card.presetId === "related-words") return true;
  return typeof card.label === "string" && /related\s*words/i.test(card.label);
}

export function usesInsertAfterFromHistory(
  tool: string,
  label?: string,
): boolean {
  if (isSelectionRewriteHistoryTool(tool) || tool === "expand") return true;
  return isRelatedWordsHistoryCard({ tool, label });
}
```

Keep Replace allowlist unchanged (Related Words stays Copy/Insert only).

- [ ] **Step 4: HistoryCardView onInsert**

Replace the `(isSelectionRewrite || isExpand)` branch:

```ts
const insertAfter =
  usesInsertAfterFromHistory(card.tool, card.label) && rangeOk;

const onInsert = () => {
  if (!card.content) return;
  if (isRewritePreviewActive()) clearRewritePreview();
  setPreviewing(false);
  if (
    insertAfter &&
    insertAfterRange(card.sourceFrom!, card.sourceTo!, card.content)
  ) {
    flash("Inserted after");
    return;
  }
  if (insertIntoEditor(card.content)) flash("Inserted");
  else flash("No editor");
};
```

Ensure `runRelatedWords` / `runDescribe` for preset `related-words` still persists `sourceFrom` / `sourceTo` on the History card (already stored for describe — verify; if missing, set them when `presetId === "related-words"`).

- [ ] **Step 5: UI test — Insert calls insertAfterRange for Related Words**

Add to `src/components/sidebar-right/historyCardWindowReplace.test.tsx` (same mocks/helpers):

```ts
it("Related Words Insert uses insertAfterRange, not caret insert", () => {
  const card = baseCard({
    tool: "describe",
    label: "Related Words",
    content: "gleaming",
    sourceFrom: 10,
    sourceTo: 16,
    beforeSnippet: "bright",
  });
  useHistoryStore.setState({ cards: [card], activeAbort: null });
  render(<HistoryCardView cardId={card.id} />);
  fireEvent.click(screen.getByRole("button", { name: /insert/i }));
  expect(insertAfterRange).toHaveBeenCalledWith(10, 16, "gleaming");
  expect(insertIntoEditor).not.toHaveBeenCalled();
});
```

- [ ] **Step 6: Run tests — GREEN**

Run: `npx vitest run src/domain/history/historyApply.test.ts src/components/sidebar-right/historyCardWindowReplace.test.tsx`  
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/domain/history/historyApply.ts src/domain/history/historyApply.test.ts \
  src/components/sidebar-right/HistoryCardView.tsx \
  src/components/sidebar-right/historyCardWindowReplace.test.tsx
git commit -m "feat(history): Related Words Insert uses insert-after stored range"
```

---

### Task 5: bibleSync harvest chips (heuristic)

**Files:**
- Create: `src/domain/bibleSync/types.ts`
- Create: `src/domain/bibleSync/harvestProperNames.ts`
- Create: `src/domain/bibleSync/harvestProperNames.test.ts`
- Create: `src/domain/bibleSync/index.ts`
- Modify (optional UI wire in Task 8): selection / History surface for chips

**Interfaces:**
- Consumes: plain text (lookback+selection or chapter body); `StoryBibleData` character/location names + aliases; Series Codex names if already loadable via existing series helpers
- Produces:
  - `HarvestCandidate = { name: string; kind: "character" | "location"; note?: string }`
  - `harvestProperNames(text: string, knownNames: Set<string>, opts?: { max?: number }): HarvestCandidate[]` — cap default 6
  - Prompt line helper: `formatUnlistedNamesLine(candidates: HarvestCandidate[]): string` → `Names seen nearby (not in Bible): …`

- [ ] **Step 1: Failing harvest tests**

```ts
// src/domain/bibleSync/harvestProperNames.test.ts
import { describe, expect, it } from "vitest";
import {
  harvestProperNames,
  formatUnlistedNamesLine,
} from "@/domain/bibleSync/harvestProperNames";

describe("harvestProperNames", () => {
  it("excludes names already in Bible set", () => {
    const text = "Mara and Kael entered Rivermark before dawn.";
    const known = new Set(["mara", "kael"]);
    const found = harvestProperNames(text, known, { max: 8 });
    const names = found.map((c) => c.name.toLowerCase());
    expect(names).not.toContain("mara");
    expect(names).not.toContain("kael");
    expect(names).toContain("rivermark");
  });

  it("caps results", () => {
    const text =
      "Ada Bea Cyd Dee Eve Fay Gus Hal Ian Joy Kim Leo Max Ned Ola Pip";
    const found = harvestProperNames(text, new Set(), { max: 5 });
    expect(found.length).toBeLessThanOrEqual(5);
  });

  it("formatUnlistedNamesLine is unstructured list", () => {
    const line = formatUnlistedNamesLine([
      { name: "Rivermark", kind: "location" },
    ]);
    expect(line).toMatch(/Names seen nearby/);
    expect(line).toContain("Rivermark");
  });
});
```

- [ ] **Step 2: Run — RED**

Run: `npx vitest run src/domain/bibleSync/harvestProperNames.test.ts`  
Expected: FAIL.

- [ ] **Step 3: Minimal heuristic implementation**

```ts
// src/domain/bibleSync/types.ts
export type HarvestCandidate = {
  name: string;
  kind: "character" | "location";
  note?: string;
};

export type BibleSyncReviewItem = {
  id: string;
  kind: "update" | "promote" | "relationship" | "world" | "delete" | "ambiguous";
  title: string;
  detail: string;
  payload: unknown;
  createdAt: number;
};

export type SafeCreateResult = {
  addedCharacters: number;
  addedLocations: number;
  reviewQueued: number;
};
```

```ts
// src/domain/bibleSync/harvestProperNames.ts
import type { HarvestCandidate } from "@/domain/bibleSync/types";

const NAME_RE = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/g;
const LOCATIONISH = /\b(at|in|near|toward|from)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/g;

export function harvestProperNames(
  text: string,
  knownNames: Set<string>,
  opts?: { max?: number },
): HarvestCandidate[] {
  const max = opts?.max ?? 6;
  const known = new Set([...knownNames].map((n) => n.toLowerCase()));
  const out: HarvestCandidate[] = [];
  const seen = new Set<string>();

  const consider = (name: string, kind: HarvestCandidate["kind"]) => {
    const key = name.toLowerCase();
    if (known.has(key) || seen.has(key)) return;
    if (name.length < 3) return;
    seen.add(key);
    out.push({ name, kind });
  };

  for (const m of text.matchAll(LOCATIONISH)) {
    consider(m[2], "location");
    if (out.length >= max) return out;
  }
  for (const m of text.matchAll(NAME_RE)) {
    consider(m[1], "character");
    if (out.length >= max) return out;
  }
  return out.slice(0, max);
}

export function formatUnlistedNamesLine(candidates: HarvestCandidate[]): string {
  if (candidates.length === 0) return "";
  return `Names seen nearby (not in Bible): ${candidates.map((c) => c.name).join(", ")}`;
}

export function knownNamesFromBible(data: {
  characters: { name: string; aliases?: string[] }[];
  world: { locations: { name: string; aliases?: string[] }[] };
}): Set<string> {
  const s = new Set<string>();
  for (const c of data.characters) {
    s.add(c.name.toLowerCase());
    for (const a of c.aliases ?? []) s.add(a.toLowerCase());
  }
  for (const loc of data.world.locations) {
    s.add(loc.name.toLowerCase());
  }
  return s;
}
```

```ts
// src/domain/bibleSync/index.ts
export * from "@/domain/bibleSync/types";
export * from "@/domain/bibleSync/harvestProperNames";
```

- [ ] **Step 4: Optional — inject unlisted line into selection prompts**

In `buildSelectionToolContext` or runners: after bible format, if harvest non-empty, append `formatUnlistedNamesLine(...)` to prompt (not full cast cards). Add chiclet/label “Unlisted names” for Looked-at when harvest used.

- [ ] **Step 5: Run — GREEN**

Run: `npx vitest run src/domain/bibleSync/harvestProperNames.test.ts`  
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/domain/bibleSync/
git commit -m "feat(bibleSync): heuristic proper-name harvest chips"
```

---

### Task 6: Chapter update manual + safe auto-create + review queue

**Files:**
- Create: `src/domain/bibleSync/applyPolicy.ts`
- Create: `src/domain/bibleSync/applyPolicy.test.ts`
- Create: `src/domain/bibleSync/chapterSync.ts`
- Create: `src/domain/bibleSync/chapterSync.test.ts`
- Create: `src/domain/bibleSync/reviewQueue.ts`
- Create: `src/stores/bibleSyncStore.ts`
- Reuse (do not fork Analyze UI): `seedMemoryFromBible`, proposal row shapes where clean; **do not** route through full `runAnalyzeStory` project pass for idle/manual sync.

**Interfaces:**
- Consumes: chapter plain text (cap/tail huge chapters ~3–4k words); existing Bible via `seedMemoryFromBible` / `useBibleStore`; cheap `callAI` extract JSON
- Produces:
  - `classifySyncProposal(row): "auto-create" | "review"`
  - `applySafeCreates(data, creates): { data; addedCharacters; addedLocations }`
  - `runChapterBibleSync(opts: { documentId: string; title: string; bodyPlain: string; manual: boolean }): Promise<SafeCreateResult & { reviewItems: BibleSyncReviewItem[] }>`
  - `useBibleSyncStore`: `{ reviewQueue: BibleSyncReviewItem[]; enqueue; dismiss; clear }`

**Apply policy table (implement exactly):**

| Kind | Behavior |
|------|----------|
| New Supporting character (name ± one-line note) | Auto-apply |
| New location (name ± one-line note) | Auto-apply |
| Update existing card fields | Review |
| Role promotion / relationships / world rules / deletes | Review |
| Ambiguous merge | Review |

- [ ] **Step 1: Failing applyPolicy tests**

```ts
// src/domain/bibleSync/applyPolicy.test.ts
import { describe, expect, it } from "vitest";
import {
  classifySyncAction,
  applySafeCreates,
} from "@/domain/bibleSync/applyPolicy";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";

describe("applyPolicy", () => {
  it("auto-creates only supporting character and location", () => {
    expect(
      classifySyncAction({ type: "create", entity: "character", role: "Supporting" }),
    ).toBe("auto-create");
    expect(
      classifySyncAction({ type: "create", entity: "location" }),
    ).toBe("auto-create");
    expect(
      classifySyncAction({ type: "update", entity: "character", id: "c1" }),
    ).toBe("review");
    expect(
      classifySyncAction({ type: "create", entity: "character", role: "Protagonist" }),
    ).toBe("review");
  });

  it("applySafeCreates adds supporting names without touching existing notes", () => {
    const base = emptyStoryBibleData();
    base.characters = [
      newEmptyCharacter({ id: "c1", name: "Mara", role: "Protagonist", personality: "keep me" }),
    ];
    const { data, addedCharacters, addedLocations } = applySafeCreates(base, [
      { type: "create", entity: "character", role: "Supporting", name: "Pip", note: "scout" },
      { type: "create", entity: "location", name: "Rivermark", note: "river town" },
      { type: "update", entity: "character", id: "c1", patch: { personality: "overwrite" } },
    ]);
    expect(addedCharacters).toBe(1);
    expect(addedLocations).toBe(1);
    expect(data.characters.find((c) => c.name === "Mara")?.personality).toBe("keep me");
    expect(data.characters.some((c) => c.name === "Pip")).toBe(true);
    expect(data.world.locations.some((l) => l.name === "Rivermark")).toBe(true);
  });
});
```

Import `emptyStoryBibleData` and `newEmptyCharacter` from `@/domain/bible/types`.

- [ ] **Step 2: Run — RED**

Run: `npx vitest run src/domain/bibleSync/applyPolicy.test.ts`  
Expected: FAIL.

- [ ] **Step 3: Implement applyPolicy + reviewQueue + store**

```ts
// src/domain/bibleSync/applyPolicy.ts
import {
  newEmptyCharacter,
  newId,
  type StoryBibleData,
} from "@/domain/bible/types";

export type SyncAction =
  | {
      type: "create";
      entity: "character";
      role: string;
      name: string;
      note?: string;
    }
  | {
      type: "create";
      entity: "location";
      name: string;
      note?: string;
    }
  | {
      type: "update";
      entity: "character" | "location";
      id: string;
      patch: Record<string, unknown>;
    }
  | { type: "other"; reason: string };

export function classifySyncAction(action: SyncAction): "auto-create" | "review" {
  if (action.type === "create" && action.entity === "location") return "auto-create";
  if (
    action.type === "create" &&
    action.entity === "character" &&
    action.role === "Supporting"
  ) {
    return "auto-create";
  }
  return "review";
}

export function applySafeCreates(
  data: StoryBibleData,
  actions: SyncAction[],
): {
  data: StoryBibleData;
  addedCharacters: number;
  addedLocations: number;
  reviewActions: SyncAction[];
} {
  let addedCharacters = 0;
  let addedLocations = 0;
  const reviewActions: SyncAction[] = [];
  const next: StoryBibleData = {
    ...data,
    characters: [...data.characters],
    world: { ...data.world, locations: [...data.world.locations] },
  };

  for (const action of actions) {
    if (classifySyncAction(action) !== "auto-create") {
      reviewActions.push(action);
      continue;
    }
    if (action.type === "create" && action.entity === "character") {
      next.characters.push(
        newEmptyCharacter({
          name: action.name,
          role: "Supporting",
          personality: action.note ?? "",
        }),
      );
      addedCharacters += 1;
    } else if (action.type === "create" && action.entity === "location") {
      next.world.locations.push({
        id: newId("loc"),
        name: action.name,
        notes: action.note ?? "",
      });
      addedLocations += 1;
    }
  }
  return { data: next, addedCharacters, addedLocations, reviewActions };
}
```

Import `newEmptyCharacter`, `newId`, and `StoryBibleData` from `@/domain/bible/types`. Remove unused `defaultAlwaysIncludeForRole` import (handled inside `newEmptyCharacter`).

```ts
// src/stores/bibleSyncStore.ts
import { create } from "zustand";
import type { BibleSyncReviewItem } from "@/domain/bibleSync/types";

type State = {
  reviewQueue: BibleSyncReviewItem[];
  enqueue: (items: BibleSyncReviewItem[]) => void;
  dismiss: (id: string) => void;
  clear: () => void;
};

export const useBibleSyncStore = create<State>((set) => ({
  reviewQueue: [],
  enqueue: (items) =>
    set((s) => ({ reviewQueue: [...s.reviewQueue, ...items] })),
  dismiss: (id) =>
    set((s) => ({ reviewQueue: s.reviewQueue.filter((i) => i.id !== id) })),
  clear: () => set({ reviewQueue: [] }),
}));
```

- [ ] **Step 4: chapterSync orchestration (manual path)**

```ts
// src/domain/bibleSync/chapterSync.ts
import { htmlToPlain } from "@/domain/analyze/htmlToPlain";
import { applySafeCreates, type SyncAction } from "@/domain/bibleSync/applyPolicy";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { toast } from "@/stores/toastStore";
// callAI + JSON parse — follow runAnalyzeStory cheap-extract style; prompt must say:
// extract over invent; stay inside Genre; no new factions/tech; chapter-only; never full book.

const CHAPTER_SYNC_MAX_WORDS = 3500;

export function capChapterPlain(plain: string, maxWords = CHAPTER_SYNC_MAX_WORDS): string {
  const words = plain.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return plain.trim();
  return words.slice(-maxWords).join(" "); // prefer tail/window of active chapter
}

export async function runChapterBibleSync(opts: {
  documentId: string;
  title: string;
  bodyHtmlOrPlain: string;
  excludeFromAi?: boolean;
  manual: boolean;
}): Promise<{
  addedCharacters: number;
  addedLocations: number;
  reviewQueued: number;
}> {
  if (opts.excludeFromAi) {
    if (opts.manual) toast("This chapter is hidden from AI");
    return { addedCharacters: 0, addedLocations: 0, reviewQueued: 0 };
  }
  const plain = capChapterPlain(htmlToPlain(opts.bodyHtmlOrPlain));
  if (!plain.trim()) {
    return { addedCharacters: 0, addedLocations: 0, reviewQueued: 0 };
  }

  const bible = useBibleStore.getState();
  // 1) heuristic creates from harvestProperNames as baseline actions
  // 2) optional cheap AI extract → SyncAction[] (parse defensively)
  // 3) applySafeCreates; enqueue reviewActions into bibleSyncStore
  const known = knownNamesFromBible(bible.data);
  const harvested = harvestProperNames(plain, known, { max: 6 });
  const heuristicActions: SyncAction[] = harvested.map((c) =>
    c.kind === "location"
      ? { type: "create" as const, entity: "location" as const, name: c.name, note: c.note }
      : {
          type: "create" as const,
          entity: "character" as const,
          role: "Supporting",
          name: c.name,
          note: c.note,
        },
  );
  // Optional cheap AI extract → additional SyncAction[]; concat after heuristicActions.
  // Skip AI when !canUseAi(); heuristic-only still runs for manual.
  const actions: SyncAction[] = heuristicActions;
  const result = applySafeCreates(bible.data, actions);
  bible.setData(result.data);
  const reviewItems = result.reviewActions.map((a, i) => ({
    id: `${opts.documentId}-${Date.now()}-${i}`,
    kind: "update" as const,
    title: a.type === "update" ? `Update ${a.entity}` : a.type,
    detail: JSON.stringify(a),
    payload: a,
    createdAt: Date.now(),
  }));
  useBibleSyncStore.getState().enqueue(reviewItems);
  const reviewQueued = reviewItems.length;
  toast(
    `Added ${result.addedCharacters + result.addedLocations} · ${reviewQueued} need review.`,
  );
  return {
    addedCharacters: result.addedCharacters,
    addedLocations: result.addedLocations,
    reviewQueued,
  };
}
```

Wire AI extract in the same file with a **small** prompt (chapter text only + bible name list seed). Skip AI when offline / no key (still allow heuristic-only creates).

- [ ] **Step 5: Tests for chapterSync cap + policy integration**

```ts
// src/domain/bibleSync/chapterSync.test.ts
import { describe, expect, it } from "vitest";
import { capChapterPlain } from "@/domain/bibleSync/chapterSync";

describe("capChapterPlain", () => {
  it("tails long chapters instead of sending full text", () => {
    const words = Array.from({ length: 5000 }, (_, i) => `w${i}`).join(" ");
    const capped = capChapterPlain(words, 100);
    expect(capped.split(/\s+/).length).toBeLessThanOrEqual(100);
    expect(capped).toContain("w4999");
    expect(capped).not.toContain("w0");
  });
});
```

- [ ] **Step 6: Run — GREEN**

Run: `npx vitest run src/domain/bibleSync/applyPolicy.test.ts src/domain/bibleSync/chapterSync.test.ts`  
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/domain/bibleSync/applyPolicy.ts src/domain/bibleSync/applyPolicy.test.ts \
  src/domain/bibleSync/chapterSync.ts src/domain/bibleSync/chapterSync.test.ts \
  src/domain/bibleSync/reviewQueue.ts src/stores/bibleSyncStore.ts \
  src/domain/bibleSync/index.ts src/domain/bibleSync/types.ts
git commit -m "feat(bibleSync): chapter sync with safe auto-create and review queue"
```

---

### Task 7: Idle debounce + hash skip + settings toggle

**Files:**
- Create: `src/domain/bibleSync/contentHash.ts`
- Create: `src/domain/bibleSync/contentHash.test.ts`
- Create: `src/domain/bibleSync/idleChapterSync.ts`
- Create: `src/domain/bibleSync/idleChapterSync.test.ts`
- Modify: `src/stores/settingsStore.ts` — `quietBibleUpdates: boolean` default `true`; `setQuietBibleUpdates: (v: boolean) => void`
- Modify: `src/components/settings/SettingsModal.tsx` — AI or Writing section checkbox label exactly: `Quiet bible updates while writing`
- Modify: `src/components/editor/DocumentEditor.tsx` (or small hook `useIdleBibleSync`) — schedule idle after edits

**Interfaces:**
- Consumes: Task 6 `runChapterBibleSync`; `quietBibleUpdates`; AI availability (`useCanUseAi` / cloud key / ollama)
- Produces:
  - `hashChapterContent(plain: string): string` (stable short hash; Web Crypto or simple djb2 — pick one, test stability)
  - `shouldSkipIdleSync(opts: { hash: string; lastHash?: string | null; quietEnabled: boolean; projectOpen: boolean; canAi: boolean }): boolean`
  - `IDLE_BIBLE_SYNC_MS = 45_000`
  - Module map `lastSyncHashByDocId: Map<string, string>`

- [ ] **Step 1: Failing hash + skip tests**

```ts
// src/domain/bibleSync/contentHash.test.ts
import { describe, expect, it } from "vitest";
import { hashChapterContent } from "@/domain/bibleSync/contentHash";

describe("hashChapterContent", () => {
  it("is stable for same input and changes when text changes", () => {
    expect(hashChapterContent("abc")).toBe(hashChapterContent("abc"));
    expect(hashChapterContent("abc")).not.toBe(hashChapterContent("abd"));
  });
});
```

```ts
// src/domain/bibleSync/idleChapterSync.test.ts
import { describe, expect, it } from "vitest";
import { shouldSkipIdleSync } from "@/domain/bibleSync/idleChapterSync";

describe("shouldSkipIdleSync", () => {
  it("skips when quiet disabled, project closed, cannot AI, or hash unchanged", () => {
    expect(
      shouldSkipIdleSync({
        hash: "h1",
        lastHash: "h1",
        quietEnabled: true,
        projectOpen: true,
        canAi: true,
      }),
    ).toBe(true);
    expect(
      shouldSkipIdleSync({
        hash: "h2",
        lastHash: "h1",
        quietEnabled: false,
        projectOpen: true,
        canAi: true,
      }),
    ).toBe(true);
    expect(
      shouldSkipIdleSync({
        hash: "h2",
        lastHash: "h1",
        quietEnabled: true,
        projectOpen: true,
        canAi: true,
      }),
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Run — RED**

Run: `npx vitest run src/domain/bibleSync/contentHash.test.ts src/domain/bibleSync/idleChapterSync.test.ts`  
Expected: FAIL.

- [ ] **Step 3: Implement hash + idle helpers**

```ts
// src/domain/bibleSync/contentHash.ts
export function hashChapterContent(plain: string): string {
  let h = 5381;
  const s = plain.trim();
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(16);
}
```

```ts
// src/domain/bibleSync/idleChapterSync.ts
export const IDLE_BIBLE_SYNC_MS = 45_000;

const lastSyncHashByDocId = new Map<string, string>();

export function getLastSyncHash(docId: string): string | null {
  return lastSyncHashByDocId.get(docId) ?? null;
}

export function rememberSyncHash(docId: string, hash: string): void {
  lastSyncHashByDocId.set(docId, hash);
}

export function shouldSkipIdleSync(opts: {
  hash: string;
  lastHash?: string | null;
  quietEnabled: boolean;
  projectOpen: boolean;
  canAi: boolean;
}): boolean {
  if (!opts.quietEnabled) return true;
  if (!opts.projectOpen) return true;
  if (!opts.canAi) return true;
  if (opts.lastHash && opts.lastHash === opts.hash) return true;
  return false;
}
```

- [ ] **Step 4: settingsStore + SettingsModal**

In `settingsStore` state defaults:

```ts
quietBibleUpdates: true,
setQuietBibleUpdates: (v: boolean) => set({ quietBibleUpdates: v }),
```

Persist with other booleans in the `persist` partializer. SettingsModal AI tab (near Analyze chunk controls):

```tsx
<label className="flex items-center gap-2 text-sm">
  <input
    type="checkbox"
    checked={quietBibleUpdates}
    onChange={(e) => setQuietBibleUpdates(e.target.checked)}
  />
  Quiet bible updates while writing
</label>
```

- [ ] **Step 5: Hook idle from DocumentEditor onUpdate path**

After `scheduleSave`, also `scheduleIdleBibleSync(documentId)`:

```ts
// inside idleChapterSync.ts
let idleTimer: number | null = null;

export function scheduleIdleBibleSync(docId: string, getBodyPlain: () => string): void {
  if (idleTimer) window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    void (async () => {
      const { useSettingsStore } = await import("@/stores/settingsStore");
      const { useProjectStore } = await import("@/stores/projectStore");
      const quietEnabled = useSettingsStore.getState().quietBibleUpdates;
      const projectOpen = Boolean(useProjectStore.getState().activeProjectId);
      const { canUseAi } = await import("@/ai/canUseAi");
      const plain = getBodyPlain();
      const hash = hashChapterContent(plain);
      if (
        shouldSkipIdleSync({
          hash,
          lastHash: getLastSyncHash(docId),
          quietEnabled,
          projectOpen,
          canAi: canUseAi(),
        })
      ) {
        return;
      }
      const doc = useProjectStore.getState().documents.find((d) => d.id === docId);
      if (!doc || doc.excludeFromAi) return;
      const result = await runChapterBibleSync({
        documentId: docId,
        title: doc.title,
        bodyHtmlOrPlain: plain,
        excludeFromAi: doc.excludeFromAi,
        manual: false,
      });
      if (result.addedCharacters + result.addedLocations + result.reviewQueued > 0) {
        rememberSyncHash(docId, hash);
      } else {
        rememberSyncHash(docId, hash); // still skip unchanged until edit
      }
    })();
  }, IDLE_BIBLE_SYNC_MS);
}
```

Clear idle timer on unmount alongside autosave flush.

- [ ] **Step 6: Run — GREEN**

Run: `npx vitest run src/domain/bibleSync/contentHash.test.ts src/domain/bibleSync/idleChapterSync.test.ts src/stores/settingsStore.lineHeight.test.ts`  
Expected: PASS (extend settings test if needed for default `quietBibleUpdates === true`).

- [ ] **Step 7: Commit**

```bash
git add src/domain/bibleSync/contentHash.ts src/domain/bibleSync/contentHash.test.ts \
  src/domain/bibleSync/idleChapterSync.ts src/domain/bibleSync/idleChapterSync.test.ts \
  src/stores/settingsStore.ts src/components/settings/SettingsModal.tsx \
  src/components/editor/DocumentEditor.tsx
git commit -m "feat(bibleSync): idle chapter sync with hash skip and quiet settings toggle"
```

---

### Task 8: UI entry + integration smoke notes

**Files:**
- Modify: `src/components/bible/BibleModal.tsx` (overview or Characters header) **and/or** `src/components/analyze/AnalyzePanel.tsx` — add button **“Update bible from this chapter”** that calls `runChapterBibleSync({ manual: true, … })` for `activeDocument`
- Modify: harvest chip UI — small strip under selection menu **or** History Looked-at area: button per candidate “Add to Bible as Supporting” → `applySafeCreates` single create + `bible.setData` + toast
- Modify: lightweight review queue list (Bible modal footer or Analyze adjacent) reading `useBibleSyncStore.reviewQueue`
- Create: `docs/superpowers/plans/2026-09-24-alive-bible-sync-pack-smoke.md` **only if** parent asks — otherwise put smoke checklist in this task’s final commit message / PR body (no extra doc required)

**Interfaces:**
- Consumes: Tasks 5–7 exports; `useProjectStore.activeDocument`; `useCanUseAi`
- Produces: clickable manual sync; chip actions; review dismiss

- [ ] **Step 1: Manual sync button (BibleModal sketch)**

```tsx
// near Story Bible header actions
<button
  type="button"
  className="dc-btn text-sm"
  disabled={!canAi || !activeDoc || activeDoc.excludeFromAi}
  onClick={() => {
    const doc = useProjectStore.getState().activeDocument();
    if (!doc) return;
    void runChapterBibleSync({
      documentId: doc.id,
      title: doc.title,
      bodyHtmlOrPlain: doc.body,
      excludeFromAi: doc.excludeFromAi,
      manual: true,
    });
  }}
>
  Update bible from this chapter
</button>
```

Keep Analyze panel as full-pass Start → review → Apply; do not replace it.

- [ ] **Step 2: Harvest chip action**

```ts
function addHarvestAsSupporting(candidate: HarvestCandidate) {
  const bible = useBibleStore.getState();
  const action =
    candidate.kind === "location"
      ? ({ type: "create", entity: "location", name: candidate.name, note: candidate.note } as const)
      : ({
          type: "create",
          entity: "character",
          role: "Supporting",
          name: candidate.name,
          note: candidate.note,
        } as const);
  const { data, addedCharacters, addedLocations } = applySafeCreates(bible.data, [action]);
  bible.setData(data);
  toast(`Added ${addedCharacters + addedLocations} to Story Bible`);
}
```

- [ ] **Step 3: Review queue minimal UI**

Map `reviewQueue` to a short list with Dismiss; optional “Open Analyze” link for heavy merges — no silent apply.

- [ ] **Step 4: Integration vitest / typecheck**

Run:

```bash
cd /workspace/DreamCatcher-main-retest
npx vitest run src/lib/flushPendingSaves.test.ts \
  src/domain/tools/selectionLookback.test.ts \
  src/domain/tools/genreWorldGuard.test.ts \
  src/domain/tools/buildSelectionToolContext.test.ts \
  src/domain/history/historyApply.test.ts \
  src/domain/bibleSync/ \
  src/domain/prompt/formatBibleForPrompt.test.ts
npx tsc --noEmit
```

Expected: all PASS / clean.

- [ ] **Step 5: Manual smoke checklist (execute before PR)**

1. Edit chapter → switch to another chapter within 600ms → reopen first → body persisted.  
2. Select prose with named cast two paragraphs above → Rewrite → prompt/Looked-at shows lookback / nearby names without full manuscript.  
3. Related Words → dismiss menu → History Insert → synonym lands **after** stored range.  
4. Manual “Update bible from this chapter” → new Supporting auto-added; forced update proposal appears in review (not silent overwrite).  
5. Quiet toggle ON → edit → wait ~45s → hash-unchanged second idle skips; toggle OFF → idle does not run.  
6. Cmd/Ctrl+S flushes; Settings shortcut claim remains accurate.

- [ ] **Step 6: Commit**

```bash
git add src/components/bible/BibleModal.tsx src/components/analyze/AnalyzePanel.tsx \
  src/components/selection/ src/components/sidebar-right/ \
  src/domain/bibleSync/ src/stores/bibleSyncStore.ts
git commit -m "feat(bibleSync): UI entry for chapter sync, harvest chips, and review queue"
```

- [ ] **Step 7: Open PR (parent may own this)**

Push `feat/alive-bible-sync-pack`, open PR to `main` with smoke checklist in body. Do not squash-merge until CI green.

---

## Spec coverage self-check

| Spec requirement | Task |
|------------------|------|
| Flush on unmount / doc switch / Home / close / blur / Cmd+S | 1 |
| UI honesty: no premature `saveStatus: saved` on select | 1 |
| Lookback ~250 words + chapter chip + genre guard | 2–3 |
| Wire rewrite / expand / describe / quickEdit / sensory | 3 |
| Brainstorm unchanged | 3 (explicit non-touch) |
| Related Words Insert-after | 4 |
| Heuristic harvest chips + prompt line | 5 |
| Manual + idle chapter sync; safe creates; review updates | 6–7 |
| Quiet toggle default ON | 7 |
| Never full manuscript; excludeFromAi / aiHiddenFields | 6–7 Global Constraints |
| Analyze remains full-pass UI | 6, 8 |
| Deferred OOS not implemented here | Footer |

## Placeholder scan

Self-check complete: no deferred stubs; Task 3 uses `overview.genre` + `world.magicRules`; Task 6 uses `newEmptyCharacter` / `newId("loc")` / `world.locations`.

---

## Follow-up pack (OOS — not tasks)

Parked for the **immediate next pack after this ships** (do not implement in this branch):

1. Background whole-project Analyze / hash-skip engine  
2. Insert **before** selection  
3. Auto-overwrite Style / Match My Style refresh  
4. Full-manuscript RAG for every selection tool

