# Progressive Disclosure UI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make DreamCatcher’s writing chrome feel calm for new users by showing only primary drafting tools by default, while keeping every tool available via More Tools, pin customization, and a shorter Selection Menu with overflow.

**Architecture:** Introduce a small persisted `toolbarLayoutStore` that owns which tools are pinned to the top bar (defaults: Write, Rewrite, Describe, Brainstorm). `ToolBar` renders only pinned tools + More Tools + AI badge. Demoted tools remain fully functional from More Tools (and still openable via Command Palette / existing entry points). `SelectionMenu` shows a short primary action list plus a “More” flyout for secondary actions. No tools are deleted.

**Tech Stack:** React 18, Zustand + persist middleware, Vitest, existing `ToolBar.tsx` / `SelectionMenu.tsx` / `ExtraTools.tsx` / `shellStore`.

**Research source:** Deep-research workflow on progressive disclosure (common writing tools, Office QAT, Apple HIG, Windows 11 context menus). Full report: session workflow `wf_019f9f8cc7387f7297269943f0b789db`.

**Workspace note:** Prefer an isolated git worktree (e.g. `.worktrees/progressive-disclosure-ui`) on a branch such as `feature/progressive-disclosure-ui`. Do not commit unless the user asks.

---

## Product rules (do not violate)

| Rule | Detail |
|------|--------|
| Keep all tools | Never remove Analyze, Feedback, Visualize, First Draft, Canvas, World Map, Continuity, etc. — only relocate |
| Default calm | Fresh install / reset → only Write, Rewrite, Describe, Brainstorm always visible (+ More Tools + AI badge) |
| Power users | Pin any tool back to the toolbar; Reset to defaults recovers the calm strip |
| Selection | Sentence menu defaults short; secondary tools under “More” |
| Manuscript sacred | No changes to editor apply/History trust model |
| Plugins | Keep existing `pluginStore.pinnedIds` behavior (plugins stay pin-based) |

---

## File map

| File | Responsibility |
|------|----------------|
| **Create** `src/domain/shell/toolbarLayout.ts` | Tool ids, defaults, pin helpers, selection primary/secondary lists (pure) |
| **Create** `src/domain/shell/toolbarLayout.test.ts` | Unit tests for defaults, pin/unpin/reorder/reset, selection lists |
| **Create** `src/stores/toolbarLayoutStore.ts` | Zustand persist for toolbar pin order |
| **Modify** `src/components/shell/ToolBar.tsx` | Render from pins; Customize / pin affordances |
| **Modify** `src/components/tools/extra/ExtraTools.tsx` | More menu: demoted tools, World Map, grouped sections, pin/unpin |
| **Modify** `src/components/selection/SelectionMenu.tsx` | Primary actions + More overflow |
| **Create** `src/components/selection/SelectionMenu.test.tsx` | Word/sentence primary counts + More expands secondaries |
| **Modify** `docs/TRACKER.md` | Checkbox for progressive disclosure UI |
| **Optional** `docs/plans/HOW-IT-SHOULD-WORK.md` | One short note under chrome / progressive disclosure |

---

## Default taxonomy

### Toolbar tool ids (non-plugin)

```ts
export type ToolbarToolId =
  | "write"
  | "rewrite"
  | "describe"
  | "brainstorm"
  | "analyze"
  | "feedback"
  | "visualize"
  | "firstDraft"
  | "canvas"
  | "worldMap";
```

**Default pinned (order):** `write`, `rewrite`, `describe`, `brainstorm`

**Default in More only:** `analyze`, `feedback`, `visualize`, `firstDraft`, `canvas`, `worldMap`

**Always visible (not pin-toggleable):** More Tools button, AI mode badge.

### Selection menu

**Word mode primary (unchanged density):** Comment, Describe, Quick Edit, Related Words, Brainstorm  
**Word mode secondary (under More):** none required for v1 (optional later)

**Sentence mode primary:** Comment, Rewrite, Expand, Describe, Quick Edit, Brainstorm  
**Sentence mode secondary (under More):** Visualize, Feedback, Analyze, Continuity

---

## Task 1: Pure toolbar layout domain + tests

**Files:**
- Create: `src/domain/shell/toolbarLayout.ts`
- Create: `src/domain/shell/toolbarLayout.test.ts`

- [ ] **Step 1: Write failing tests**

```ts
// src/domain/shell/toolbarLayout.test.ts
import { describe, expect, it } from "vitest";
import {
  DEFAULT_TOOLBAR_PINS,
  ALL_TOOLBAR_TOOL_IDS,
  normalizeToolbarPins,
  pinTool,
  unpinTool,
  movePin,
  isDefaultToolbarPins,
  SENTENCE_PRIMARY_ACTIONS,
  SENTENCE_SECONDARY_ACTIONS,
  WORD_PRIMARY_ACTIONS,
} from "@/domain/shell/toolbarLayout";

describe("toolbarLayout", () => {
  it("defaults to the four primary drafting tools in order", () => {
    expect(DEFAULT_TOOLBAR_PINS).toEqual([
      "write",
      "rewrite",
      "describe",
      "brainstorm",
    ]);
  });

  it("normalizes pins: unique, known ids only, preserves order", () => {
    expect(
      normalizeToolbarPins([
        "write",
        "bogus" as never,
        "write",
        "worldMap",
        "analyze",
      ]),
    ).toEqual(["write", "worldMap", "analyze"]);
  });

  it("pinTool appends if missing; unpinTool removes; cannot empty below zero is ok", () => {
    expect(pinTool(["write"], "canvas")).toEqual(["write", "canvas"]);
    expect(pinTool(["write", "canvas"], "write")).toEqual(["write", "canvas"]);
    expect(unpinTool(["write", "canvas"], "canvas")).toEqual(["write"]);
    expect(unpinTool(["write"], "write")).toEqual([]); // allowed; UI still shows More
  });

  it("movePin reorders within list", () => {
    expect(movePin(["write", "rewrite", "describe"], 2, 0)).toEqual([
      "describe",
      "write",
      "rewrite",
    ]);
  });

  it("isDefaultToolbarPins true only for default set/order", () => {
    expect(isDefaultToolbarPins(DEFAULT_TOOLBAR_PINS)).toBe(true);
    expect(isDefaultToolbarPins(["write", "brainstorm", "rewrite", "describe"])).toBe(
      false,
    );
  });

  it("exposes all tool ids and selection splits", () => {
    expect(ALL_TOOLBAR_TOOL_IDS).toContain("worldMap");
    expect(SENTENCE_PRIMARY_ACTIONS).toContain("rewrite");
    expect(SENTENCE_SECONDARY_ACTIONS).toEqual(
      expect.arrayContaining(["visualize", "feedback", "analyze", "continuity"]),
    );
    expect(WORD_PRIMARY_ACTIONS.length).toBeGreaterThanOrEqual(4);
  });
});
```

- [ ] **Step 2: Run tests — expect FAIL** (module missing)

```bash
npx vitest run src/domain/shell/toolbarLayout.test.ts
```

- [ ] **Step 3: Implement pure module**

```ts
// src/domain/shell/toolbarLayout.ts
import type { SelectionActionId } from "@/components/selection/SelectionMenu";

export type ToolbarToolId =
  | "write"
  | "rewrite"
  | "describe"
  | "brainstorm"
  | "analyze"
  | "feedback"
  | "visualize"
  | "firstDraft"
  | "canvas"
  | "worldMap";

export const ALL_TOOLBAR_TOOL_IDS: ToolbarToolId[] = [
  "write",
  "rewrite",
  "describe",
  "brainstorm",
  "analyze",
  "feedback",
  "visualize",
  "firstDraft",
  "canvas",
  "worldMap",
];

export const DEFAULT_TOOLBAR_PINS: ToolbarToolId[] = [
  "write",
  "rewrite",
  "describe",
  "brainstorm",
];

const KNOWN = new Set<string>(ALL_TOOLBAR_TOOL_IDS);

export function normalizeToolbarPins(pins: string[]): ToolbarToolId[] {
  const out: ToolbarToolId[] = [];
  for (const id of pins) {
    if (!KNOWN.has(id)) continue;
    if (out.includes(id as ToolbarToolId)) continue;
    out.push(id as ToolbarToolId);
  }
  return out;
}

export function pinTool(
  pins: ToolbarToolId[],
  id: ToolbarToolId,
): ToolbarToolId[] {
  if (pins.includes(id)) return pins;
  return [...pins, id];
}

export function unpinTool(
  pins: ToolbarToolId[],
  id: ToolbarToolId,
): ToolbarToolId[] {
  return pins.filter((p) => p !== id);
}

export function movePin(
  pins: ToolbarToolId[],
  fromIndex: number,
  toIndex: number,
): ToolbarToolId[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= pins.length ||
    toIndex >= pins.length
  ) {
    return pins;
  }
  const next = [...pins];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export function isDefaultToolbarPins(pins: ToolbarToolId[]): boolean {
  if (pins.length !== DEFAULT_TOOLBAR_PINS.length) return false;
  return pins.every((p, i) => p === DEFAULT_TOOLBAR_PINS[i]);
}

export const TOOLBAR_TOOL_LABELS: Record<ToolbarToolId, string> = {
  write: "Write",
  rewrite: "Rewrite",
  describe: "Describe",
  brainstorm: "Brainstorm",
  analyze: "Analyze",
  feedback: "Feedback",
  visualize: "Visualize",
  firstDraft: "First Draft",
  canvas: "Canvas",
  worldMap: "World Map",
};

/** Sentence selection: short default row */
export const SENTENCE_PRIMARY_ACTIONS: SelectionActionId[] = [
  "comment",
  "rewrite",
  "expand",
  "describe",
  "quickEdit",
  "brainstorm",
];

export const SENTENCE_SECONDARY_ACTIONS: SelectionActionId[] = [
  "visualize",
  "feedback",
  "analyze",
  "continuity",
];

export const WORD_PRIMARY_ACTIONS: SelectionActionId[] = [
  "comment",
  "describe",
  "quickEdit",
  "relatedWords",
  "brainstorm",
];

export const WORD_SECONDARY_ACTIONS: SelectionActionId[] = [];
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
npx vitest run src/domain/shell/toolbarLayout.test.ts
```

- [ ] **Step 5: Commit** (only if user asked for commits)

```bash
git add src/domain/shell/toolbarLayout.ts src/domain/shell/toolbarLayout.test.ts
git commit -m "feat(ui): pure toolbar layout defaults and pin helpers"
```

---

## Task 2: Persist toolbar pins in Zustand

**Files:**
- Create: `src/stores/toolbarLayoutStore.ts`
- Create: `src/stores/toolbarLayoutStore.test.ts` (optional light test with persist mock)

- [ ] **Step 1: Implement store**

```ts
// src/stores/toolbarLayoutStore.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  DEFAULT_TOOLBAR_PINS,
  normalizeToolbarPins,
  pinTool,
  unpinTool,
  movePin,
  type ToolbarToolId,
} from "@/domain/shell/toolbarLayout";

type ToolbarLayoutState = {
  pinnedToolIds: ToolbarToolId[];
  setPinnedToolIds: (ids: ToolbarToolId[]) => void;
  pin: (id: ToolbarToolId) => void;
  unpin: (id: ToolbarToolId) => void;
  move: (fromIndex: number, toIndex: number) => void;
  resetToDefaults: () => void;
  isPinned: (id: ToolbarToolId) => boolean;
};

export const useToolbarLayoutStore = create<ToolbarLayoutState>()(
  persist(
    (set, get) => ({
      pinnedToolIds: [...DEFAULT_TOOLBAR_PINS],
      setPinnedToolIds: (ids) =>
        set({ pinnedToolIds: normalizeToolbarPins(ids) }),
      pin: (id) =>
        set({ pinnedToolIds: pinTool(get().pinnedToolIds, id) }),
      unpin: (id) =>
        set({ pinnedToolIds: unpinTool(get().pinnedToolIds, id) }),
      move: (from, to) =>
        set({ pinnedToolIds: movePin(get().pinnedToolIds, from, to) }),
      resetToDefaults: () =>
        set({ pinnedToolIds: [...DEFAULT_TOOLBAR_PINS] }),
      isPinned: (id) => get().pinnedToolIds.includes(id),
    }),
    {
      name: "dreamcatcher.toolbarLayout",
      partialize: (s) => ({ pinnedToolIds: s.pinnedToolIds }),
      merge: (persisted, current) => {
        const p = persisted as { pinnedToolIds?: string[] } | undefined;
        return {
          ...current,
          pinnedToolIds: normalizeToolbarPins(
            p?.pinnedToolIds ?? current.pinnedToolIds,
          ),
        };
      },
    },
  ),
);
```

- [ ] **Step 2: Smoke import / typecheck**

```bash
npx tsc --noEmit
```

Expected: no errors related to toolbarLayoutStore.

---

## Task 3: ToolBar renders from pins only

**Files:**
- Modify: `src/components/shell/ToolBar.tsx`

- [ ] **Step 1: Refactor ToolBar to map pinned ids to controls**

Implementation guidance:

1. Import `useToolbarLayoutStore` and `ToolbarToolId` / labels helpers.
2. Keep existing button/panel implementations, but wrap each non-core tool behind a switch on `pinnedToolIds`.
3. Always render: pinned tools (in pin order) → pinned plugins (unchanged) → More Tools → AI badge (`ml-auto`).
4. Extract a function `renderTool(id: ToolbarToolId): ReactNode` that returns the current Write/Rewrite/… control for that id (reuse existing `WriteButton`, `ToolPill` for Analyze/Feedback/Visualize, plain buttons for First Draft / Canvas / World Map).

Sketch:

```tsx
const pinnedToolIds = useToolbarLayoutStore((s) => s.pinnedToolIds);

// inside flex row:
{pinnedToolIds.map((id) => (
  <Fragment key={id}>{renderToolbarTool(id)}</Fragment>
))}
{/* plugins unchanged */}
{/* More Tools unchanged position after pins */}
{/* AI badge ml-auto */}
```

5. **Remove** always-on Analyze / Feedback / Visualize / First Draft / Canvas / World Map from the unconditional list — they only appear when pinned.

6. Ensure `renderToolbarTool` for unpinned tools is never called from the bar (only from pins).

- [ ] **Step 2: Manual smoke (or Playwright if present)**

- Fresh localStorage (or `resetToDefaults`): bar shows Write, Rewrite, Describe, Brainstorm, More Tools, AI badge only.
- Open Analyze via More (Task 4) still works once wired.

- [ ] **Step 3: `npx tsc --noEmit` + `npm test`** — no regressions.

---

## Task 4: More Tools menu — full catalog + pin controls

**Files:**
- Modify: `src/components/tools/extra/ExtraTools.tsx`
- Possibly modify: `src/stores/shellStore.ts` if new sections needed (`visualize`, `analyze` already open via tools)

- [ ] **Step 1: Expand MoreToolsMenu structure**

Group the menu:

**Story & map**
- First Draft / Draft (open draft panel)
- Canvas
- World Map (new: `useWorldMapStore.getState().setPanelOpen(true)`)

**AI review**
- Analyze this chapter (existing)
- Feedback (existing section)
- Continuity Coach, Promise tracker (existing)

**Selection helpers**
- Expand, Quick Edit, Shrink Ray, Sensory Rewrite (existing)

**Surfaces**
- Visualize — if not pinned, open visualize tool: `setOpenTool("visualize")` **or** add a More section; prefer opening the same VisualizePanel path as ToolBar (may need `setOpenTool("visualize")` from shell while More closes).
- Plugins (existing)

**Customize toolbar** (bottom of menu)
- For each `ALL_TOOLBAR_TOOL_IDS`: row with label + “Pin” / “Unpin”
- Button “Reset toolbar to defaults” → `useToolbarLayoutStore.getState().resetToDefaults()`

Example pin row:

```tsx
const pinned = useToolbarLayoutStore((s) => s.pinnedToolIds);
const pin = useToolbarLayoutStore((s) => s.pin);
const unpin = useToolbarLayoutStore((s) => s.unpin);
const reset = useToolbarLayoutStore((s) => s.resetToDefaults);

// for each tool id:
<button
  type="button"
  className="..."
  onClick={() => (pinned.includes(id) ? unpin(id) : pin(id))}
>
  {pinned.includes(id) ? "Unpin" : "Pin"} {TOOLBAR_TOOL_LABELS[id]}
</button>
```

- [ ] **Step 2: Avoid duplicates**

If Analyze is pinned, still OK to list “Analyze this chapter” in More (discovery). Optional: show a small “Pinned” badge — not required.

- [ ] **Step 3: Wire World Map**

Import `useWorldMapStore` and add MenuBtn:

```tsx
label="World Map"
onClick={() => {
  onDone?.();
  useWorldMapStore.getState().setPanelOpen(true);
}}
```

- [ ] **Step 4: Visualize / Feedback from More when unpinned**

Options (pick one and stick to it):
- **A (recommended):** Menu items call the same store openers as ToolBar (`setOpenTool("visualize")` after closing more, or open analyze store). Because More is under ToolBar and pointer-down closes tools, sequence: `onDone?.()` then `setOpenTool("visualize")` may fight. Prefer: add inline sections in MoreToolsMenu like Quick Edit/Feedback for Visualize if needed, **or** keep Visualize/Feedback available via pin + Command Palette + Selection More.

Minimal acceptable v1:
- Demoted tools that are simple openers (Draft, Canvas, World Map, Analyze, Continuity, Plugins) work from More.
- Feedback / Visualize remain reachable via pin, Selection More, or existing More Feedback section / add Visualize section.

---

## Task 5: Selection menu progressive disclosure

**Files:**
- Modify: `src/components/selection/SelectionMenu.tsx`
- Create: `src/components/selection/SelectionMenu.test.tsx`

- [ ] **Step 1: Tests**

```tsx
// src/components/selection/SelectionMenu.test.tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SelectionMenu } from "@/components/selection/SelectionMenu";

describe("SelectionMenu progressive disclosure", () => {
  it("sentence mode shows primary tools and hides Continuity until More", () => {
    render(
      <SelectionMenu
        state={{ text: "A longer sentence of words.", top: 100, left: 100 }}
        onAction={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /rewrite/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^continuity$/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /more/i }));
    expect(screen.getByRole("button", { name: /continuity/i })).toBeTruthy();
  });

  it("word mode keeps a short primary row", () => {
    render(
      <SelectionMenu
        state={{ text: "dragon", top: 100, left: 100 }}
        onAction={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /related words/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^rewrite$/i })).toBeNull();
  });
});
```

If the project lacks `@testing-library/react`, either add it as a devDependency **or** convert tests to pure unit tests of the action lists exported from `toolbarLayout.ts` (already covered in Task 1) and a lighter DOM-free check. Prefer testing-library if already used (see `AnalyzeReviewModal.test.tsx`).

- [ ] **Step 2: Implement SelectionMenu with More flyout**

```tsx
// Conceptual structure
const [moreOpen, setMoreOpen] = useState(false);
const primary = wordMode ? WORD_PRIMARY_ACTIONS : SENTENCE_PRIMARY_ACTIONS;
const secondary = wordMode ? WORD_SECONDARY_ACTIONS : SENTENCE_SECONDARY_ACTIONS;

// Map action id → { label, icon } from a single ACTION_META record
// Render primary buttons
// If secondary.length > 0, render "More" toggle
// When moreOpen, render secondary buttons (inline wrap or small popover under More)
```

Keep `onAction` / `onDismiss` contracts unchanged so `DocumentEditor` / selection host needs no API change.

- [ ] **Step 3: Run tests**

```bash
npx vitest run src/components/selection/SelectionMenu.test.tsx src/domain/shell/toolbarLayout.test.ts
```

---

## Task 6: Docs + TRACKER

**Files:**
- Modify: `docs/TRACKER.md`
- Optional: short note in `docs/plans/HOW-IT-SHOULD-WORK.md` under progressive disclosure / chrome

- [ ] **Step 1: TRACKER entry**

```markdown
### Progressive disclosure UI (calmer defaults)
- [x] Default toolbar pins: Write / Rewrite / Describe / Brainstorm
- [x] Pin / unpin / reset via More Tools → Customize toolbar
- [x] Selection sentence menu: primary + More (Visualize/Feedback/Analyze/Continuity)
- [x] World Map available from More Tools
- [x] No tools removed
```

---

## Task 7: Verification gate

- [ ] **Step 1: Full test suite**

```bash
npm test
```

Expected: all tests pass (including new ones).

- [ ] **Step 2: Typecheck + production build**

```bash
npx tsc --noEmit
npm run build
```

- [ ] **Step 3: Manual checklist**

| Check | Expected |
|-------|----------|
| Fresh profile / reset defaults | Toolbar: Write, Rewrite, Describe, Brainstorm, More Tools, AI badge only |
| More → World Map | Panel opens |
| More → Pin Analyze | Analyze appears on bar |
| Unpin Analyze | Leaves bar; still in More |
| Reset toolbar | Back to four primaries |
| Select a sentence | ~6 primary actions + More; Continuity under More |
| Select a word | Short word menu unchanged in spirit |
| Plugins pin | Still works independently |
| Command Palette Analyze / Draft | Still works |

- [ ] **Step 4: AppImage** (project habit)

```bash
npm run tauri:build
cp -f src-tauri/target/release/bundle/appimage/DreamCatcher_0.1.0_amd64.AppImage AppImage/
```

- [ ] **Step 5: Commit only if asked**

---

## Out of scope (this plan)

| Item | Why |
|------|-----|
| Drag-and-drop toolbar reorder UI polish | v1 can use Pin order (append) + optional move later |
| Collapsing Rewrite/Brainstorm advanced panels by default | Separate polish pass |
| Full “Simplified vs Classic ribbon” dual mode | Pins + reset is enough |
| Redesigning left/right sidebars | Already collapsible |
| Removing any AI tools | Forbidden |
| Changing History apply / manuscript trust | Unrelated |

---

## Acceptance criteria

- [ ] Default toolbar shows **only** Write, Rewrite, Describe, Brainstorm (+ More Tools + AI badge + any user-pinned plugins)
- [ ] Analyze, Feedback, Visualize, First Draft, Canvas, World Map are **available** without being always visible (More and/or pin)
- [ ] User can pin/unpin tools and reset to defaults (persisted across restarts)
- [ ] Sentence SelectionMenu does not show all 10 actions at once; secondary under More
- [ ] No feature deleted; plugins pin system unchanged
- [ ] `npm test` green; AppImage rebuild optional per project habit

---

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Power users can’t find Canvas/World Map | Explicit More section “Story & map”; Command Palette entries already exist |
| Persist migration breaks old sessions | `normalizeToolbarPins` on merge; unknown ids dropped |
| Selection More hard to discover | Label “More” with chevron; keep high-frequency tools primary |
| ToolBar code grows | Keep `renderToolbarTool` switch local; pure logic in domain module |
| Visualize unpinned hard to open | Pin from Customize; Selection More includes Visualize |

---

## Goal prompt (for workspace / unattended run)

```text
Implement progressive disclosure UI per docs/superpowers/plans/2026-07-26-progressive-disclosure-ui.md.

Workspace: use/create isolated worktree if preferred (.worktrees/progressive-disclosure-ui), branch feature/progressive-disclosure-ui.

Requirements:
1) Pure toolbarLayout domain + tests (defaults Write/Rewrite/Describe/Brainstorm).
2) toolbarLayoutStore persisted (dreamcatcher.toolbarLayout).
3) ToolBar renders only pinned tools + plugins + More Tools + AI badge.
4) More Tools lists demoted tools, World Map, and Customize toolbar (pin/unpin/reset).
5) SelectionMenu sentence: primary short list + More for Visualize/Feedback/Analyze/Continuity.
6) Do not delete any tools. Manuscript sacred.
7) npm test; npm run build; rebuild AppImage to AppImage/ if project habit.
8) No git commit unless explicitly asked.

TDD for domain helpers. Track progress with checkboxes in the plan file.
```

---

## Execution handoff

**Plan complete and saved to** `docs/superpowers/plans/2026-07-26-progressive-disclosure-ui.md`.

**Two execution options:**

1. **Subagent-Driven (recommended)** — fresh subagent per task, review between tasks  
2. **Inline / workspace goal** — paste the Goal prompt above into a worktree session or `/goal`

**Which approach do you want?**
