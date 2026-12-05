/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { useSettingsStore } from "@/stores/settingsStore";

describe("Settings quiet Bible updates toggle", () => {
  afterEach(() => {
    cleanup();
    useSettingsStore.setState({
      open: false,
      tab: "appearance",
      aiMode: "local",
      quietBibleUpdates: true,
    });
  });

  for (const aiMode of ["local", "cloud", "hybrid"] as const) {
    it(`renders the checkbox on the AI tab (${aiMode}) and toggles the store`, () => {
      useSettingsStore.setState({
        open: true,
        tab: "ai",
        aiMode,
        quietBibleUpdates: true,
      });
      render(<SettingsModal />);
      const box = screen.getByLabelText(
        "Quiet Bible updates while writing",
      ) as HTMLInputElement;
      expect(box.type).toBe("checkbox");
      expect(box.checked).toBe(true);
      fireEvent.click(box);
      expect(useSettingsStore.getState().quietBibleUpdates).toBe(false);
      expect(box.checked).toBe(false);
      fireEvent.click(box);
      expect(useSettingsStore.getState().quietBibleUpdates).toBe(true);
    });
  }
});
