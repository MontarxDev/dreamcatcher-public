/** @vitest-environment happy-dom */
/**
 * The cleanup offer has to say where the chapter text is going before the
 * writer agrees. Local mode names Ollama on this computer. Cloud mode names xAI.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FirstTimeCleanupModal } from "@/components/cleanup/FirstTimeCleanupModal";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

afterEach(() => {
  cleanup();
  useFirstTimeCleanupStore.getState().reset();
});

function offer() {
  useFirstTimeCleanupStore.setState({
    phase: "offer",
    projectId: "p1",
    entries: [],
    progressIndex: 0,
    progressTotal: 0,
  });
  render(<FirstTimeCleanupModal />);
}

describe("cleanup offer names the destination", () => {
  it("Local mode, even with a cloud key saved, says the text stays on this computer", () => {
    useSettingsStore.setState({
      aiMode: "local",
      ollamaModel: "llama3.1",
      cloudProvider: "grok",
    });
    useOllamaStatusStore.setState({ connected: true, models: ["llama3.1"] });
    useCloudKeyStatusStore.setState({
      byProvider: { grok: true },
      present: true,
      forProvider: "grok",
    });
    offer();
    const copy = screen.getByText(/clean up obvious spelling/i).textContent ?? "";
    expect(copy).toMatch(/this computer/i);
    expect(copy).toMatch(/llama3\.1/);
    expect(copy).not.toMatch(/xAI|api\.x\.ai|cloud AI/i);
    expect(screen.getByRole("checkbox", { name: /second pass/i })).toBeTruthy();
  });

  it("Local mode with Ollama stopped does not offer to send text to xAI", () => {
    useSettingsStore.setState({
      aiMode: "local",
      ollamaModel: "llama3.1",
      cloudProvider: "grok",
    });
    useOllamaStatusStore.setState({ connected: false, models: [] });
    useCloudKeyStatusStore.setState({
      byProvider: { grok: true },
      present: true,
      forProvider: "grok",
    });
    offer();
    const copy = screen.getByText(/clean up obvious spelling/i).textContent ?? "";
    expect(copy).toMatch(/this computer/i);
    expect(copy).not.toMatch(/xAI|api\.x\.ai/i);
    expect(screen.queryByRole("checkbox", { name: /second pass/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Yes, clean up" })).toBeTruthy();
  });

  it("Cloud mode says the chapter text is sent to xAI", () => {
    useSettingsStore.setState({
      aiMode: "cloud",
      cloudProvider: "grok",
      ollamaModel: "llama3.1",
    });
    useOllamaStatusStore.setState({ connected: false, models: [] });
    useCloudKeyStatusStore.setState({
      byProvider: { grok: true },
      present: true,
      forProvider: "grok",
    });
    offer();
    const copy = screen.getByText(/clean up obvious spelling/i).textContent ?? "";
    expect(copy).toMatch(/sends chapter text to (Grok|xAI)/i);
    expect(copy).toMatch(/grok-3-mini/);
  });
});
