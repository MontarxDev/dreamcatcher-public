/** @vitest-environment happy-dom */
/**
 * Regression: at 1280x720 (and the 1024x640 minimum window) the Story Bible
 * dialog's Done button was clipped by the overflow-hidden, max-h panel when
 * the review queue was open. Header + toolbar + review (min-h) + key details
 * + tabs + footer were all separate flex items that could not shrink, so
 * their sum overflowed 90vh and the footer fell off the bottom.
 *
 * happy-dom has no layout engine, so this pins the flex contract that makes
 * clipping impossible: the panel is a bounded flex column, header/toolbar/
 * footer are pinned (shrink-0), and everything else (review queue, key
 * details, tabs, tab body) lives in ONE min-h-0 overflow-y-auto body that
 * absorbs the squeeze. Rect-level checks live in the QA smoke/audit.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/bible/api", () => ({
  bibleApi: {
    saveStoryBible: vi.fn(async () => undefined),
    getStoryBible: vi.fn(),
    parse: vi.fn(),
  },
}));
vi.mock("@/ai/canUseAi", async (orig) => ({
  ...(await orig<typeof import("@/ai/canUseAi")>()),
  canUseAi: () => true,
  useCanUseAi: () => true,
}));
vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => undefined,
  copyText: async () => undefined,
  getEditorRangeText: () => null,
  getRecentEditorText: () => "",
  getRecentEditorProseText: () => "",
  insertAfterRange: () => true,
  insertImageIntoEditor: () => true,
  insertIntoEditor: () => true,
  isRewritePreviewActive: () => false,
  previewRewriteInEditor: () => true,
  replaceRangeInEditor: () => true,
}));

import { BibleModal } from "@/components/bible/BibleModal";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { syncActionsToReviewItems } from "@/domain/bibleSync/reviewQueue";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { useProjectStore } from "@/stores/projectStore";

const cls = (el: Element | null) => new Set((el?.getAttribute("class") ?? "").split(/\s+/));

beforeEach(() => {
  localStorage.clear();
  useBibleStore.setState({
    projectId: "p1",
    hydrated: true,
    enabled: true,
    data: emptyStoryBibleData(),
    modalOpen: true,
    modalTab: "characters",
  });
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [],
  } as never);
  useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {}, reviewPanelOpen: true });
  useBibleSyncStore.getState().enqueue(
    syncActionsToReviewItems(
      Array.from({ length: 6 }, (_, i) => ({ type: "other" as const, reason: `world rule ${i}` })),
      { documentId: "d1", projectId: "p1" },
    ),
  );
});

afterEach(() => {
  cleanup();
  useBibleStore.setState({ modalOpen: false });
});

describe("Story Bible dialog layout (Done never clipped)", () => {
  it("is a bounded flex column with pinned header/toolbar/footer and one scrollable body", () => {
    render(<BibleModal />);
    const dialog = screen.getByRole("dialog");
    const panel = cls(dialog);
    for (const c of ["flex", "flex-col", "overflow-hidden"]) expect(panel.has(c)).toBe(true);
    expect([...panel].some((c) => /^max-h-\[.*vh/.test(c))).toBe(true);

    const kids = [...dialog.children];
    const body = dialog.querySelector("[data-dc-dialog-body]");
    expect(body).toBeTruthy();
    expect(body!.parentElement).toBe(dialog);
    const b = cls(body);
    for (const c of ["min-h-0", "flex-1", "overflow-y-auto"]) expect(b.has(c)).toBe(true);

    // Every direct child except the scroll body is pinned (never shrinks, so it
    // can't be squeezed) — and the body is the only flexible item.
    for (const k of kids) {
      if (k === body) continue;
      expect(cls(k).has("shrink-0")).toBe(true);
      expect(cls(k).has("flex-1")).toBe(false);
    }

    // Done lives in the pinned footer, which is the last child.
    const done = screen.getByRole("button", { name: "Done" });
    const footer = done.closest("[data-dialog-footer]");
    expect(footer?.parentElement).toBe(dialog);
    expect(kids[kids.length - 1]).toBe(footer);

    // The review queue, key details, tabs and tab content are inside the body.
    const review = screen.getByRole("region", { name: "Bible updates to review" });
    expect(body!.contains(review)).toBe(true);
    // Audit F03: Key Details moved out of the pinned chrome into the Overview tab,
    // so no tab pays ~130px of height for it.
    expect(screen.queryByPlaceholderText("Injected into every prompt…")).toBeNull();
    expect(body!.contains(screen.getByRole("button", { name: /^Overview/ }))).toBe(true);
    // PR40 M2: the review list keeps a min-height floor inside the body.
    expect([...cls(review)].some((c) => c.startsWith("min-h-["))).toBe(true);
  });
});

describe("Story Bible: Review + Background sync open together (1024x640)", () => {
  it("Background sync collapses to one row while Review is open; Show details expands it; closing Review restores it", async () => {
    const { useBibleScanStore, INITIAL_SCAN_STATUS } = await import("@/stores/bibleScanStore");
    const { useSettingsStore, BACKGROUND_BIBLE_DEFAULTS } = await import("@/stores/settingsStore");
    const { act, fireEvent } = await import("@testing-library/react");
    useSettingsStore.setState({ ...BACKGROUND_BIBLE_DEFAULTS });
    useBibleScanStore.setState({
      ...INITIAL_SCAN_STATUS,
      projectId: "p1",
      state: "idle",
      counts: { chapters: 3, hidden: 0, empty: 0, upToDate: 3, localOnly: 0, waiting: 0, failed: 0, aiOwedParts: 0 },
      chapters: [{ docId: "a", title: "Chapter 1: Harbor", kind: "ai", parts: 1 }],
      panelOpen: true,
    });
    render(<BibleModal />);
    const section = document.getElementById("dc-bible-bg-sync")!;
    expect(section.getAttribute("data-compact")).toBe("true");
    expect(screen.queryByTestId("bg-sync-chapters")).toBeNull();
    // Review comes right after the one-row summary.
    const review = document.getElementById("dc-bible-review")!;
    expect(section.compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByTestId("bg-sync-details"));
    expect(document.getElementById("dc-bible-bg-sync")!.getAttribute("data-compact")).toBe("false");
    expect(screen.getByTestId("bg-sync-chapters")).toBeTruthy();
    // Expanded while Review is open: a shorter, scrollable section so Review stays in view.
    const expanded = cls(document.getElementById("dc-bible-bg-sync"));
    expect(expanded.has("max-h-[min(10rem,24vh)]")).toBe(true);
    expect(expanded.has("overflow-auto")).toBe(true);
    // Re-opening Review collapses it again.
    act(() => useBibleSyncStore.getState().setReviewPanelOpen(false));
    expect(document.getElementById("dc-bible-bg-sync")!.getAttribute("data-compact")).toBe("false");
    expect(cls(document.getElementById("dc-bible-bg-sync")).has("max-h-[min(20rem,48vh)]")).toBe(true);
    act(() => useBibleSyncStore.getState().setReviewPanelOpen(true));
    expect(document.getElementById("dc-bible-bg-sync")!.getAttribute("data-compact")).toBe("true");
    act(() => useBibleScanStore.setState({ panelOpen: false }));
  });
});

describe("Story Bible dialog keeps its pinned chrome small (audit F03)", () => {
  it("Key Details lives inside the scroll body on the Overview tab", () => {
    useBibleStore.setState({ modalTab: "overview" });
    render(<BibleModal />);
    const body = screen.getByRole("dialog").querySelector("[data-dc-dialog-body]")!;
    expect(body.contains(screen.getByPlaceholderText("Injected into every prompt…"))).toBe(true);
  });

  it("the tab bar is sticky inside the single scrolling body and the tab pane no longer scrolls on its own", () => {
    render(<BibleModal />);
    const body = screen.getByRole("dialog").querySelector("[data-dc-dialog-body]")!;
    const tabs = screen.getByRole("button", { name: /^Overview/ }).parentElement!;
    expect(body.contains(tabs)).toBe(true);
    expect(cls(tabs.parentElement).has("sticky")).toBe(true);
  });
});

describe("Story Bible: tester round (Nov 2026)", () => {
  it("the tab pane never clips: it grows with its content so the body scrolls down to Match My Style", () => {
    useBibleStore.setState({ modalTab: "overview" });
    render(<BibleModal />);
    const pane = screen.getByRole("dialog").querySelector("[data-bible-tab-body]")!;
    const c = cls(pane);
    // overflow-hidden on this flex item made it shrink to the body and cut the
    // bottom of Overview off (Style / Match my style unreachable).
    expect(c.has("overflow-hidden")).toBe(false);
    expect(c.has("shrink-0")).toBe(true);
  });

  it("is large and responsive: most of the window on any screen, ultrawide included", () => {
    render(<BibleModal />);
    const panel = cls(screen.getByRole("dialog"));
    expect(panel.has("w-[min(92vw,140rem)]")).toBe(true);
    expect(panel.has("h-[90vh]")).toBe(true);
    expect(panel.has("max-w-4xl")).toBe(false);
  });
});
