/** @vitest-environment happy-dom */
/**
 * Design #10: command-palette About, the header Help "?" and Settings > About
 * are ONE surface (AboutPanel) with ONE copy. These tests render all three and
 * assert they show identical text and the same working actions.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AboutDialog } from "@/components/shell/AboutDialog";
import { HelpDialog } from "@/components/shell/HelpDialog";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { AboutPanel } from "@/components/about/AboutPanel";
import {
  ABOUT_LICENSE,
  ABOUT_TAGLINE,
  ABOUT_TITLE,
  DEDICATION_LINE_1,
  DEDICATION_LINE_2,
  HELP_TIP,
  aboutVersionLine,
} from "@/components/about/aboutCopy";
import { browserOsLabel, diagnosticsText } from "@/domain/about/diagnostics";
import { APP_VERSION } from "@/lib/appVersion";
import { buildLine } from "@/lib/buildInfo";
import { useDepsStore } from "@/stores/depsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

const closed = { aboutOpen: false, helpOpen: false, tutorialOpen: false };

function panelText(): string {
  return (screen.getByTestId("about-panel").textContent ?? "").replace(/\s+/g, " ").trim();
}

beforeEach(() => {
  useShellStore.setState(closed);
  useSettingsStore.setState({ open: false, tab: "appearance", tutorialCompleted: true });
});
afterEach(() => cleanup());

describe("shared About/Help surface (design #10)", () => {
  it("renders the same copy in About, Help and Settings > About", () => {
    const texts: string[] = [];
    useShellStore.setState({ ...closed, aboutOpen: true });
    const a = render(<AboutDialog />);
    texts.push(panelText());
    a.unmount();
    useShellStore.setState({ ...closed, helpOpen: true });
    const h = render(<HelpDialog />);
    texts.push(panelText());
    h.unmount();
    useShellStore.setState(closed);
    useSettingsStore.setState({ open: true, tab: "about" });
    render(<SettingsModal />);
    texts.push(panelText());
    expect(texts[0]).toBe(texts[1]);
    expect(texts[1]).toBe(texts[2]);
    for (const want of [
      ABOUT_TITLE,
      ABOUT_TAGLINE,
      aboutVersionLine(APP_VERSION),
      DEDICATION_LINE_1,
      DEDICATION_LINE_2,
      ABOUT_LICENSE,
      HELP_TIP,
    ]) {
      expect(texts[0]).toContain(want);
    }
    const dedication = screen.getByTestId("about-dedication");
    expect(dedication.className).toContain("italic");
    expect(dedication.className).toContain("text-center");
    expect(dedication.className).toContain("text-xs");
    expect(dedication.className).toContain("text-[var(--dc-ink-muted)]");
    expect(texts[0]).toContain(buildLine());
    expect(texts[0]).toContain("license file");
  });

  it("Copy diagnostics copies the version, OS, and local AI detection", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<AboutPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Copy diagnostics" }));
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = String(writeText.mock.calls[0]?.[0]);
    expect(copied).toBe(
      diagnosticsText({
        version: APP_VERSION,
        os: browserOsLabel(navigator.userAgent),
        localAi: "unknown",
      }),
    );
    expect(copied.split("\n")).toHaveLength(3);
    expect(copied).not.toMatch(/secret|chapter|api key|Bearer/i);
  });

  it("Settings > About and the dialogs all use the real version, never a stale one", () => {
    render(<AboutPanel />);
    expect(screen.getByText(aboutVersionLine(APP_VERSION))).toBeTruthy();
    expect(panelText()).not.toMatch(/Version 0\.1\b/);
  });

  it("the tagline no longer differs between surfaces (cloud is mentioned everywhere)", () => {
    useSettingsStore.setState({ open: true, tab: "about" });
    render(<SettingsModal />);
    expect(panelText()).toContain("optional cloud");
  });

  it("dialog title wiring: About and Help keep their aria-labelledby ids", () => {
    useShellStore.setState({ ...closed, aboutOpen: true });
    const a = render(<AboutDialog />);
    expect(document.getElementById("dc-about-title")?.textContent).toBe(ABOUT_TITLE);
    a.unmount();
    useShellStore.setState({ ...closed, helpOpen: true });
    render(<HelpDialog />);
    expect(document.getElementById("dc-help-title")?.textContent).toBe(ABOUT_TITLE);
  });

  it("Replay tutorial opens the tutorial, keeps tutorialCompleted, and leaves the surface", () => {
    useShellStore.setState({ ...closed, aboutOpen: true });
    render(<AboutDialog />);
    fireEvent.click(screen.getByRole("button", { name: /replay tutorial/i }));
    expect(useShellStore.getState().tutorialOpen).toBe(true);
    expect(useShellStore.getState().aboutOpen).toBe(false);
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
  });

  it("Keyboard shortcuts opens Settings on the shortcuts tab and closes the dialog", () => {
    useShellStore.setState({ ...closed, helpOpen: true });
    render(<HelpDialog />);
    fireEvent.click(screen.getByRole("button", { name: /keyboard shortcuts/i }));
    expect(useSettingsStore.getState().open).toBe(true);
    expect(useSettingsStore.getState().tab).toBe("shortcuts");
    expect(useShellStore.getState().helpOpen).toBe(false);
  });

  it("Run system check opens the system check from every surface", () => {
    const openAndRefresh = vi.fn(async () => undefined);
    useDepsStore.setState({ openAndRefresh } as never);
    useShellStore.setState({ ...closed, aboutOpen: true });
    const a = render(<AboutDialog />);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /run system check/i }));
    expect(openAndRefresh).toHaveBeenCalledTimes(1);
    expect(useShellStore.getState().aboutOpen).toBe(false);
    a.unmount();
    useSettingsStore.setState({ open: true, tab: "about" });
    render(<SettingsModal />);
    fireEvent.click(screen.getByRole("button", { name: /run system check/i }));
    expect(openAndRefresh).toHaveBeenCalledTimes(2);
    expect(useSettingsStore.getState().open).toBe(false);
  });
});
