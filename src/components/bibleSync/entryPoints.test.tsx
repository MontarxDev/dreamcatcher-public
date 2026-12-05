/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";
import { LeftSidebar } from "@/components/sidebar-left/LeftSidebar";
import { emptyStoryBibleData } from "@/domain/bible/types";
import type { SyncAction } from "@/domain/bibleSync/applyPolicy";
import { syncActionsToReviewItems } from "@/domain/bibleSync/reviewQueue";
import type { HistoryCard } from "@/domain/history/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { useProjectStore } from "@/stores/projectStore";

beforeEach(() => {
  localStorage.clear();
  useBibleStore.setState({
    projectId: "p1",
    hydrated: true,
    enabled: true,
    data: emptyStoryBibleData(),
    modalOpen: true,
    modalTab: "overview",
  });
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [
      {
        id: "d1",
        projectId: "p1",
        title: "Chapter One",
        kind: "document",
        body: "<p>Mara.</p>",
        sortOrder: 0,
        createdAt: "",
        updatedAt: "",
      },
    ],
  } as never);
  useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {}, reviewPanelOpen: false });
});

afterEach(() => {
  cleanup();
  useBibleStore.setState({ modalOpen: false });
});

describe("Story Bible modal entry points", () => {
  it("has the chapter update action (in the Bible actions menu) and a Review toggle with a count badge", () => {
    const action: SyncAction = { type: "other", reason: "world rule: iron burns fae" };
    useBibleSyncStore
      .getState()
      .enqueue(syncActionsToReviewItems([action], { documentId: "d1", projectId: "p1" }));
    render(<BibleModal />);
    // Design #6: the chapter update moved into the overflow menu; still reachable.
    fireEvent.click(screen.getByTestId("bible-actions-trigger"));
    expect(screen.getByRole("menuitem", { name: /Update Bible from this chapter/i })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("menu", { name: "Bible actions" }), { key: "Escape" });
    const toggle = screen.getByRole("button", { name: /^Review/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByLabelText("1 Bible update to review")).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.getByRole("region", { name: "Bible updates to review" })).toBeTruthy();
    expect(screen.getByText(/iron burns fae/)).toBeTruthy();
  });
});

describe("Left sidebar review badge (M2)", () => {
  it("the badge button has its own accessible name and opens the review queue", () => {
    useBibleStore.setState({ modalOpen: false });
    const items = syncActionsToReviewItems(
      [
        { type: "other", reason: "world rule: iron burns fae" },
        { type: "other", reason: "world rule: salt wards" },
      ],
      { documentId: "d1", projectId: "p1" },
    );
    useBibleSyncStore.getState().enqueue(items);
    render(<LeftSidebar />);
    const badge = screen.getByRole("button", {
      name: "2 Story Bible items need review — open Story Bible",
    });
    fireEvent.click(badge);
    expect(useBibleSyncStore.getState().reviewPanelOpen).toBe(true);
    expect(useBibleStore.getState().modalOpen).toBe(true);
  });
});

describe("History card harvest chips", () => {
  it("renders Add-to-Bible chips from the Unlisted names chiclet", () => {
    const card: HistoryCard = {
      id: "card-1",
      projectId: "p1",
      tool: "rewrite",
      label: "Rewrite",
      promptSummary: "",
      content: "New prose.",
      status: "complete",
      chiclets: [
        {
          id: "unlisted",
          label: "Unlisted names",
          kind: "unlisted",
          names: [{ name: "Tobias", kind: "character" }],
        },
      ],
      removedChicletIds: [],
      createdAt: new Date().toISOString(),
    };
    render(<HistoryCardView card={card} />);
    fireEvent.click(screen.getByRole("button", { name: "Add Tobias to Bible as Supporting" }));
    expect(useBibleStore.getState().data.characters.map((c) => c.name)).toEqual(["Tobias"]);
  });
});
