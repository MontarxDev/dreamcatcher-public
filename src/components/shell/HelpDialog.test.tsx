/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HelpDialog } from "@/components/shell/HelpDialog";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

describe("HelpDialog", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    useShellStore.setState({
      helpOpen: true,
      tutorialOpen: false,
      aboutOpen: false,
    });
    useSettingsStore.setState({
      open: false,
      tab: "appearance",
      tutorialCompleted: true,
    });
  });

  it("renders DreamCatcher help when open", () => {
    render(<HelpDialog />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText(/DreamCatcher/i)).toBeTruthy();
    expect(
      screen.getByText(/highlight.*Rewrite.*Expand/i),
    ).toBeTruthy();
  });

  it("Replay tutorial opens tutorial and closes help", () => {
    useShellStore.setState({ helpOpen: true, tutorialOpen: false });
    render(<HelpDialog />);
    fireEvent.click(screen.getByRole("button", { name: /replay tutorial/i }));
    expect(useShellStore.getState().tutorialOpen).toBe(true);
    expect(useShellStore.getState().helpOpen).toBe(false);
  });

  it("Replay tutorial does not clear tutorialCompleted", () => {
    useSettingsStore.setState({ tutorialCompleted: true });
    render(<HelpDialog />);
    fireEvent.click(screen.getByRole("button", { name: /replay tutorial/i }));
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
  });

  it("Keyboard shortcuts opens settings shortcuts tab", () => {
    useShellStore.setState({ helpOpen: true });
    render(<HelpDialog />);
    fireEvent.click(
      screen.getByRole("button", { name: /keyboard shortcuts/i }),
    );
    expect(useSettingsStore.getState().open).toBe(true);
    expect(useSettingsStore.getState().tab).toBe("shortcuts");
  });

  it("returns null when closed", () => {
    useShellStore.setState({ helpOpen: false });
    const { container } = render(<HelpDialog />);
    expect(container.firstChild).toBeNull();
  });
});
