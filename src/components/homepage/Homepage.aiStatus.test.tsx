/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Homepage } from "@/components/homepage/Homepage";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

describe("Homepage AI status chip (cloud mode)", () => {
  beforeEach(() => {
    useProjectStore.setState({
      projects: [],
      documents: [],
      activeProjectId: null,
      activeDocumentId: null,
      hydrated: true,
      liveWordCount: 0,
    } as never);
    useSeriesStore.setState({
      seriesById: {},
      projectToSeriesId: {},
    } as never);
    useShellStore.setState({ openEditor: vi.fn() } as never);
    useOllamaStatusStore.setState({
      connected: false,
      checking: false,
      models: [],
      refresh: vi.fn(async () => undefined),
    } as never);
    useSettingsStore.setState({
      aiMode: "cloud",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows Checking… while cloud key presence is still unknown (not Offline)", () => {
    useCloudKeyStatusStore.setState({
      present: false,
      forProvider: null,
      byProvider: {},
      checking: false,
      refresh: vi.fn(async () => undefined),
    });
    render(<Homepage />);
    const chip = screen.getByTestId("homepage-ai-status");
    expect(chip.textContent).toContain("Checking…");
    expect(chip.textContent).not.toMatch(/Offline/i);
    expect(chip.textContent).not.toMatch(/no key/i);
  });

  it("shows Grok key ready when cloud key is present even if Ollama is down", () => {
    useCloudKeyStatusStore.setState({
      present: true,
      forProvider: "grok",
      byProvider: { grok: true },
      checking: false,
      refresh: vi.fn(async () => undefined),
    });
    render(<Homepage />);
    const chip = screen.getByTestId("homepage-ai-status");
    expect(chip.textContent).toContain("Grok key ready");
    expect(chip.textContent).not.toMatch(/Offline/i);
  });
});
