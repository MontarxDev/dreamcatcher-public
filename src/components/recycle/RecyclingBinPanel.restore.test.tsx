/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecyclingBinPanel } from "@/components/recycle/RecyclingBinPanel";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useRecycleStore } from "@/stores/recycleStore";
import { useToastStore } from "@/stores/toastStore";

const row = {
  id: "document:d1",
  kind: "document" as const,
  title: "Chapter 3",
  deletedAt: new Date().toISOString(),
  refId: "d1",
  projectId: "p1",
  projectName: "Book",
};

describe("Recycling bin restore feedback", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    delete (globalThis as { __DC_FORCE_MOTION__?: boolean }).__DC_FORCE_MOTION__;
    useRecycleStore.setState({ panelOpen: false, rows: [] } as never);
    useToastStore.setState({ toasts: [] });
  });

  it("slides the row out, then toasts Reveal — and never offers Delete forever", async () => {
    vi.useFakeTimers();
    (globalThis as { __DC_FORCE_MOTION__?: boolean }).__DC_FORCE_MOTION__ = true;
    const restoreRow = vi.fn(async () => undefined);
    useRecycleStore.setState({
      panelOpen: true,
      filter: "all",
      loading: false,
      rows: [row],
      localTrash: [],
      refresh: vi.fn(async () => undefined),
      restoreRow,
      emptyBin: vi.fn(async () => ({ attempted: 0, remaining: 0 })),
    } as never);
    render(<RecyclingBinPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Restore/ }));
    expect(document.querySelector(".dc-row-leave")).toBeTruthy();
    expect(restoreRow).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(restoreRow).toHaveBeenCalledTimes(1);
    const toasts = useToastStore.getState().toasts;
    const toast = toasts[toasts.length - 1];
    expect(toast?.message).toBe("Restored “Chapter 3” to Chapters");
    expect(toast?.action?.label).toBe("Reveal");
    expect(screen.queryByRole("button", { name: /Delete forever/i })).toBeNull();
  });

  it("Empty bin confirm names the item count", async () => {
    useRecycleStore.setState({
      panelOpen: true,
      filter: "all",
      loading: false,
      rows: [row, { ...row, id: "document:d2", refId: "d2", title: "Chapter 4" }],
      localTrash: [],
      refresh: vi.fn(async () => undefined),
      restoreRow: vi.fn(async () => undefined),
      emptyBin: vi.fn(async () => ({ attempted: 2, remaining: 0 })),
    } as never);
    render(
      <>
        <RecyclingBinPanel />
        <ConfirmDialog />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Empty bin" }));
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(screen.getByText("Permanently remove 2 items?")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Empty bin" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Delete forever/i })).toBeNull();
  });
});
