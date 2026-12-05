/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiStatusPill } from "@/components/shell/AiStatusPill";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

describe("AiStatusPill", () => {
  beforeEach(() => {
    useSettingsStore.setState({
      aiMode: "cloud",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useOllamaStatusStore.setState({
      connected: false,
      checking: false,
      error: undefined,
      refresh: vi.fn(),
    } as never);
    useCloudKeyStatusStore.setState({
      present: true,
      forProvider: "grok",
      byProvider: { grok: true },
      checking: false,
      refresh: vi.fn(async () => undefined),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders pill text from connection chrome", () => {
    render(<AiStatusPill data-testid="ai-status-pill" />);
    expect(screen.getByTestId("ai-status-pill").textContent).toContain(
      "Grok key ready",
    );
  });

  it("opens AI settings on click", () => {
    const openTo = vi.fn();
    useSettingsStore.setState({ openTo } as never);
    render(<AiStatusPill data-testid="ai-status-pill" />);
    screen.getByTestId("ai-status-pill").click();
    expect(openTo).toHaveBeenCalledWith("ai");
  });
});
