/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RightSidebar } from "@/components/sidebar-right/RightSidebar";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

describe("RightSidebar History empty + first-run offline nudge", () => {
  beforeEach(() => {
    useHistoryStore.setState({ cards: [], activeAbort: null });
    useShellStore.setState({
      rightSidebarTab: "history",
      toggleFocusMode: vi.fn(),
      toggleRightSidebar: vi.fn(),
      setRightSidebarTab: vi.fn(),
    } as never);
    useSettingsStore.setState({
      aiMode: "local",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useOllamaStatusStore.setState({
      connected: false,
      models: [],
    } as never);
    useCloudKeyStatusStore.setState({ present: false } as never);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows the history inbox when local AI is offline, without a second setup card", () => {
    render(<RightSidebar />);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByText("No AI results yet")).toBeTruthy();
    expect(screen.getByText(/Local AI is off/)).toBeTruthy();
    expect(screen.queryByText(/install Ollama/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Settings · AI" })).toBeNull();
  });

  it("shows the configured model, not the first name Ollama listed", () => {
    useSettingsStore.setState({
      aiMode: "local",
      ollamaModel: "gemma4:12b",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useOllamaStatusStore.setState({
      connected: true,
      models: ["gemma3:12b", "gemma4:12b"],
    } as never);
    render(<RightSidebar />);
    expect(screen.getByText("Model: gemma4:12b")).toBeTruthy();
    expect(screen.queryByText("Model: gemma3:12b")).toBeNull();
  });

  it("omits offline nudge when Ollama is connected (ready empty)", () => {
    useOllamaStatusStore.setState({
      connected: true,
      models: ["llama3.2"],
    } as never);
    render(<RightSidebar />);
    expect(screen.getByText("No AI results yet")).toBeTruthy();
    expect(screen.queryByText(/Local AI is off/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Settings · AI" })).toBeNull();
    expect(screen.queryByText(/install Ollama/i)).toBeNull();
  });

  it("does not spam offline nudge when hybrid cloud is ready", () => {
    useSettingsStore.setState({
      aiMode: "hybrid",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useOllamaStatusStore.setState({
      connected: false,
      models: [],
    } as never);
    useCloudKeyStatusStore.setState({ present: true } as never);
    render(<RightSidebar />);
    expect(screen.getByText("No AI results yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Settings · AI" })).toBeNull();
    expect(
      screen.queryByText("Connect AI to get started"),
    ).toBeNull();
  });

  it("does not spam offline nudge when cloud mode has a key", () => {
    useSettingsStore.setState({
      aiMode: "cloud",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useCloudKeyStatusStore.setState({ present: true } as never);
    render(<RightSidebar />);
    expect(screen.getByText("No AI results yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Settings · AI" })).toBeNull();
  });

  it("cloud offline (no key) shows key nudge, not Ollama install", () => {
    useSettingsStore.setState({
      aiMode: "cloud",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useCloudKeyStatusStore.setState({ present: false } as never);
    render(<RightSidebar />);
    expect(screen.getByText("No AI results yet")).toBeTruthy();
    expect(screen.queryByText(/API key/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Settings · AI" })).toBeNull();
  });

  it("hybrid both offline still uses the history inbox", () => {
    useSettingsStore.setState({
      aiMode: "hybrid",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useOllamaStatusStore.setState({ connected: false, models: [] } as never);
    useCloudKeyStatusStore.setState({ present: false } as never);
    render(<RightSidebar />);
    expect(screen.getByText("No AI results yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Settings · AI" })).toBeNull();
  });

  it("local with a cloud key still uses the history inbox", () => {
    useSettingsStore.setState({
      aiMode: "local",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useOllamaStatusStore.setState({ connected: false, models: [] } as never);
    useCloudKeyStatusStore.setState({ present: true } as never);
    render(<RightSidebar />);
    expect(screen.getByText("No AI results yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Settings · AI" })).toBeNull();
  });

  it("shows Keepers EmptyState when filter has no keepers", () => {
    const id = useHistoryStore.getState().addPending({
      projectId: "p1",
      tool: "brainstorm",
      label: "Brainstorm",
      promptSummary: "ideas",
    });
    useHistoryStore.getState().completeCard(id, "an idea");

    render(<RightSidebar />);
    fireEvent.click(screen.getByRole("button", { name: /Keepers/i }));
    expect(screen.getByText("No Keepers yet")).toBeTruthy();
    expect(screen.getByText(/tap Keep on cards you like/i)).toBeTruthy();
  });

  it("does not show empty-history offline nudge when cards exist", () => {
    const id = useHistoryStore.getState().addPending({
      projectId: "p1",
      tool: "write",
      label: "Write",
      promptSummary: "draft",
    });
    useHistoryStore.getState().completeCard(id, "hello");
    useOllamaStatusStore.setState({ connected: false, models: [] } as never);

    render(<RightSidebar />);
    expect(
      screen.queryByText("Connect local AI to get started"),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Settings · AI" })).toBeNull();
  });

  it("live-pass 6648a8a: another project's pinned keeper is not shown (empty state instead)", () => {
    useProjectStore.setState({ activeProjectId: "lanterns" } as never);
    useHistoryStore.setState({
      cards: [
        {
          id: "k-other",
          projectId: "vortex",
          tool: "brainstorm",
          label: "Brainstorm • Plot Points",
          promptSummary: "",
          content: "Plot beat: rival engineer sabotages the prototype",
          status: "complete",
          chiclets: [],
          removedChicletIds: [],
          createdAt: new Date().toISOString(),
          thumbs: "up",
          pinned: true,
        },
      ],
      activeAbort: null,
    } as never);
    render(<RightSidebar />);
    expect(screen.queryByText(/rival engineer/)).toBeNull();
    expect(screen.getByText("No AI results yet")).toBeTruthy();
    useProjectStore.setState({ activeProjectId: null } as never);
  });
});
