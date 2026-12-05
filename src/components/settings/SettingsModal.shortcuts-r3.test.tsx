/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { useSettingsStore } from "@/stores/settingsStore";

describe("Settings: shortcuts + scroll region (QA r3)", () => {
  afterEach(() => cleanup());
  it("lists every real shortcut and the content region is keyboard-scrollable", () => {
    useSettingsStore.setState({ open: true, tab: "shortcuts" as never });
    render(<SettingsModal />);
    for (const k of [
      "Ctrl/Cmd + K",
      "Ctrl/Cmd + N",
      "Ctrl/Cmd + Shift + N",
      "Ctrl/Cmd + F",
      "Ctrl/Cmd + H",
      "Ctrl/Cmd + Shift + H",
      "Ctrl/Cmd + B",
      "Ctrl/Cmd + Shift + B",
      "Alt + B",
      "Ctrl/Cmd + Z",
      "Ctrl/Cmd + Shift + Z",
      "F11",
      "Ctrl/Cmd + Shift + Space",
      "Ctrl/Cmd + Enter",
      "Ctrl/Cmd + S",
      "Ctrl/Cmd + Q",
      "Esc",
      "Shift + F10",
    ]) {
      expect(screen.getByText(k), k).toBeTruthy();
    }
    expect(screen.queryByText(/Write • Auto/)).toBeNull();
    expect(screen.getByRole("region", { name: "Settings content" }).getAttribute("tabindex")).toBe("0");
  });
});
