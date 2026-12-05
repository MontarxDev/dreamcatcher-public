/**
 * Live test (Lanterns of Port Ashen): the Bible modal switch said "Use in ALL
 * generations — AI tools can read these notes", but it is the per-project
 * Story Bible on/off switch, which also stops quiet and manual chapter
 * updates. Every surface now says exactly what on / off does.
 */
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
vi.mock("@/ai/canUseAi", async (orig) => ({
  ...(await orig<typeof import("@/ai/canUseAi")>()),
  canUseAi: () => true,
  useCanUseAi: () => true,
}));
const singleFlight = vi.fn();
vi.mock("@/domain/bibleSync/idleChapterSync", () => ({
  runChapterBibleSyncSingleFlight: (...a: unknown[]) => singleFlight(...a),
  isManualBibleSyncInFlight: () => false,
  subscribeBibleSyncInFlight: () => () => undefined,
}));

import { BibleModal } from "@/components/bible/BibleModal";
import { UpdateBibleFromChapterButton } from "@/components/bibleSync/UpdateBibleFromChapterButton";
import { LeftSidebar } from "@/components/sidebar-left/LeftSidebar";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { useProjectStore } from "@/stores/projectStore";

beforeEach(() => {
  localStorage.clear();
  singleFlight.mockReset();
  useBibleStore.setState({
    projectId: "p1",
    hydrated: true,
    enabled: true,
    data: emptyStoryBibleData(),
    modalOpen: false,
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

describe("Bible modal on/off switch", () => {
  it("is named for what it is and says on also means chapter updates", () => {
    useBibleStore.setState({ modalOpen: true });
    render(<BibleModal />);
    const sw = screen.getByRole("switch", { name: "Story Bible on for this project" });
    expect(sw.getAttribute("aria-checked")).toBe("true");
    const desc = document.getElementById(sw.getAttribute("aria-describedby") ?? "");
    expect(desc?.textContent).toMatch(/AI tools read these notes/);
    expect(desc?.textContent).toMatch(/chapter updates/i);
    expect(screen.queryByText(/Use in ALL generations/)).toBeNull();
  });

  it("when off, says AI doesn't read it and chapter updates won't change it", () => {
    useBibleStore.setState({ modalOpen: true, enabled: false });
    render(<BibleModal />);
    const sw = screen.getByRole("switch", { name: "Story Bible on for this project" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    const desc = document.getElementById(sw.getAttribute("aria-describedby") ?? "");
    expect(desc?.textContent).toMatch(/AI tools don.t read these notes/);
    expect(desc?.textContent).toMatch(/quiet or manual/);
    expect(desc?.textContent).toMatch(/won.t change/);
  });
});

describe("Left sidebar Story Bible switch", () => {
  it("has a tooltip saying what on/off does", () => {
    render(<LeftSidebar />);
    const sw = screen.getByRole("switch", { name: "Story Bible on for this project" });
    expect(sw.getAttribute("title")).toMatch(/AI tools read these notes/);
    act(() => useBibleStore.setState({ enabled: false }));
    expect(
      screen.getByRole("switch", { name: "Story Bible on for this project" }).getAttribute("title"),
    ).toMatch(/won.t change/);
  });
});

describe("Update Bible from this chapter — Bible off", () => {
  it("explains why and offers to turn the Bible on; never runs a sync while off", async () => {
    useBibleStore.setState({ enabled: false });
    render(<UpdateBibleFromChapterButton />);
    const btn = screen.getByRole("button", { name: /Update Bible from this chapter/ });
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    expect(btn.getAttribute("title")).toMatch(
      /Story Bible is off for this project.*chapter updates won.t change it/,
    );
    fireEvent.click(btn);
    await Promise.resolve();
    expect(singleFlight).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Turn on Story Bible" }));
    await waitFor(() => expect(useBibleStore.getState().enabled).toBe(true));
    expect(singleFlight).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Turn on Story Bible" })).toBeNull();
  });
});
