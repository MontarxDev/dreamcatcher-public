/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/bible/api", () => ({
  bibleApi: {
    saveStoryBible: vi.fn(async () => undefined),
    getStoryBible: vi.fn(),
    parse: vi.fn(),
  },
}));
const canAi = { value: true };
vi.mock("@/ai/canUseAi", () => ({
  canUseAi: () => canAi.value,
  useCanUseAi: () => canAi.value,
  aiOfflineHint: () => "AI offline",
}));
const singleFlight = vi.fn();
vi.mock("@/domain/bibleSync/idleChapterSync", () => ({
  runChapterBibleSyncSingleFlight: (...a: unknown[]) => singleFlight(...a),
  isManualBibleSyncInFlight: () => false,
  subscribeBibleSyncInFlight: () => () => undefined,
}));

import {
  BibleSyncReviewQueue,
  ReviewCountBadge,
  reviewCountLabel,
} from "@/components/bibleSync/BibleSyncReviewQueue";
import { HARVEST_NOTICE_MS, HarvestChips } from "@/components/bibleSync/HarvestChips";
import { UpdateBibleFromChapterButton } from "@/components/bibleSync/UpdateBibleFromChapterButton";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import type { SyncAction } from "@/domain/bibleSync/applyPolicy";
import { syncActionsToReviewItems } from "@/domain/bibleSync/reviewQueue";
import { registerManuscriptFlush } from "@/lib/flushPendingSaves";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { useProjectStore } from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";

function doc(extra: Record<string, unknown> = {}) {
  return {
    id: "d1",
    projectId: "p1",
    title: "Chapter One",
    kind: "document",
    body: "<p>Mara met Tobias.</p>",
    sortOrder: 0,
    createdAt: "",
    updatedAt: "",
    ...extra,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

beforeEach(() => {
  localStorage.clear();
  canAi.value = true;
  singleFlight.mockReset();
  const data = emptyStoryBibleData();
  data.characters.push(newEmptyCharacter({ id: "c-mara", name: "Mara Voss", role: "Protagonist" }));
  data.world.locations.push({ id: "l-ash", name: "Ashfall", notes: "" });
  useBibleStore.setState({ projectId: "p1", hydrated: true, enabled: true, data });
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [doc()],
  } as never);
  useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {} });
  useToastStore.setState({ toasts: [] });
});

afterEach(() => {
  cleanup();
  registerManuscriptFlush(null);
});

const btnName = /Update Bible from this chapter/i;

describe("UpdateBibleFromChapterButton", () => {
  it("calls the single-flight wrapper with manual: true for the active chapter", async () => {
    const d = deferred<unknown>();
    singleFlight.mockReturnValue(d.promise);
    render(<UpdateBibleFromChapterButton />);
    fireEvent.click(screen.getByRole("button", { name: btnName }));
    await waitFor(() => expect(singleFlight).toHaveBeenCalledTimes(1));
    expect(singleFlight.mock.calls[0][0]).toMatchObject({
      documentId: "d1",
      title: "Chapter One",
      bodyHtmlOrPlain: "<p>Mara met Tobias.</p>",
      manual: true,
    });
    const busy = screen.getByRole("button", { name: /Updating…/ });
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    expect(busy.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(busy);
    await Promise.resolve();
    expect(singleFlight).toHaveBeenCalledTimes(1);
    d.resolve({ status: "synced", result: {} });
    await screen.findByRole("button", { name: btnName });
    // Sync toasts on its own; the button adds nothing on success.
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("M1: flushes the pending manuscript save before reading the chapter", async () => {
    singleFlight.mockResolvedValue({ status: "synced", result: {} });
    const order: string[] = [];
    registerManuscriptFlush(async () => {
      order.push("flush");
      // The editor's flush writes the latest editor HTML into the store.
      useProjectStore.setState({
        documents: [doc({ body: "<p>Mara met Tobias. Iven arrived.</p>" })],
      } as never);
    });
    singleFlight.mockImplementation(async () => {
      order.push("sync");
      return { status: "synced", result: {} };
    });
    render(<UpdateBibleFromChapterButton />);
    fireEvent.click(screen.getByRole("button", { name: btnName }));
    await waitFor(() => expect(singleFlight).toHaveBeenCalledTimes(1));
    expect(order).toEqual(["flush", "sync"]);
    expect(singleFlight.mock.calls[0][0].bodyHtmlOrPlain).toBe(
      "<p>Mara met Tobias. Iven arrived.</p>",
    );
  });

  it("M1: a failed flush still syncs the in-memory text", async () => {
    registerManuscriptFlush(async () => {
      throw new Error("disk full");
    });
    singleFlight.mockResolvedValue({ status: "synced", result: {} });
    render(<UpdateBibleFromChapterButton />);
    fireEvent.click(screen.getByRole("button", { name: btnName }));
    await waitFor(() => expect(singleFlight).toHaveBeenCalledTimes(1));
    expect(singleFlight.mock.calls[0][0].bodyHtmlOrPlain).toBe("<p>Mara met Tobias.</p>");
  });

  it("toasts on error", async () => {
    singleFlight.mockResolvedValue({ status: "error", error: new Error("x") });
    render(<UpdateBibleFromChapterButton />);
    fireEvent.click(screen.getByRole("button", { name: btnName }));
    await screen.findByRole("button", { name: btnName });
    expect(useToastStore.getState().toasts.map((t) => t.kind)).toEqual(["error"]);
  });

  it.each([
    ["no chapter open", () => useProjectStore.setState({ activeDocumentId: null } as never), /Open a chapter/],
    [
      "chapter hidden from AI",
      () => useProjectStore.setState({ documents: [doc({ excludeFromAi: true })] } as never),
      /hidden from AI/,
    ],
    ["Bible off", () => useBibleStore.setState({ enabled: false }), /Story Bible is off/],
    ["AI offline", () => (canAi.value = false), /AI offline/],
  ])("is disabled when %s, with the reason exposed to assistive tech", async (_label, arrange, title) => {
    arrange();
    render(<UpdateBibleFromChapterButton />);
    const btn = screen.getByRole("button", { name: btnName });
    // M4: aria-disabled (still focusable) + aria-describedby → reason text.
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    expect(btn).toHaveProperty("disabled", false);
    expect(btn.getAttribute("title")).toMatch(title);
    const hintId = btn.getAttribute("aria-describedby");
    expect(hintId).toBeTruthy();
    expect(document.getElementById(hintId!)?.textContent).toMatch(title);
    btn.focus();
    expect(document.activeElement).toBe(btn);
    fireEvent.click(btn);
    await Promise.resolve();
    expect(singleFlight).not.toHaveBeenCalled();
  });

  it("has no disabled hint when usable", () => {
    render(<UpdateBibleFromChapterButton />);
    const btn = screen.getByRole("button", { name: btnName });
    expect(btn.getAttribute("aria-disabled")).toBeNull();
    expect(btn.getAttribute("aria-describedby")).toBeNull();
  });
});

function enqueue(action: SyncAction, projectId = "p1") {
  const items = syncActionsToReviewItems([action], { documentId: "d1", projectId });
  useBibleSyncStore.getState().enqueue(items);
  return items[0]!;
}

describe("BibleSyncReviewQueue", () => {
  it("M5: shows old → new before Apply, and the toast offers Undo with the old value", () => {
    enqueue({
      type: "update",
      entity: "character",
      id: "c-mara",
      name: "Mara Voss",
      patch: { role: "Mentor", mood: "grim" },
    });
    render(<BibleSyncReviewQueue />);
    expect(screen.getByText("Role: Protagonist → Mentor")).toBeTruthy();
    expect(screen.getByText(/Not applied: mood/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Apply: Mara Voss/ }));
    expect(useBibleStore.getState().data.characters[0]!.role).toBe("Mentor");
    const t = useToastStore.getState().toasts[0]!;
    expect(t.message).toMatch(/Protagonist → Mentor/);
    expect(t.action?.label).toBe("Undo");
    act(() => t.action!.onClick());
    expect(useBibleStore.getState().data.characters[0]!.role).toBe("Protagonist");
    expect(useBibleSyncStore.getState().reviewQueue).toHaveLength(1);
  });

  it("ambiguous create: Create anyway / Merge into / Dismiss, with reason and match names", () => {
    enqueue({
      type: "ambiguous",
      reason: '"Mara" may match an existing Bible name',
      candidate: { type: "create", entity: "character", role: "Supporting", name: "Mara" },
      matchIds: ["c-mara"],
    });
    render(<BibleSyncReviewQueue />);
    expect(screen.getByText("Needs a decision")).toBeTruthy();
    expect(screen.getByText(/may match an existing Bible name/)).toBeTruthy();
    expect(screen.getByText("Matches: Mara Voss")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
    expect(screen.getByRole("button", { name: "Create anyway (Supporting): Mara" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dismiss: Mara" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Merge into Mara Voss: Mara" }));
    expect(useBibleStore.getState().data.characters[0]!.aliases).toEqual(["Mara"]);
    expect(useBibleSyncStore.getState().reviewQueue).toHaveLength(0);
  });

  it("Create anyway adds a Supporting card", () => {
    enqueue({
      type: "ambiguous",
      reason: "weak evidence",
      candidate: { type: "create", entity: "character", role: "Supporting", name: "Iven" },
    });
    render(<BibleSyncReviewQueue />);
    fireEvent.click(screen.getByRole("button", { name: "Create anyway (Supporting): Iven" }));
    const added = useBibleStore.getState().data.characters.find((c) => c.name === "Iven");
    expect(added?.role).toBe("Supporting");
  });

  it("a failed resolve shows a small message and keeps the item", () => {
    enqueue({
      type: "ambiguous",
      reason: "dup",
      candidate: { type: "create", entity: "location", name: "Ashfall" },
    });
    render(<BibleSyncReviewQueue />);
    fireEvent.click(screen.getByRole("button", { name: "Create location anyway: Ashfall" }));
    expect(screen.getByRole("status").textContent).toMatch(/already in the Bible/);
    expect(useBibleSyncStore.getState().reviewQueue).toHaveLength(1);
    expect(useBibleStore.getState().data.world.locations).toHaveLength(1);
  });

  it("Dismiss calls the store's dismiss (persisted)", () => {
    const item = enqueue({ type: "other", reason: "relationship: Mara and Tobias are siblings" });
    const spy = vi.spyOn(useBibleSyncStore.getState(), "dismiss");
    render(<BibleSyncReviewQueue />);
    fireEvent.click(screen.getByRole("button", { name: /^Dismiss: relationship: Mara and Tobias/ }));
    expect(spy).toHaveBeenCalledWith(item.id);
    expect(useBibleSyncStore.getState().isDismissed("p1", item.key)).toBe(true);
  });

  it("M3: per-item buttons have distinct accessible names", () => {
    const upd = (patch: Record<string, unknown>): SyncAction => ({
      type: "update",
      entity: "character",
      id: "c-mara",
      name: "Mara",
      patch,
    });
    enqueue(upd({ personality: "Brave" }));
    enqueue(upd({ appearance: "Scarred" }));
    enqueue({ type: "create", entity: "character", role: "Mentor", name: "Iven" });
    render(<BibleSyncReviewQueue />);
    expect(screen.getByRole("button", { name: "Apply: Mara Voss — personality" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Apply: Mara Voss — appearance" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dismiss: Mara Voss — personality" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dismiss: Mara Voss — appearance" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add as Mentor: Iven" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dismiss: Iven" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Apply: Mara Voss — appearance" }));
    const mara = useBibleStore.getState().data.characters[0]!;
    expect(mara.appearance).toMatch(/Scarred/);
    expect(mara.personality ?? "").not.toMatch(/Brave/);
  });

  it("shows only the open project's items", () => {
    enqueue({ type: "other", reason: "world rule for p2" }, "p2");
    render(<BibleSyncReviewQueue />);
    expect(screen.getByText(/Nothing to review/)).toBeTruthy();
  });

  it("badge hides at zero", () => {
    const { container, rerender } = render(<ReviewCountBadge count={0} />);
    expect(container.textContent).toBe("");
    rerender(<ReviewCountBadge count={3} />);
    expect(screen.getByLabelText("3 Bible updates to review").textContent).toBe("3");
    // M2: label used by the left-sidebar badge button.
    expect(reviewCountLabel(1)).toBe("1 Story Bible item needs review");
    expect(reviewCountLabel(3)).toBe("3 Story Bible items need review");
  });
});

describe("HarvestChips", () => {
  it("adds a new name as Supporting and hides the chip", () => {
    render(
      <HarvestChips
        projectId="p1"
        candidates={[
          { name: "Tobias", kind: "character" },
          { name: "Rivermark", kind: "location" },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add Tobias to Bible as Supporting" }));
    const tob = useBibleStore.getState().data.characters.find((c) => c.name === "Tobias");
    expect(tob?.role).toBe("Supporting");
    expect(screen.queryByRole("button", { name: /Add Tobias/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Add Rivermark to Bible as a location" })).toBeTruthy();
    expect(useToastStore.getState().toasts[0]?.message).toMatch(/Tobias/);
  });

  it("M10: a fragment of a Bible name gets no chip (stale fragment chips disappear)", () => {
    const { container } = render(
      <HarvestChips projectId="p1" candidates={[{ name: "Mara", kind: "character" }]} />,
    );
    expect(screen.queryByRole("button", { name: /Add Mara/ })).toBeNull();
    expect(container.textContent).toBe("");
    expect(useBibleStore.getState().data.characters).toHaveLength(1);
  });

  it("a refused chip shows a note that clears after a few seconds or on new candidates", () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(
        <HarvestChips projectId="p1" candidates={[{ name: "Zed9", kind: "character" }]} />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Add Zed9 to Bible as Supporting" }));
      expect(screen.getByRole("status").textContent).toMatch(/doesn’t look like a name/);
      act(() => {
        vi.advanceTimersByTime(HARVEST_NOTICE_MS + 10);
      });
      expect(screen.queryByRole("status")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Add Zed9 to Bible as Supporting" }));
      expect(screen.getByRole("status")).toBeTruthy();
      rerender(
        <HarvestChips projectId="p1" candidates={[{ name: "Quill", kind: "character" }]} />,
      );
      expect(screen.queryByRole("status")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("hidden while the Story Bible is switched off", () => {
    useBibleStore.setState({ enabled: false });
    const { container } = render(
      <HarvestChips projectId="p1" candidates={[{ name: "Tobias", kind: "character" }]} />,
    );
    expect(container.textContent).toBe("");
    expect(screen.queryByRole("button", { name: /Add Tobias/ })).toBeNull();
  });

  it("hides names already in the Bible, and chips from another project", () => {
    const { container, rerender } = render(
      <HarvestChips projectId="p1" candidates={[{ name: "Ashfall", kind: "location" }]} />,
    );
    expect(container.textContent).toBe("");
    rerender(<HarvestChips projectId="p2" candidates={[{ name: "Tobias", kind: "character" }]} />);
    expect(container.textContent).toBe("");
  });
});
