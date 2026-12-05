/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsModal } from "@/components/settings/SettingsModal";

const takeBackup = vi.fn(async (_opts: { force: boolean; reason: string }) => ({
  written: 1,
  skipped: 0,
  warnings: [] as string[],
  lastTakenAt: null as string | null,
  totalBytes: 1,
}));

vi.mock("@/domain/backup/client", () => ({
  takeBackup: (opts: { force: boolean; reason: string }) => takeBackup(opts),
}));
import { createEmptySeries } from "@/domain/series/types";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import { useSettingsStore } from "@/stores/settingsStore";

describe("SettingsModal Data tab", () => {
  beforeEach(() => {
    useSettingsStore.setState({ open: true, tab: "data" });
    useProjectStore.setState({
      activeProjectId: "p1",
      projects: [
        {
          id: "p1",
          name: "Book One",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    } as never);
    const series = createEmptySeries("My Series", {
      id: "s1",
      memberProjectIds: ["p1"],
    });
    useSeriesStore.setState({
      seriesById: { s1: series },
      projectToSeriesId: { p1: "s1" },
    } as never);
  });

  afterEach(() => {
    cleanup();
    useSettingsStore.setState({ open: false, tab: "appearance" });
  });

  it("renders Data tab without maximum update depth (React #185)", () => {
    expect(() => render(<SettingsModal />)).not.toThrow();
    expect(screen.getByText(/Export the open project's chapters/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Backup now/i })).toBeTruthy();
    expect(screen.getByLabelText(/Series to export/i)).toBeTruthy();
  });

  it("Backup now uses the same backup as the Backups tab", async () => {
    render(<SettingsModal />);
    fireEvent.click(screen.getByRole("button", { name: /Backup now/i }));
    await vi.waitFor(() => expect(takeBackup).toHaveBeenCalled());
    expect(takeBackup).toHaveBeenCalledWith({ force: true, reason: "manual" });
  });

  it("renders when series list is empty", () => {
    useSeriesStore.setState({
      seriesById: {},
      projectToSeriesId: {},
    } as never);
    useProjectStore.setState({ activeProjectId: null } as never);

    expect(() => render(<SettingsModal />)).not.toThrow();
    expect(screen.getByText(/No series yet/i)).toBeTruthy();
  });
});
