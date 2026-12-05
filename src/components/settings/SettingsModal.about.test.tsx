/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { useSettingsStore } from "@/stores/settingsStore";
import { APP_VERSION } from "@/lib/appVersion";

describe("Settings: About tab", () => {
  afterEach(() => cleanup());

  it("shows the real app version (not a stale hard-coded one)", () => {
    useSettingsStore.setState({ open: true, tab: "about" });
    render(<SettingsModal />);
    expect(screen.getByText(`Version ${APP_VERSION} · Made for local writers`)).toBeTruthy();
  });

  it("Appearance tab offers an Editor font choice that persists", () => {
    useSettingsStore.setState({ open: true, tab: "appearance", editorFont: "sans" });
    render(<SettingsModal />);
    const serif = screen.getByRole("button", { name: /Serif/ });
    expect(serif.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(serif);
    expect(useSettingsStore.getState().editorFont).toBe("serif");
    expect(screen.getByRole("button", { name: /Serif/ }).getAttribute("aria-pressed")).toBe("true");
    useSettingsStore.getState().setEditorFont("sans");
  });
});
