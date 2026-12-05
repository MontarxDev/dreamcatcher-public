/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { useSettingsStore } from "@/stores/settingsStore";

describe("Settings: model for quiet Bible updates (item 5)", () => {
  afterEach(() => {
    cleanup();
    useSettingsStore.setState({
      open: false,
      tab: "appearance",
      aiMode: "local",
      bibleBackgroundModel: "auto",
    });
  });

  it("is hidden in Local mode", () => {
    useSettingsStore.setState({ open: true, tab: "ai", aiMode: "local" });
    render(<SettingsModal />);
    expect(screen.queryByLabelText("Model for quiet Bible updates")).toBeNull();
  });

  it("switches between auto, same and a custom id", () => {
    useSettingsStore.setState({
      open: true,
      tab: "ai",
      aiMode: "cloud",
      cloudProvider: "grok",
      bibleBackgroundModel: "auto",
    });
    render(<SettingsModal />);
    const select = screen.getByLabelText(
      "Model for quiet Bible updates",
    ) as HTMLSelectElement;
    expect(select.value).toBe("auto");
    expect(screen.getByText(/grok-3-mini/)).toBeTruthy();

    fireEvent.change(select, { target: { value: "same" } });
    expect(useSettingsStore.getState().bibleBackgroundModel).toBe("same");

    fireEvent.change(select, { target: { value: "custom" } });
    const input = screen.getByLabelText("Quiet Bible model id") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "grok-3-fast" } });
    fireEvent.blur(input);
    expect(useSettingsStore.getState().bibleBackgroundModel).toBe("grok-3-fast");
    expect(select.value).toBe("custom");
  });

  it("review M6: an outside change of the setting updates the picker", () => {
    useSettingsStore.setState({
      open: true,
      tab: "ai",
      aiMode: "cloud",
      cloudProvider: "grok",
      bibleBackgroundModel: "grok-3-fast",
    });
    render(<SettingsModal />);
    const select = screen.getByLabelText(
      "Model for quiet Bible updates",
    ) as HTMLSelectElement;
    expect(select.value).toBe("custom");
    act(() => useSettingsStore.setState({ bibleBackgroundModel: "auto" }));
    expect(select.value).toBe("auto");
    expect(screen.queryByLabelText("Quiet Bible model id")).toBeNull();
  });

  it("review M6: the id box hints at the current provider's models", () => {
    useSettingsStore.setState({
      open: true,
      tab: "ai",
      aiMode: "cloud",
      cloudProvider: "openai",
      bibleBackgroundModel: "auto",
    });
    render(<SettingsModal />);
    const select = screen.getByLabelText(
      "Model for quiet Bible updates",
    ) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "custom" } });
    const input = screen.getByLabelText("Quiet Bible model id") as HTMLInputElement;
    expect(input.placeholder).not.toMatch(/grok/);
    expect(screen.getByText(/must be an? OpenAI model id/i)).toBeTruthy();
    expect(screen.getByText(/rest of this session/i)).toBeTruthy();
  });
});
