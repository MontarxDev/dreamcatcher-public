/** @vitest-environment happy-dom */
/** Design #6: the Story Bible dialog toolbar keeps switch, search and the two sync views;
 * update / export / import live in ONE overflow menu, all still reachable. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const singleFlight = vi.hoisted(() => vi.fn());
vi.mock("@/domain/bible/api", () => ({
  bibleApi: {
    saveStoryBible: vi.fn(async () => undefined),
    getStoryBible: vi.fn(),
    parse: vi.fn(),
  },
}));
const canAi = vi.hoisted(() => ({ value: true }));
vi.mock("@/ai/canUseAi", async (orig) => ({
  ...(await orig<typeof import("@/ai/canUseAi")>()),
  canUseAi: () => canAi.value,
  useCanUseAi: () => canAi.value,
}));
vi.mock("@/domain/bibleSync/idleChapterSync", async (orig) => ({
  ...(await orig<typeof import("@/domain/bibleSync/idleChapterSync")>()),
  runChapterBibleSyncSingleFlight: singleFlight,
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
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { useProjectStore } from "@/stores/projectStore";

beforeEach(() => {
  localStorage.clear();
  canAi.value = true;
  singleFlight.mockReset();
  singleFlight.mockResolvedValue({ status: "synced", result: {} });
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
      { id: "d1", projectId: "p1", kind: "document", title: "Chapter One", body: "<p>Mara.</p>", excludeFromAi: false, deletedAt: null },
    ],
  } as never);
  useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {}, reviewPanelOpen: false });
});
afterEach(() => {
  cleanup();
  useBibleStore.setState({ modalOpen: false });
});

const open = () => fireEvent.click(screen.getByTestId("bible-actions-trigger"));

describe("Story Bible header (design #6)", () => {
  it("the toolbar no longer carries Export / Import / Update as separate buttons", () => {
    render(<BibleModal />);
    expect(screen.queryByRole("button", { name: "Export JSON" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Update Bible from this chapter/ })).toBeNull();
    expect(screen.queryByText("Import")).toBeNull();
    // What stays: switch, search, the two sync views, one overflow trigger.
    expect(screen.getByRole("switch")).toBeTruthy();
    expect(screen.getByLabelText("Search Story Bible")).toBeTruthy();
    expect(screen.getByTestId("bible-bg-sync-toggle")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Review/ })).toBeTruthy();
    expect(screen.getAllByTestId("bible-actions-trigger")).toHaveLength(1);
  });

  it("groups Background sync and Review as one labelled group of toggles", () => {
    render(<BibleModal />);
    const group = screen.getByRole("group", { name: "Bible updates" });
    expect(group.querySelectorAll("button")).toHaveLength(2);
    fireEvent.click(screen.getByTestId("bible-bg-sync-toggle"));
    expect(screen.getByTestId("bible-bg-sync-toggle").getAttribute("aria-expanded")).toBe("true");
  });

  it("the overflow menu holds Update, Export JSON and Import, and opens with focus on the first", () => {
    render(<BibleModal />);
    const trigger = screen.getByTestId("bible-actions-trigger");
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    open();
    const menu = screen.getByRole("menu", { name: "Bible actions" });
    expect(menu.parentElement?.id).toBe("dc-popups"); // popup landmark host
    expect(menu.parentElement?.parentElement).toBe(document.body);
    const items = screen.getAllByRole("menuitem").map((i) => i.textContent?.trim());
    expect(items).toEqual([
      "Update Bible from this chapter",
      "Export JSON",
      "Import JSON…",
      "Import entries…",
    ]);
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: /Update Bible/ }));
  });

  it("Update runs the same single-flight sync with manual: true and closes the menu", async () => {
    render(<BibleModal />);
    open();
    fireEvent.click(screen.getByRole("menuitem", { name: /Update Bible from this chapter/ }));
    await waitFor(() => expect(singleFlight).toHaveBeenCalledTimes(1));
    expect(singleFlight.mock.calls[0][0]).toMatchObject({ documentId: "d1", manual: true });
    expect(screen.queryByRole("menu", { name: "Bible actions" })).toBeNull();
  });

  it("Update is aria-disabled with the visible reason when blocked (no dead control)", () => {
    canAi.value = false;
    render(<BibleModal />);
    open();
    const item = screen.getByRole("menuitem", { name: /Update Bible from this chapter/ });
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByTestId("bible-action-update-hint").textContent).toMatch(/Ollama/);
    fireEvent.click(item);
    expect(singleFlight).not.toHaveBeenCalled();
    // still open so the reason stays visible
    expect(screen.getByRole("menu", { name: "Bible actions" })).toBeTruthy();
  });

  it("Bible off: the menu offers Turn on Story Bible", () => {
    useBibleStore.setState({ enabled: false });
    render(<BibleModal />);
    open();
    expect(screen.getByTestId("bible-action-update-hint").textContent).toMatch(/Story Bible is off/);
    expect(screen.getByRole("menuitem", { name: "Turn on Story Bible" })).toBeTruthy();
  });

  it("Export JSON downloads the Bible file", () => {
    const create = vi.fn(() => "blob:x");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<BibleModal />);
    open();
    fireEvent.click(screen.getByRole("menuitem", { name: "Export JSON" }));
    expect(create).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it("Import… opens the file chooser via the single hidden input", () => {
    const pick = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => undefined);
    render(<BibleModal />);
    const input = screen.getByLabelText("Import Story Bible file") as HTMLInputElement;
    expect(input.type).toBe("file");
    expect(input.accept).toContain("json");
    open();
    fireEvent.click(screen.getByRole("menuitem", { name: "Import JSON…" }));
    expect(pick).toHaveBeenCalled();
    pick.mockRestore();
  });

  it("keyboard: ArrowDown moves, Escape closes and returns focus to the trigger", () => {
    render(<BibleModal />);
    open();
    const menu = screen.getByRole("menu", { name: "Bible actions" });
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Export JSON" }));
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Bible actions" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("bible-actions-trigger"));
  });

  it("the trigger is a >=24px hit target (dc-icon-btn) with an accessible name", () => {
    render(<BibleModal />);
    const t = screen.getByTestId("bible-actions-trigger");
    expect(t.className).toContain("dc-icon-btn");
    expect(t.getAttribute("aria-label")).toBe("More Bible actions");
  });
});
