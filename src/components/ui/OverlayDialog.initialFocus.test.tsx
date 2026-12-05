/** @vitest-environment happy-dom */
/**
 * Regression (tester, Nov 15): opening Settings focused the first sidebar
 * button, so "Appearance" drew a dark pink focus ring and looked selected
 * next to the real selection ("AI & Models"). Same for Story Bible's Close.
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { initialFocus, OverlayDialog } from "@/components/ui/OverlayDialog";
import { useSettingsStore } from "@/stores/settingsStore";

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ open: false, tab: "appearance" });
});

describe("dialog initial focus", () => {
  it("a dialog that starts with buttons focuses itself, not its first button", async () => {
    render(
      <OverlayDialog open onClose={() => undefined} titleId="t">
        <h2 id="t">Story Bible</h2>
        <button type="button">Close</button>
      </OverlayDialog>,
    );
    const panel = screen.getByTestId("dc-overlay-panel");
    await waitFor(() => expect(document.activeElement).toBe(panel));
    expect(panel.getAttribute("tabindex")).toBe("-1");
  });

  it("a text box first in the dialog still gets focus, ready to type", () => {
    const panel = document.createElement("div");
    const input = document.createElement("input");
    const btn = document.createElement("button");
    panel.append(input, btn);
    document.body.append(panel);
    initialFocus(panel, [input, btn]);
    expect(document.activeElement).toBe(input);
    const cb = document.createElement("input");
    cb.type = "checkbox";
    panel.tabIndex = -1;
    panel.prepend(cb);
    input.blur();
    initialFocus(panel, [cb, input, btn]);
    expect(document.activeElement).toBe(panel);
    panel.remove();
  });

  it("keeps focus a child already took (autoFocus)", () => {
    const panel = document.createElement("div");
    const a = document.createElement("button");
    const b = document.createElement("button");
    panel.append(a, b);
    document.body.append(panel);
    b.focus();
    initialFocus(panel, [a, b]);
    expect(document.activeElement).toBe(b);
    panel.remove();
  });

  it("Settings opened on AI & Models: Appearance is not focused (no second highlight)", async () => {
    useSettingsStore.setState({ open: true, tab: "ai" });
    render(<SettingsModal />);
    const appearance = screen.getByRole("button", { name: "Appearance" });
    const panel = screen.getByTestId("dc-overlay-panel");
    await waitFor(() => expect(document.activeElement).toBe(panel));
    expect(document.activeElement).not.toBe(appearance);
    expect(screen.getByRole("button", { name: "AI & Models" }).getAttribute("aria-current")).toBe("page");
    expect(appearance.getAttribute("aria-current")).toBeNull();
  });

  it("the dialog box draws no ring, even in large-text mode; buttons keep theirs", () => {
    const css = readFileSync("src/index.css", "utf8");
    expect(css).toMatch(/\.dc-overlay-panel:focus,\s*html\.dc-large-text \.dc-overlay-panel:focus-visible \{\s*outline: none;/);
    expect(css).toMatch(/\):focus-visible \{\s*outline: 2px solid/);
  });
});
