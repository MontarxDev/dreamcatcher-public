/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WhatsNewDialog } from "@/components/shell/WhatsNewDialog";
import { APP_VERSION } from "@/lib/appVersion";
import { motionDuration } from "@/lib/motion";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

function matchMedia(reduce: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

describe("What's new dialog", () => {
  afterEach(() => {
    cleanup();
    delete (globalThis as { __DC_FORCE_MOTION__?: boolean }).__DC_FORCE_MOTION__;
    useShellStore.setState({ whatsNewOpen: false });
    useSettingsStore.setState({ whatsNewSeenVersion: "" });
  });

  it("shows the seeded notes and dismisses them for this version", () => {
    useShellStore.setState({ whatsNewOpen: true });
    render(<WhatsNewDialog />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("A prettier first-run tour")).toBeTruthy();
    expect(screen.getByText("Sturdier AI replies")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(useSettingsStore.getState().whatsNewSeenVersion).toBe(APP_VERSION);
    expect(useShellStore.getState().whatsNewOpen).toBe(false);
  });

  it("closes immediately when reduced motion is on", () => {
    (globalThis as { __DC_FORCE_MOTION__?: boolean }).__DC_FORCE_MOTION__ = true;
    matchMedia(true);
    expect(motionDuration(200)).toBe(0);
    useShellStore.setState({ whatsNewOpen: true });
    render(<WhatsNewDialog />);
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
