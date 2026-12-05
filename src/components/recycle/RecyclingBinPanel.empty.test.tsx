/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecyclingBinPanel } from "@/components/recycle/RecyclingBinPanel";
import { useRecycleStore } from "@/stores/recycleStore";

describe("RecyclingBinPanel EmptyState adoption", () => {
  beforeEach(() => {
    useRecycleStore.setState({
      panelOpen: true,
      filter: "all",
      rows: [],
      loading: false,
      refresh: vi.fn(async () => undefined),
      restoreRow: vi.fn(async () => undefined),
      emptyBin: vi.fn(async () => ({ attempted: 0, remaining: 0 })),
      setPanelOpen: (open: boolean) =>
        useRecycleStore.setState({ panelOpen: open }),
      setFilter: (filter: "all" | "project" | "document" | "image") =>
        useRecycleStore.setState({ filter }),
    } as never);
  });

  afterEach(() => {
    cleanup();
    useRecycleStore.setState({
      panelOpen: false,
      filter: "all",
      rows: [],
      loading: false,
    } as never);
    vi.restoreAllMocks();
  });

  it("shows EmptyState when the bin has no items (no destructive CTA)", () => {
    render(<RecyclingBinPanel />);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByText("Recycling Bin is empty")).toBeTruthy();
    expect(
      screen.getByText(/Soft-deleted projects, documents/i),
    ).toBeTruthy();
    // Empty-state must not offer a destructive primary action.
    expect(
      screen.queryByRole("button", { name: "Empty bin" }),
    ).toBeTruthy(); // footer still has Empty bin, disabled
    const emptyBin = screen.getByRole("button", { name: "Empty bin" });
    expect((emptyBin as HTMLButtonElement).disabled).toBe(true);
    // EmptyState itself has no extra action button besides footer/close/filters.
    expect(screen.queryByRole("button", { name: "New project" })).toBeNull();
  });

  it("shows filter EmptyState when rows exist but none match filter", () => {
    useRecycleStore.setState({
      rows: [
        {
          id: "t1",
          kind: "project",
          title: "Old draft",
          deletedAt: new Date().toISOString(),
          projectName: null,
        },
      ],
      filter: "image",
    } as never);

    render(<RecyclingBinPanel />);
    expect(screen.getByText("Nothing matches this filter")).toBeTruthy();
    expect(screen.getByText(/Try All/i)).toBeTruthy();
    expect(screen.queryByText("Recycling Bin is empty")).toBeNull();
  });

  it("does not show empty EmptyState when visible rows exist", () => {
    useRecycleStore.setState({
      rows: [
        {
          id: "t1",
          kind: "document",
          title: "Chapter 1",
          deletedAt: new Date().toISOString(),
          projectName: "Novel",
        },
      ],
      filter: "all",
    } as never);

    render(<RecyclingBinPanel />);
    expect(screen.queryByText("Recycling Bin is empty")).toBeNull();
    expect(screen.getByText("Chapter 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Documents" }));
    expect(screen.getByText("Chapter 1")).toBeTruthy();
  });
});
