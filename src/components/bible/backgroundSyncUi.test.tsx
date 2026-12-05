/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/bible/api", () => ({
  bibleApi: { saveStoryBible: vi.fn(async () => undefined), getStoryBible: vi.fn(), parse: vi.fn() },
}));
const engine = vi.hoisted(() => ({
  scanNow: vi.fn(),
  recheckAll: vi.fn(async () => 6),
  pause: vi.fn(async () => undefined),
  resume: vi.fn(async () => undefined),
  allowAi: vi.fn(async () => undefined),
  estimate: vi.fn(async () => ({ parts: 6, estInTokens: 9_000, maxOutTokens: 4_800, callsLeftToday: 26, hidden: 1, model: "grok-3-mini" as string | null })),
}));
vi.mock("@/domain/bibleScan/engine", () => ({
  bibleScanEngine: { scanNow: engine.scanNow, recheckAll: engine.recheckAll, pause: engine.pause, resume: engine.resume, allowAi: engine.allowAi },
  estimateRecheckAll: engine.estimate,
}));

import { BackgroundSyncPanel } from "@/components/bible/BackgroundSyncPanel";
import { BibleScanChip } from "@/components/shell/BibleScanChip";
import { BackgroundBibleSyncSettings } from "@/components/settings/BackgroundBibleSyncSettings";
import { applySafeCreates } from "@/domain/bibleSync/applyPolicy";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { INITIAL_SCAN_STATUS, useBibleScanStore } from "@/stores/bibleScanStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useConfirmStore } from "@/stores/confirmStore";
import { useSettingsStore, BACKGROUND_BIBLE_DEFAULTS } from "@/stores/settingsStore";

const idle = {
  ...INITIAL_SCAN_STATUS,
  projectId: "p1",
  state: "idle" as const,
  counts: { chapters: 5, hidden: 1, empty: 0, upToDate: 3, localOnly: 1, waiting: 0, failed: 0, aiOwedParts: 1 },
  chapters: [
    { docId: "a", title: "Chapter 1", kind: "ai" as const, parts: 1, aiModel: "grok-3-mini" },
    { docId: "b", title: "Chapter 2", kind: "local" as const, parts: 2, reason: "offline" },
    { docId: "h", title: "Secret", kind: "hidden" as const, parts: 0 },
  ],
  today: { day: "2026-09-25", aiCalls: 4, cap: 30, estIn: 3_200, estOut: 180, autoCreates: 2, autoCap: 20 },
};

beforeEach(() => {
  useBibleScanStore.setState({ ...idle, panelOpen: false });
  useSettingsStore.setState({ ...BACKGROUND_BIBLE_DEFAULTS });
  useBibleStore.setState({ projectId: "p1", enabled: true, hydrated: true, modalOpen: false, data: emptyStoryBibleData() });
  useConfirmStore.setState({ request: null });
  vi.clearAllMocks();
});
afterEach(() => cleanup());

describe("editor chip", () => {
  it("shows honest counts and opens the Background sync panel", () => {
    render(<BibleScanChip />);
    const chip = screen.getByTestId("bible-scan-chip");
    expect(chip.textContent).toBe("Bible ✓ 3/4 chapters");
    expect(chip.getAttribute("title")).toContain("1 hidden from AI (skipped)");
    fireEvent.click(chip);
    expect(useBibleStore.getState().modalOpen).toBe(true);
    expect(useBibleScanStore.getState().panelOpen).toBe(true);
  });

  it("is hidden when the engine is off", () => {
    useBibleScanStore.setState({ state: "off" });
    render(<BibleScanChip />);
    expect(screen.queryByTestId("bible-scan-chip")).toBeNull();
  });

  it("wording follows the status", () => {
    render(<BibleScanChip />);
    act(() => useBibleScanStore.setState({ aiReason: "budget", today: { ...idle.today, aiCalls: 30 } }));
    expect(screen.getByTestId("bible-scan-chip").textContent).toBe("Bible · AI paused: daily limit reached (30 of 30) · resumes tomorrow");
    act(() => useBibleScanStore.setState({ aiReason: "queue_full", reviewPending: 50 }));
    expect(screen.getByTestId("bible-scan-chip").textContent).toBe("Bible · paused: 50 items waiting in Review");
    act(() => useBibleScanStore.setState({ state: "paused" }));
    expect(screen.getByTestId("bible-scan-chip").textContent).toBe("Bible · paused by you");
  });
});

describe("Background sync panel", () => {
  it("today line, per-chapter list and controls", async () => {
    render(<BackgroundSyncPanel />);
    expect(screen.getByTestId("bg-sync-today").textContent).toContain(
      "AI checks today: 4 of 30 · ~3.2k tokens sent, ~180 received (estimated from text length; your provider's bill may differ)",
    );
    expect(screen.getByTestId("bg-sync-auto-creates").textContent).toBe(
      "New cards added automatically today: 2 of 20. After that, new names go to Review.",
    );
    const list = screen.getByTestId("bg-sync-chapters").textContent!;
    expect(list).toContain("Checked locally · AI check pending (AI offline) · 2 parts");
    expect(list).toContain("Hidden from AI · skipped");
    fireEvent.click(screen.getByTestId("bg-sync-pause"));
    expect(engine.pause).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("bg-sync-scan-now"));
    expect(engine.scanNow).toHaveBeenCalled();
  });

  it("Re-check all asks first, with the estimate; cancel does nothing", async () => {
    render(<BackgroundSyncPanel />);
    fireEvent.click(screen.getByTestId("bg-sync-recheck"));
    await waitFor(() => expect(useConfirmStore.getState().request).not.toBeNull());
    const req = useConfirmStore.getState().request!;
    expect(req.description).toContain("6 parts will be asked again");
    expect(req.description).toContain("grok-3-mini");
    expect(req.description).toContain("~9.0k tokens sent and at most ~4.8k received (estimated from text length");
    expect(req.description).toContain("26 of 30 AI checks left today, enough for all of them.");
    expect(req.description).toContain("1 chapter hidden from AI stays skipped");
    act(() => useConfirmStore.getState().respond(false));
    await waitFor(() => expect(useConfirmStore.getState().request).toBeNull());
    expect(engine.recheckAll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("bg-sync-recheck"));
    await waitFor(() => expect(useConfirmStore.getState().request).not.toBeNull());
    await act(async () => useConfirmStore.getState().respond(true));
    await waitFor(() => expect(engine.recheckAll).toHaveBeenCalledTimes(1));
  });

  it("Re-check all over today's limit says it continues on the next days", async () => {
    engine.estimate.mockResolvedValueOnce({ parts: 60, estInTokens: 90_000, maxOutTokens: 48_000, callsLeftToday: 26, hidden: 0, model: null });
    render(<BackgroundSyncPanel />);
    fireEvent.click(screen.getByTestId("bg-sync-recheck"));
    await waitFor(() => expect(useConfirmStore.getState().request).not.toBeNull());
    expect(useConfirmStore.getState().request!.description).toContain(
      "26 of 30 AI checks left today; the other 34 parts continue over the next 2 days (about 3 days in total).",
    );
    act(() => useConfirmStore.getState().respond(false));
  });

  it("Undo batch moves unedited background cards to the Recycling Bin", async () => {
    const r = applySafeCreates(
      emptyStoryBibleData(),
      [
        { type: "create", entity: "character", role: "Supporting", name: "Tobias Crane" },
        { type: "create", entity: "faction", name: "Iron Guild" },
      ],
      { origin: { via: "background", documentId: "d1", batchId: "b1", at: "2026-09-25T10:00:00.000Z" } },
    );
    useBibleStore.setState({ data: r.data });
    render(<BackgroundSyncPanel />);
    expect(screen.getByTestId("bg-sync-batch").textContent).toContain("Added by background sync (2)");
    fireEvent.click(screen.getByTestId("bg-sync-undo"));
    await waitFor(() => expect(useConfirmStore.getState().request).not.toBeNull());
    await act(async () => useConfirmStore.getState().respond(true));
    await waitFor(() => expect(useBibleStore.getState().data.characters).toHaveLength(0));
    expect(useBibleStore.getState().data.factions).toHaveLength(0);
    expect(useBibleStore.getState().data.trash).toHaveLength(2);
  });

  it("auto-create limit 0 is explained, never shown as 'N/0'", () => {
    useBibleScanStore.setState({ today: { ...idle.today, autoCreates: 4, autoCap: 0 } });
    render(<BackgroundSyncPanel />);
    const line = screen.getByTestId("bg-sync-auto-creates").textContent!;
    expect(line).toBe("Adding new cards automatically is off (limit 0 in Settings; 4 added earlier today). New names go to Review.");
    expect(line).not.toMatch(/4\/0/);
  });

  it("the auto-create cap shown is the Settings value (20 by default)", () => {
    useBibleScanStore.setState({ today: { ...idle.today, autoCreates: 4, autoCap: BACKGROUND_BIBLE_DEFAULTS.backgroundBibleDailyAutoCreates } });
    render(<BackgroundSyncPanel />);
    expect(screen.getByTestId("bg-sync-auto-creates").textContent).toContain("4 of 20");
  });

  it("AI pause line is not repetitive; after repeated errors there is a Resume AI checks button", () => {
    useBibleScanStore.setState({ aiReason: "offline" });
    const { unmount } = render(<BackgroundSyncPanel />);
    expect(screen.getByTestId("bg-sync-ai-reason").textContent).toBe("AI checks paused: AI offline. New names are still checked locally.");
    expect(screen.queryByTestId("bg-sync-resume-ai")).toBeNull();
    unmount();
    useBibleScanStore.setState({ aiReason: "breaker" });
    render(<BackgroundSyncPanel />);
    fireEvent.click(screen.getByTestId("bg-sync-resume-ai"));
    expect(engine.resume).toHaveBeenCalled();
  });

  it("compact (Review open): one status row with Pause and Show details; no long lists", () => {
    const onExpand = vi.fn();
    render(<BackgroundSyncPanel compact onExpand={onExpand} />);
    expect(screen.getByTestId("bg-sync-status").textContent).toBe("Bible ✓ 3/4 chapters");
    expect(screen.getByTestId("bg-sync-pause")).toBeTruthy();
    expect(screen.queryByTestId("bg-sync-chapters")).toBeNull();
    expect(screen.queryByTestId("bg-sync-today")).toBeNull();
    fireEvent.click(screen.getByTestId("bg-sync-details"));
    expect(onExpand).toHaveBeenCalled();
  });

  it("off: points to Settings instead of controls", () => {
    useSettingsStore.setState({ backgroundBibleScan: "off" });
    render(<BackgroundSyncPanel />);
    expect(screen.getByTestId("bg-sync-off").textContent).toContain("Background sync is off");
    expect(screen.queryByTestId("bg-sync-recheck")).toBeNull();
  });
});

describe("Settings: auto-create limit", () => {
  it("explains what 0 means", () => {
    const { rerender } = render(<BackgroundBibleSyncSettings showOllama={false} />);
    expect(screen.getByTestId("settings-bg-bible-creates-hint").textContent).toContain("0 sends every new name to Review");
    act(() => useSettingsStore.setState({ backgroundBibleDailyAutoCreates: 0 }));
    rerender(<BackgroundBibleSyncSettings showOllama={false} />);
    expect(screen.getByTestId("settings-bg-bible-creates-hint").textContent).toBe(
      "0 = never add cards automatically; every new name goes to Review.",
    );
  });
});

describe("import hold", () => {
  it("shows 'Allow AI checks' and releases the hold", () => {
    useBibleScanStore.setState({ ...idle, aiReason: "import_hold" });
    render(<BackgroundSyncPanel />);
    expect(screen.getByTestId("bg-sync-ai-reason").textContent).toMatch(/waiting for your OK/);
    fireEvent.click(screen.getByTestId("bg-sync-allow-ai"));
    expect(engine.allowAi).toHaveBeenCalledTimes(1);
  });
});
