/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { useDictationSetAsideStore } from "@/stores/dictationSetAsideStore";
import { useSettingsStore } from "@/stores/settingsStore";

beforeEach(() => {
  localStorage.clear();
  useDictationSetAsideStore.setState({ items: [] });
  useSettingsStore.setState({
    open: true,
    tab: "voice",
    aiMode: "local",
    ollamaModel: "llama3.1",
    sttRepeats: "on",
    sttRambleFilter: false,
  });
});
afterEach(() => {
  cleanup();
  useSettingsStore.setState({ open: false, tab: "appearance", aiMode: "local" });
});

describe("Settings → Voice: repeats, off-topic filter, Set aside", () => {
  it("repeat collapse defaults to Collapse and can be switched to Verbatim", () => {
    render(<SettingsModal />);
    const sel = screen.getByTestId("stt-repeats") as HTMLSelectElement;
    expect(sel.value).toBe("on");
    fireEvent.change(sel, { target: { value: "off" } });
    expect(useSettingsStore.getState().sttRepeats).toBe("off");
  });

  it("off-topic filter is OFF by default, is opt-in, and says plainly what is sent", () => {
    render(<SettingsModal />);
    const box = screen.getByTestId("stt-ramble") as HTMLInputElement;
    expect(box.checked).toBe(false);
    const text = box.closest("label")!.textContent ?? "";
    expect(text).toMatch(/Off by default/i);
    expect(text).toMatch(/never audio/i);
    expect(text).toMatch(/nothing is\s+deleted/i);
    fireEvent.click(box);
    expect(useSettingsStore.getState().sttRambleFilter).toBe(true);
  });

  it("local mode says text stays on this computer; cloud mode says it leaves and may cost tokens", () => {
    const { rerender } = render(<SettingsModal />);
    expect(screen.getByTestId("stt-ramble-plan").textContent).toMatch(/stays on this computer/);
    useSettingsStore.setState({ aiMode: "cloud", cloudProvider: "openai" });
    rerender(<SettingsModal />);
    const plan = screen.getByTestId("stt-ramble-plan").textContent ?? "";
    expect(plan).toMatch(/leaves this computer/);
    expect(plan).toMatch(/OpenAI/);
    expect(plan).toMatch(/tokens|billed/i);
  });

  it("lists Set aside text with a reason and lets the user remove or clear it", () => {
    useDictationSetAsideStore.getState().add([
      { text: "Buy milk and bread.", reason: "off-topic" },
      { text: "We have to go now please.", reason: "repeat" },
    ]);
    render(<SettingsModal />);
    const list = screen.getByTestId("stt-set-aside");
    expect(list.textContent).toContain("Set aside (2)");
    expect(list.textContent).toContain("Off-topic");
    expect(list.textContent).toContain("Repeat");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]!);
    expect(useDictationSetAsideStore.getState().items).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(useDictationSetAsideStore.getState().items).toHaveLength(0);
  });
});
