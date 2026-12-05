/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Homepage } from "@/components/homepage/Homepage";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import { useShellStore } from "@/stores/shellStore";
import { useToastStore } from "@/stores/toastStore";

describe("Homepage EmptyState adoption", () => {
  beforeEach(() => {
    useProjectStore.setState({
      projects: [],
      documents: [],
      activeProjectId: null,
      activeDocumentId: null,
      hydrated: true,
      liveWordCount: 0,
      createProject: vi.fn(async () => ({
        id: "p1",
        name: "Untitled Project",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })),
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
      newProjectOpen: false,
    } as never);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows EmptyState with New project CTA when there are no projects", () => {
    render(<Homepage />);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByText("No projects yet")).toBeTruthy();
    expect(
      screen.getByText(/Start a blank project, or import a project \.zip or a manuscript/i),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "New" }),
    ).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Import" }).length).toBeGreaterThan(
      0,
    );
  });

  it("reads as a project desk without marketing feature cards", () => {
    render(<Homepage />);
    expect(screen.getByTestId("homepage-desk")).toBeTruthy();
    expect(screen.getByTestId("homepage-ai-status")).toBeTruthy();
    expect(screen.queryByText("Multi-book series")).toBeNull();
    expect(screen.queryByText(/Curated, developer-shipped tools/i)).toBeNull();
    expect(screen.queryByText(/Install Ollama, pick a model/i)).toBeNull();
  });

  it("New project asks for a name before createProject", async () => {
    const createProject = vi.fn(async (name?: string) => {
      useProjectStore.setState({ activeProjectId: "p1" } as never);
      return {
        id: "p1",
        name: name ?? "Untitled Project",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    });
    const openEditor = vi.fn();
    useProjectStore.setState({ createProject } as never);
    useShellStore.setState({ openEditor } as never);

    render(<Homepage />);
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    expect(createProject).not.toHaveBeenCalled();
    expect(openEditor).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Project name"), {
      target: { value: "QA Novel" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => {
      expect(createProject).toHaveBeenCalledWith("QA Novel");
    });
    expect(openEditor).toHaveBeenCalled();
  });

  it("does not show no-projects EmptyState when projects exist", () => {
    useProjectStore.setState({
      projects: [
        {
          id: "p1",
          name: "My Novel",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      projectCardMeta: () => ({ wordCount: 0, updatedLabel: "just now" }),
    } as never);

    render(<Homepage />);
    expect(screen.queryByText("No projects yet")).toBeNull();
    expect(screen.getByText("My Novel")).toBeTruthy();
    expect(screen.getByText("Projects")).toBeTruthy();
    expect(screen.queryByText("Multi-book series")).toBeNull();
  });

  it("opening a project that fails shows a message instead of doing nothing", async () => {
    useToastStore.setState({ toasts: [] });
    const openEditor = vi.fn();
    useShellStore.setState({ openEditor } as never);
    useProjectStore.setState({
      projects: [
        {
          id: "p1",
          name: "My Novel",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      projectCardMeta: () => ({ wordCount: 0, updatedLabel: "just now" }),
      openProject: vi.fn(async () => {
        throw new Error("Project not found");
      }),
    } as never);
    render(<Homepage />);
    fireEvent.click(screen.getByText("My Novel"));
    await waitFor(() => {
      expect(useToastStore.getState().toasts.map((t) => t.message).join(" ")).toMatch(
        /Couldn.t open “My Novel”: Project not found/,
      );
    });
    expect(openEditor).not.toHaveBeenCalled();
  });
});
