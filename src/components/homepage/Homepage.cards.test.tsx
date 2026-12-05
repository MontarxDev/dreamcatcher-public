/** @vitest-environment happy-dom */
/**
 * Design #8: Home cards carry a labelled Series chip, an excerpt of the
 * manuscript (or an honest "No text yet"), and readable (non-faded) controls.
 */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Homepage } from "@/components/homepage/Homepage";
import { projectsApi } from "@/domain/projects/api";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import { useShellStore } from "@/stores/shellStore";

const iso = new Date().toISOString();
const PROJECTS = [
  { id: "p1", name: "Ember Coast", createdAt: iso, updatedAt: iso, wordCount: 1200 },
  { id: "p2", name: "Blank Slate", createdAt: iso, updatedAt: iso, wordCount: 0 },
];

function docs(body: string) {
  return [
    {
      id: "d",
      projectId: "x",
      title: "Ch 1",
      kind: "document",
      body,
      sortOrder: 0,
      createdAt: iso,
      updatedAt: iso,
    },
  ];
}

beforeEach(() => {
  useProjectStore.setState({
    projects: PROJECTS,
    documents: [],
    activeProjectId: null,
    hydrated: true,
    projectCardMeta: (p: { wordCount: number }) => ({ wordCount: p.wordCount, updatedLabel: "just now" }),
  } as never);
  useSeriesStore.setState({
    seriesById: { s1: { id: "s1", name: "Tidewater Saga", memberProjectIds: ["p1"] } },
    projectToSeriesId: { p1: "s1" },
  } as never);
  useOllamaStatusStore.setState({ connected: false, models: [], refresh: vi.fn(async () => undefined) } as never);
  useShellStore.setState({ openEditor: vi.fn() } as never);
  vi.spyOn(projectsApi, "listDocuments").mockImplementation(async (id: string) =>
    id === "p1" ? docs("<p>The tide went out early that morning &amp; never really came back.</p>") : [],
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Home project cards (design #8)", () => {
  it("shows the series as a labelled chip with an accessible 'Series:' prefix", () => {
    render(<Homepage />);
    const chip = screen.getAllByTestId("project-card-series-chip")[0];
    expect(chip.textContent).toContain("Tidewater Saga");
    expect(chip.textContent).toContain("Series:");
    expect(chip.getAttribute("title")).toBe("Series: Tidewater Saga");
    // Standalone project gets no chip.
    const blank = screen.getByText("Blank Slate").closest("[data-testid=project-card]") as HTMLElement;
    expect(within(blank).queryByTestId("project-card-series-chip")).toBeNull();
  });

  it("shows an excerpt of the first chapter", async () => {
    render(<Homepage />);
    await waitFor(() => expect(screen.getByTestId("project-card-excerpt")).toBeTruthy());
    expect(screen.getByTestId("project-card-excerpt").textContent).toBe(
      "The tide went out early that morning & never really came back.",
    );
  });

  it("says 'No text yet' for an empty project instead of inventing a blurb", async () => {
    render(<Homepage />);
    const blank = screen.getByText("Blank Slate").closest("[data-testid=project-card]") as HTMLElement;
    await waitFor(() => expect(within(blank).getByTestId("project-card-excerpt-empty")).toBeTruthy());
    expect(within(blank).getByTestId("project-card-excerpt-empty").textContent).toBe("No text yet");
  });

  it("a failed excerpt read leaves the card usable (no excerpt, no error)", async () => {
    vi.spyOn(projectsApi, "listDocuments").mockRejectedValue(new Error("db busy"));
    render(<Homepage />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId("project-card-excerpt")).toBeNull();
    expect(screen.getByText("Ember Coast")).toBeTruthy();
  });

  it("Series button is a labelled control with an icon, and Delete uses the full-ink colour", () => {
    render(<Homepage />);
    const series = screen.getByRole("button", { name: "Set series for Ember Coast" });
    expect(series.textContent).toContain("Series");
    expect(series.querySelector("svg")).toBeTruthy();
    const del = screen.getByRole("button", { name: "Delete Ember Coast" });
    expect(del.className).toContain("text-[var(--dc-ink)]");
    expect(del.className).not.toContain("opacity-80");
    expect(del.getAttribute("title")).toBe("Move to Recycling Bin");
  });

  it("reads each project's documents once (no re-read on unrelated re-render)", async () => {
    const spy = vi.spyOn(projectsApi, "listDocuments");
    const { rerender } = render(<Homepage />);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    rerender(<Homepage />);
    await new Promise((r) => setTimeout(r, 20));
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("a list change mid-load does not strand a project without its excerpt", async () => {
    let release: () => void = () => {};
    vi.spyOn(projectsApi, "listDocuments").mockImplementation(async (id: string) => {
      if (id === "p1") await new Promise<void>((r) => { release = r; });
      return id === "p1" ? docs("<p>Late but present.</p>") : [];
    });
    render(<Homepage />);
    // Add a project while p1's read is still in flight, which cancels that run.
    const extra = { id: "p3", name: "Third", createdAt: iso, updatedAt: iso, wordCount: 0 };
    await import("@testing-library/react").then(({ act }) =>
      act(async () => {
        useProjectStore.setState({ projects: [...PROJECTS, extra] } as never);
      }),
    );
    release();
    await waitFor(() => {
      const cards = screen.getAllByTestId("project-card");
      const p1 = cards.find((c) => c.textContent?.includes("Ember Coast"))!;
      expect(within(p1).getByTestId("project-card-excerpt").textContent).toBe("Late but present.");
    });
  });
});

describe("Home layout (audit F04)", () => {
  it("always has one <h1> (screen-reader-only when the empty state owns the page)", () => {
    useProjectStore.setState({ projects: [] } as never);
    render(<Homepage />);
    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeTruthy();
  });

  it("New and Import sit in the content header with the file-type hint, not in the window header", () => {
    render(<Homepage />);
    const header = screen.getByRole("banner");
    expect(within(header).queryByRole("button", { name: "New" })).toBeNull();
    expect(within(header).queryByRole("button", { name: "Import" })).toBeNull();
    const main = screen.getByRole("main");
    expect(within(main).getByRole("button", { name: "New" })).toBeTruthy();
    const imp = within(main).getByRole("button", { name: "Import" });
    expect(document.getElementById(imp.getAttribute("aria-describedby")!)?.textContent).toMatch(/\.docx/);
  });

  it("cards fill the container in an auto-fill grid and say when they were edited", () => {
    render(<Homepage />);
    const card = screen.getAllByTestId("project-card")[0]!;
    expect(card.className).toContain("w-full");
    expect(card.parentElement!.className).toContain("grid-cols-[repeat(auto-fill");
    expect(card.textContent).toContain("Edited just now");
  });
});
