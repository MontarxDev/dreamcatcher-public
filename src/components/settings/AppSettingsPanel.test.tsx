/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AppSettingsPanel } from "@/components/settings/AppSettingsPanel";
import { useSettingsStore } from "@/stores/settingsStore";

describe("Settings App section", () => {
  afterEach(() => {
    cleanup();
    useSettingsStore.setState({ updateCheckWeekly: false, updateCheckLastAt: null });
  });

  it("offers the menu actions and leaves weekly checks off", async () => {
    useSettingsStore.setState({ updateCheckWeekly: false });
    render(<AppSettingsPanel />);
    expect(screen.getByRole("button", { name: "Add DreamCatcher to app menu" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove from app menu" })).toBeTruthy();
    const weekly = screen.getByRole("checkbox", { name: "Check weekly" });
    expect((weekly as HTMLInputElement).checked).toBe(false);
    expect(await screen.findByText("DreamCatcher is not in the app menu.")).toBeTruthy();
  });

  it("a manual check outside the desktop app does not claim you are up to date", async () => {
    render(<AppSettingsPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(await screen.findByText("Update checks run in the desktop app.")).toBeTruthy();
    expect(screen.queryByText("You're up to date")).toBeNull();
    expect(useSettingsStore.getState().updateCheckWeekly).toBe(false);
  });

  it("turning on weekly checks is stored and still does not check by itself", () => {
    render(<AppSettingsPanel />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Check weekly" }));
    expect(useSettingsStore.getState().updateCheckWeekly).toBe(true);
    expect(screen.queryByText(/up to date|update server/i)).toBeNull();
    expect(screen.getByText(/If the feed cannot be read/)).toBeTruthy();
  });
});
