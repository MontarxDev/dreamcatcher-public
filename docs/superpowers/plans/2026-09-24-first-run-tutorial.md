# First-run tutorial (illustrated carousel) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a cream/terracotta CSS-mock first-run carousel that auto-opens once on an empty library, teaches highlight→selection tools as the hero, allows Skip, and is replayable from a real Help dialog.

**Architecture:** Persist `tutorialCompleted` / `tutorialVersion` on `settingsStore`. Session flags `tutorialOpen` / `helpOpen` on `shellStore` with exclusive-overlay registration. Pure `shouldAutoOpenTutorial` gate. Self-contained `FirstRunTutorialModal` + slide mocks (no TipTap/AI). `HelpDialog` mirrors `AboutDialog`. Wire palette + Home chrome.

**Tech Stack:** TypeScript, React, Zustand persist, Vitest + Testing Library, existing `OverlayDialog`, CSS keyframes / theme tokens (`--dc-*`), lucide-react.

**Spec:** `docs/superpowers/specs/2026-09-24-first-run-tutorial-design.md`

## Global Constraints

- Worktree: `/workspace/DreamCatcher` on branch `feat/first-run-tutorial` cut from current `main` tip (include docs branch commits if needed).
- Do **not** force-push main. Open PR → squash-merge (MontarxDev ship-to-main).
- Never log API keys. No Cursor cloud agents.
- Standing loop: failing test → implement → pass → commit per task.
- Brand string in UI copy: **DreamCatcher** (not DreamCatcher / Dream Catcher).
- Selection hero must mirror real floating `SelectionMenu` labels from `SENTENCE_PRIMARY_ACTIONS` + More — never a fake OS right-click menu.
- Tutorial UI is mock-only: no `createProject`, no AI calls, no TipTap mutations.
- Honor `prefers-reduced-motion: reduce` (static frames).

## File map

| Area | Files |
|------|--------|
| Spec / plan | `docs/superpowers/specs/2026-09-24-first-run-tutorial-design.md`, `docs/superpowers/plans/2026-09-24-first-run-tutorial.md` |
| Gate helper | `src/domain/onboarding/shouldAutoOpenTutorial.ts`, `shouldAutoOpenTutorial.test.ts` |
| Settings persist | `src/stores/settingsStore.ts`, `settingsStore.tutorial.test.ts` |
| Shell overlays | `src/stores/shellStore.ts` |
| Tutorial UI | `src/components/onboarding/FirstRunTutorialModal.tsx`, `tutorialSlides.tsx`, `FirstRunTutorialModal.test.tsx`, `tutorial.css` (or `src/index.css` keyframes) |
| Help UI | `src/components/shell/HelpDialog.tsx`, `HelpDialog.test.tsx` |
| Wire | `src/App.tsx`, `src/components/homepage/Homepage.tsx`, `src/components/shell/CommandPalette.tsx`, `src/components/shell/EditorTopBar.tsx` (Help control if present) |
| QA note | `docs/qa/retest-<sha>-2026-09-24.md` after ship (routine may cover) |

---

### Task 1: Branch + docs already on disk

**Files:**
- Verify: `docs/superpowers/specs/2026-09-24-first-run-tutorial-design.md`
- Create: this plan (done when committed)

- [ ] **Step 1: Cut feature branch from main**

```bash
cd /workspace/DreamCatcher
git fetch origin main
git checkout -B feat/first-run-tutorial origin/main
# cherry-pick or copy docs if they are only on docs/first-run-tutorial-spec
```

- [ ] **Step 2: Ensure spec + plan exist on the branch; commit if missing**

```bash
git add docs/superpowers/specs/2026-09-24-first-run-tutorial-design.md \
        docs/superpowers/plans/2026-09-24-first-run-tutorial.md
git commit -m "docs: first-run tutorial spec and implementation plan"
```

---

### Task 2: Pure auto-open gate (TDD)

**Files:**
- Create: `src/domain/onboarding/shouldAutoOpenTutorial.ts`
- Create: `src/domain/onboarding/shouldAutoOpenTutorial.test.ts`

**Interfaces:**
- Produces: `shouldAutoOpenTutorial(input: ShouldAutoOpenTutorialInput): boolean`

- [ ] **Step 1: Write failing tests**

```ts
import { describe, expect, it } from "vitest";
import { shouldAutoOpenTutorial } from "./shouldAutoOpenTutorial";

const base = {
  hydrated: true,
  tutorialCompleted: false,
  projectCount: 0,
  depsGateOpen: false,
  exclusiveOverlayOpen: false,
};

describe("shouldAutoOpenTutorial", () => {
  it("opens when empty library and not completed", () => {
    expect(shouldAutoOpenTutorial(base)).toBe(true);
  });
  it("does not open when tutorialCompleted", () => {
    expect(shouldAutoOpenTutorial({ ...base, tutorialCompleted: true })).toBe(false);
  });
  it("does not open when any project exists", () => {
    expect(shouldAutoOpenTutorial({ ...base, projectCount: 1 })).toBe(false);
  });
  it("does not open before hydrated", () => {
    expect(shouldAutoOpenTutorial({ ...base, hydrated: false })).toBe(false);
  });
  it("does not open while Dependency Gate overlay is open", () => {
    expect(shouldAutoOpenTutorial({ ...base, depsGateOpen: true })).toBe(false);
  });
  it("does not open when another exclusive overlay is open", () => {
    expect(shouldAutoOpenTutorial({ ...base, exclusiveOverlayOpen: true })).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests — expect FAIL**

```bash
npx vitest run src/domain/onboarding/shouldAutoOpenTutorial.test.ts
```

Expected: fail (module missing).

- [ ] **Step 3: Implement**

```ts
export type ShouldAutoOpenTutorialInput = {
  hydrated: boolean;
  tutorialCompleted: boolean;
  projectCount: number;
  depsGateOpen: boolean;
  exclusiveOverlayOpen: boolean;
};

export function shouldAutoOpenTutorial(i: ShouldAutoOpenTutorialInput): boolean {
  if (!i.hydrated) return false;
  if (i.tutorialCompleted) return false;
  if (i.projectCount > 0) return false;
  if (i.depsGateOpen) return false;
  if (i.exclusiveOverlayOpen) return false;
  return true;
}
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
npx vitest run src/domain/onboarding/shouldAutoOpenTutorial.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/domain/onboarding/shouldAutoOpenTutorial.ts \
        src/domain/onboarding/shouldAutoOpenTutorial.test.ts
git commit -m "feat(onboarding): pure shouldAutoOpenTutorial gate"
```

---

### Task 3: Persist tutorialCompleted on settingsStore (TDD)

**Files:**
- Modify: `src/stores/settingsStore.ts`
- Create: `src/stores/settingsStore.tutorial.test.ts`

**Interfaces:**
- Produces on store: `tutorialCompleted: boolean`, `tutorialVersion: number`, `completeTutorial(): void`, `resetTutorialCompletedForTests(): void` (test-only ok to omit if tests set state directly)

- [ ] **Step 1: Write failing tests**

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { useSettingsStore } from "./settingsStore";

describe("settingsStore tutorial flags", () => {
  beforeEach(() => {
    useSettingsStore.setState({ tutorialCompleted: false, tutorialVersion: 1 });
  });

  it("defaults tutorialCompleted to false", () => {
    expect(useSettingsStore.getState().tutorialCompleted).toBe(false);
  });

  it("completeTutorial sets tutorialCompleted true", () => {
    useSettingsStore.getState().completeTutorial();
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
  });
});
```

- [ ] **Step 2: Run — expect FAIL** (property missing)

```bash
npx vitest run src/stores/settingsStore.tutorial.test.ts
```

- [ ] **Step 3: Implement in settingsStore**

Add to state type + initial state:

```ts
tutorialCompleted: false,
tutorialVersion: 1,
completeTutorial: () => set({ tutorialCompleted: true }),
```

Add to `partialize`:

```ts
tutorialCompleted: s.tutorialCompleted,
tutorialVersion: s.tutorialVersion,
```

In `merge`, coerce:

```ts
tutorialCompleted: Boolean((persisted as { tutorialCompleted?: unknown })?.tutorialCompleted),
tutorialVersion:
  typeof (persisted as { tutorialVersion?: unknown })?.tutorialVersion === "number"
    ? (persisted as { tutorialVersion: number }).tutorialVersion
    : 1,
```

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add src/stores/settingsStore.ts src/stores/settingsStore.tutorial.test.ts
git commit -m "feat(settings): persist tutorialCompleted and tutorialVersion"
```

---

### Task 4: shellStore tutorialOpen + helpOpen

**Files:**
- Modify: `src/stores/shellStore.ts`
- Create: `src/stores/shellStore.tutorial.test.ts` (optional but preferred)

**Interfaces:**
- Produces: `tutorialOpen: boolean`, `helpOpen: boolean`, `setTutorialOpen(open: boolean)`, `setHelpOpen(open: boolean)`
- Register overlay closers `"tutorial"` and `"help"` via existing `registerOverlayCloser` / `closePeerOverlays` (same pattern as `"about"`).

- [ ] **Step 1: Write failing test**

```ts
import { describe, expect, it } from "vitest";
import { useShellStore } from "./shellStore";
import { useSettingsStore } from "./settingsStore";

describe("shellStore tutorial/help overlays", () => {
  it("setTutorialOpen(true) closes peer overlays and sets tutorialOpen", () => {
    useSettingsStore.setState({ open: true });
    useShellStore.getState().setTutorialOpen(true);
    expect(useShellStore.getState().tutorialOpen).toBe(true);
    expect(useSettingsStore.getState().open).toBe(false);
  });

  it("setHelpOpen(true) works and is exclusive with tutorial", () => {
    useShellStore.getState().setTutorialOpen(true);
    useShellStore.getState().setHelpOpen(true);
    expect(useShellStore.getState().helpOpen).toBe(true);
    expect(useShellStore.getState().tutorialOpen).toBe(false);
  });
});
```

Adjust expectations to match real `closePeerOverlays` behavior for settings vs shell (if settings closer is registered, opening tutorial must close settings).

- [ ] **Step 2: Run — FAIL**

- [ ] **Step 3: Implement** mirroring `aboutOpen`:

```ts
tutorialOpen: false,
helpOpen: false,
setTutorialOpen: (open) => {
  if (open) closePeerOverlays("tutorial");
  set({ tutorialOpen: open });
},
setHelpOpen: (open) => {
  if (open) closePeerOverlays("help");
  set({ helpOpen: open });
},
// registerOverlayCloser("tutorial", () => useShellStore.getState().setTutorialOpen(false))
// registerOverlayCloser("help", () => useShellStore.getState().setHelpOpen(false))
```

- [ ] **Step 4: PASS + commit**

```bash
git add src/stores/shellStore.ts src/stores/shellStore.tutorial.test.ts
git commit -m "feat(shell): tutorialOpen and helpOpen exclusive overlays"
```

---

### Task 5: FirstRunTutorialModal shell + navigation (TDD)

**Files:**
- Create: `src/components/onboarding/FirstRunTutorialModal.tsx`
- Create: `src/components/onboarding/tutorialSlides.tsx`
- Create: `src/components/onboarding/FirstRunTutorialModal.test.tsx`
- Create: `src/components/onboarding/tutorial.css` (import from modal)
- Modify: `src/App.tsx` (mount modal)

**Interfaces:**
- Consumes: `useShellStore.tutorialOpen/setTutorialOpen`, `useSettingsStore.completeTutorial`
- Produces: accessible dialog with 6 slides; Skip/Esc/backdrop → `completeTutorial()` + close; Finish → same; Replay path only opens (does not clear completed)

- [ ] **Step 1: Write failing UI tests**

```tsx
import { render, screen, fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { FirstRunTutorialModal } from "./FirstRunTutorialModal";
import { useShellStore } from "@/stores/shellStore";
import { useSettingsStore } from "@/stores/settingsStore";

describe("FirstRunTutorialModal", () => {
  beforeEach(() => {
    useSettingsStore.setState({ tutorialCompleted: false });
    useShellStore.setState({ tutorialOpen: true });
  });

  it("renders welcome slide when open", () => {
    render(<FirstRunTutorialModal />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText(/welcome to dreamcatcher/i)).toBeTruthy();
  });

  it("Skip marks tutorialCompleted and closes", () => {
    render(<FirstRunTutorialModal />);
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
    expect(useShellStore.getState().tutorialOpen).toBe(false);
  });

  it("Next advances slides; Finish on last completes", () => {
    render(<FirstRunTutorialModal />);
    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByRole("button", { name: /next/i }));
    }
    fireEvent.click(screen.getByRole("button", { name: /start writing|finish/i }));
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
    expect(useShellStore.getState().tutorialOpen).toBe(false);
  });
});
```

- [ ] **Step 2: Run — FAIL**

- [ ] **Step 3: Implement modal shell**

Use `OverlayDialog` like `AboutDialog`:

```tsx
// FirstRunTutorialModal.tsx — sketch
export function FirstRunTutorialModal() {
  const open = useShellStore((s) => s.tutorialOpen);
  const setTutorialOpen = useShellStore((s) => s.setTutorialOpen);
  const completeTutorial = useSettingsStore((s) => s.completeTutorial);
  const [index, setIndex] = useState(0);
  const slides = TUTORIAL_SLIDES; // length 6

  const finish = () => {
    completeTutorial();
    setTutorialOpen(false);
    setIndex(0);
  };

  if (!open) return null;

  const slide = slides[index];
  return (
    <OverlayDialog
      open={open}
      onClose={finish} // Esc / backdrop = Skip semantics
      titleId="dc-tutorial-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="dc-tutorial-panel w-full max-w-3xl ..."
    >
      <h2 id="dc-tutorial-title" className="dc-serif text-2xl">{slide.title}</h2>
      <div className="dc-tutorial-stage" data-slide={slide.id}>{slide.render()}</div>
      <div className="dc-tutorial-footer">
        <button type="button" onClick={finish}>Skip</button>
        <div role="tablist" aria-label="Tutorial progress">
          {slides.map((s, i) => (
            <button key={s.id} type="button" aria-label={`Slide ${i + 1}`}
              aria-current={i === index} onClick={() => setIndex(i)} />
          ))}
        </div>
        <button type="button" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>Back</button>
        {index < slides.length - 1 ? (
          <button type="button" onClick={() => setIndex((i) => i + 1)}>Next</button>
        ) : (
          <button type="button" onClick={finish}>Start writing</button>
        )}
      </div>
    </OverlayDialog>
  );
}
```

`tutorialSlides.tsx` exports `TUTORIAL_SLIDES` with ids: `welcome`, `library`, `desk`, `selection-hero`, `bible-continuity`, `ready`.

Hero slide mock: static HTML that looks like manuscript + highlighted span + pill toolbar using labels **Comment, Rewrite, Expand, Describe, Quick Edit, Brainstorm, More** (from `ACTION_META` / `SENTENCE_PRIMARY_ACTIONS`). CSS class `dc-tutorial-anim` skipped under `@media (prefers-reduced-motion: reduce)`.

- [ ] **Step 4: Mount in App.tsx next to AboutDialog**

```tsx
import { FirstRunTutorialModal } from "@/components/onboarding/FirstRunTutorialModal";
// inside App:
<FirstRunTutorialModal />
```

- [ ] **Step 5: PASS tests + commit**

```bash
git add src/components/onboarding src/App.tsx
git commit -m "feat(onboarding): FirstRunTutorialModal carousel shell"
```

---

### Task 6: Slide visuals (cream/terracotta mocks)

**Files:**
- Modify: `src/components/onboarding/tutorialSlides.tsx`, `tutorial.css`

**Interfaces:**
- Consumes: theme CSS vars (`--dc-panel-solid`, `--dc-accent`, `--dc-ink`, etc.)
- Produces: 6 illustrated slides matching approved comps; hero includes animated highlight→menu→rewrite example when motion allowed

- [ ] **Step 1: Implement six slide bodies**

1. Welcome — serif title “Welcome to DreamCatcher”, empty-shelf mock, New project cue  
2. Library — mini Home with New project pulse  
3. Desk — mini editor + Write/Rewrite pins + History card  
4. Hero — highlight sweep → selection pill → sample rewrite line  
5. Story Bible & Continuity — bible card + Continuity Coach advisory peek  
6. Ready — checklist + “Replay anytime from Help → Replay tutorial”

- [ ] **Step 2: Add CSS keyframes** `dc-tutorial-highlight`, `dc-tutorial-menu-in`, `dc-tutorial-type` with reduced-motion kill switch (follow `src/index.css` pattern).

- [ ] **Step 3: Manual screenshot or Storybook-less visual check via vitest smoke that hero labels exist**

```ts
it("hero slide exposes real selection tool labels", () => {
  useShellStore.setState({ tutorialOpen: true });
  render(<FirstRunTutorialModal />);
  // advance to slide 4
  for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: /next/i }));
  expect(screen.getByText("Rewrite")).toBeTruthy();
  expect(screen.getByText("Expand")).toBeTruthy();
  expect(screen.getByText("Describe")).toBeTruthy();
});
```

- [ ] **Step 4: Commit**

```bash
git add src/components/onboarding
git commit -m "feat(onboarding): illustrated tutorial slides and CSS mocks"
```

---

### Task 7: HelpDialog + palette wiring (TDD)

**Files:**
- Create: `src/components/shell/HelpDialog.tsx`, `HelpDialog.test.tsx`
- Modify: `src/App.tsx`, `src/components/shell/CommandPalette.tsx`
- Modify: `src/components/homepage/Homepage.tsx` and/or `EditorTopBar.tsx` — add Help control that opens Help (not Shortcuts-only)

**Interfaces:**
- Consumes: `helpOpen` / `setHelpOpen`, `setTutorialOpen`, `settingsStore.openTo("shortcuts")`
- Produces: Help dialog with Replay tutorial, Keyboard shortcuts, tip line

- [ ] **Step 1: Failing tests**

```tsx
it("Replay tutorial opens tutorial and closes help", () => {
  useShellStore.setState({ helpOpen: true, tutorialOpen: false });
  render(<HelpDialog />);
  fireEvent.click(screen.getByRole("button", { name: /replay tutorial/i }));
  expect(useShellStore.getState().tutorialOpen).toBe(true);
  expect(useShellStore.getState().helpOpen).toBe(false);
});

it("Keyboard shortcuts opens settings shortcuts tab", () => {
  useShellStore.setState({ helpOpen: true });
  render(<HelpDialog />);
  fireEvent.click(screen.getByRole("button", { name: /keyboard shortcuts/i }));
  expect(useSettingsStore.getState().open).toBe(true);
  expect(useSettingsStore.getState().tab).toBe("shortcuts");
});
```

- [ ] **Step 2: Implement HelpDialog** (AboutDialog twin)

```tsx
export function HelpDialog() {
  const open = useShellStore((s) => s.helpOpen);
  const setHelpOpen = useShellStore((s) => s.setHelpOpen);
  const setTutorialOpen = useShellStore((s) => s.setTutorialOpen);
  const openTo = useSettingsStore((s) => s.openTo);
  if (!open) return null;
  return (
    <OverlayDialog open={open} onClose={() => setHelpOpen(false)} titleId="dc-help-title" ...>
      <h2 id="dc-help-title">Help</h2>
      <button type="button" onClick={() => { setHelpOpen(false); setTutorialOpen(true); }}>
        Replay tutorial
      </button>
      <button type="button" onClick={() => { setHelpOpen(false); openTo("shortcuts"); }}>
        Keyboard shortcuts
      </button>
      <p>Tip: highlight text in the editor for Rewrite, Expand, and more.</p>
    </OverlayDialog>
  );
}
```

- [ ] **Step 3: CommandPalette**

Change Help entry:

```ts
{
  id: "help",
  label: "Help",
  keywords: "tutorial help guide replay",
  run: () => useShellStore.getState().setHelpOpen(true),
},
{
  id: "replay-tutorial",
  label: "Replay tutorial",
  keywords: "onboarding tour first run",
  run: () => useShellStore.getState().setTutorialOpen(true),
},
// keep existing shortcuts entry as-is
```

Update `CommandPalette.test.tsx` Help/Shortcuts aliases accordingly.

- [ ] **Step 4: Home chrome** — if there is only a Shortcuts icon, add a Help (`CircleHelp`) button that `setHelpOpen(true)` next to Shortcuts/Settings (DC-002 shared chrome). Do not remove Shortcuts.

- [ ] **Step 5: PASS + commit**

```bash
git add src/components/shell/HelpDialog.tsx src/components/shell/HelpDialog.test.tsx \
        src/components/shell/CommandPalette.tsx src/components/shell/CommandPalette.test.tsx \
        src/components/homepage/Homepage.tsx src/App.tsx \
        src/components/shell/EditorTopBar.tsx
git commit -m "feat(help): Help dialog with Replay tutorial and palette wiring"
```

---

### Task 8: Auto-open on empty Home (TDD)

**Files:**
- Create: `src/components/onboarding/useFirstRunTutorialGate.ts` (or inline effect in Homepage)
- Modify: `src/components/homepage/Homepage.tsx`
- Create: `src/components/onboarding/useFirstRunTutorialGate.test.tsx` if hook; else Homepage test

**Interfaces:**
- Consumes: `shouldAutoOpenTutorial`, `projectStore.hydrated/projects`, `settingsStore.tutorialCompleted`, `depsStore.open`, settings/shell overlay flags
- Produces: single `useEffect` that calls `setTutorialOpen(true)` once when gate passes

- [ ] **Step 1: Failing test** — with hydrated empty projects and `tutorialCompleted: false`, after render, `tutorialOpen === true`. With `projectCount: 1`, stays false.

- [ ] **Step 2: Implement effect**

```ts
useEffect(() => {
  const exclusive =
    useSettingsStore.getState().open ||
    useShellStore.getState().aboutOpen ||
    useShellStore.getState().helpOpen;
  const should = shouldAutoOpenTutorial({
    hydrated,
    tutorialCompleted: useSettingsStore.getState().tutorialCompleted,
    projectCount: projects.length,
    depsGateOpen: useDepsStore.getState().open,
    exclusiveOverlayOpen: exclusive,
  });
  if (should) useShellStore.getState().setTutorialOpen(true);
}, [hydrated, projects.length]);
```

Note: Dependency Gate is soft (footer); still respect `depsStore.open` when the overlay is visible. Do not open under FirstTimeCleanup (`firstTimeCleanupStore` offer active) — treat cleanup modal open as `exclusiveOverlayOpen: true` if that store exposes open state.

- [ ] **Step 3: PASS + commit**

```bash
git commit -am "feat(onboarding): auto-open tutorial on empty library"
```

---

### Task 9: Safety + dead-controls smoke

**Files:**
- Modify: wrap tutorial in `ErrorBoundary` inside modal or App
- Tests: ensure Skip does not call `createProject`; hero has no buttons that invoke AI handlers

- [ ] **Step 1: Assert mock buttons are `type="button"` and `preventDefault` only — no store AI runners imported in `tutorialSlides.tsx`.**

- [ ] **Step 2: Run focused + broader vitest**

```bash
npx vitest run src/domain/onboarding src/components/onboarding src/components/shell/HelpDialog.test.tsx src/stores/settingsStore.tutorial.test.ts
npx vitest run
```

- [ ] **Step 3: Offline AppImage or vite preview smoke** — empty library shows tutorial; Skip; Help → Replay; create project → relaunch does not auto-open (set `tutorialCompleted` or add project).

- [ ] **Step 4: Commit**

```bash
git commit -am "test(onboarding): safety and regression coverage for tutorial"
```

---

### Task 10: Design Critic + QA fan-out + PR

- [ ] **Step 1:** Ask Design Critic agent to review screenshots of slides 1/4/6 vs comps (cream/terracotta, no fake OS menu).
- [ ] **Step 2:** UI Walker: Help → Replay; Skip; Finish; Esc; reduced-motion if feasible.
- [ ] **Step 3:** Open PR

```bash
git push -u origin feat/first-run-tutorial
gh pr create --title "feat(onboarding): first-run illustrated tutorial + Help replay" \
  --body "$(cat <<'EOF'
## Summary
- Theme-token CSS carousel (6 slides); hero = highlight → SelectionMenu tools
- Auto-open once when library empty and not completed; Skip marks done
- Help dialog: Replay tutorial + Keyboard shortcuts; palette wired

## Spec
docs/superpowers/specs/2026-09-24-first-run-tutorial-design.md

## Test plan
- [ ] Empty library auto-opens tutorial
- [ ] Skip / Finish set tutorialCompleted; no second auto-open
- [ ] Existing project → no auto-open
- [ ] Help → Replay works after complete
- [ ] Hero shows Rewrite / Expand / Describe
- [ ] vitest onboarding + Help tests PASS
EOF
)"
```

- [ ] **Step 4:** Squash-merge when green; routine retest after merge.

---

## Spec coverage checklist (self-review)

| Spec requirement | Task |
|------------------|------|
| Approach A CSS mocks | 5–6 |
| Auto-open empty + not completed | 2, 8 |
| No auto-open if projects exist | 2, 8 |
| Skip marks done | 5 |
| Replay from Help only | 7 |
| 6 focused slides + selection hero | 5–6 |
| No fake OS right-click | 6 |
| Persist settings flags | 3 |
| After Dependency Gate / no Cleanup fight | 8 |
| ErrorBoundary / no AI / no project create | 5, 9 |
| Reduced motion | 6 |
| Palette Help ≠ Shortcuts-only | 7 |
| Cream/terracotta comps | 6, 10 |

## Placeholder scan

None intentional — all steps include concrete paths/commands/code.

## Type consistency

- `tutorialCompleted` / `tutorialVersion` / `completeTutorial` on settingsStore  
- `tutorialOpen` / `helpOpen` / `setTutorialOpen` / `setHelpOpen` on shellStore  
- `shouldAutoOpenTutorial(...)` pure helper  
- Overlay ids `"tutorial"` / `"help"`
