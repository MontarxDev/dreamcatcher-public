/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Homepage } from "@/components/homepage/Homepage";
import { SeriesAssignDialog } from "@/components/series/SeriesAssignDialog";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import { useShellStore } from "@/stores/shellStore";

describe("Series assign flow (DW-001 / DW-002)", () => {
  beforeEach(() => {
    useProjectStore.setState({
      projects: [
        {
          id: "p1",
          name: "My Novel",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      documents: [],
      activeProjectId: "p1",
      activeDocumentId: null,
      hydrated: true,
      liveWordCount: 0,
      projectCardMeta: () => ({ wordCount: 12, updatedLabel: "just now" }),
      createProject: vi.fn(),
      openProject: vi.fn(),
      deleteProject: vi.fn(),
    } as never);
    useSeriesStore.setState({
      seriesById: {},
      projectToSeriesId: {},
    } as never);
    useOllamaStatusStore.setState({
      connected: false,
      models: [],
      refresh: vi.fn(async () => undefined),
    } as never);
    useShellStore.setState({
      openEditor: vi.fn(),
    } as never);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("homepage Series control opens the shared assign dialog", () => {
    render(<Homepage />);
    fireEvent.click(
      screen.getByRole("button", { name: "Set series for My Novel" }),
    );
    expect(
      screen.getByRole("dialog", { name: /Series for My Novel/i }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Series name")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Create or join" }),
    ).toBeTruthy();
  });

  it("create-by-name updates series store and shows feedback", () => {
    render(
      <SeriesAssignDialog
        open
        onClose={() => {}}
        projectId="p1"
        projectName="My Novel"
      />,
    );
    fireEvent.change(screen.getByLabelText("Series name"), {
      target: { value: "Night Cycle" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create or join" }));
    expect(screen.getByRole("status").textContent).toMatch(
      /Created series “Night Cycle”/,
    );
    const series = useSeriesStore.getState().getSeriesForProject("p1");
    expect(series?.name).toBe("Night Cycle");
  });
});
