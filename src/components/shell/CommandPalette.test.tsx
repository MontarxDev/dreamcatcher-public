/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirstRunTutorialModal } from "@/components/onboarding/FirstRunTutorialModal";
import { CommandPalette, CommandPaletteHost } from "@/components/shell/CommandPalette";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

describe("CommandPalette Help / Shortcuts aliases", () => {
  const openTo = vi.fn();

  beforeEach(() => {
    openTo.mockReset();
    useSettingsStore.setState({ openTo } as never);
    useShellStore.setState({
      helpOpen: false,
      tutorialOpen: false,
    });
    useSettingsStore.setState({ tutorialCompleted: true });
  });

  afterEach(() => {
    cleanup();
  });

  it("lists Help, Keyboard Shortcuts, and Replay tutorial entries", () => {
    render(<CommandPalette open onClose={() => {}} />);
    expect(screen.getByRole("option", { name: "Help" })).toBeTruthy();
    expect(
      screen.getByRole("option", { name: /Keyboard Shortcuts/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole("option", { name: /Replay tutorial/i }),
    ).toBeTruthy();
  });

  it("matches Help when filtering by help", () => {
    render(<CommandPalette open onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Command palette"), {
      target: { value: "help" },
    });
    expect(screen.getByRole("option", { name: "Help" })).toBeTruthy();
  });

  it("Help opens Help dialog", () => {
    const onClose = vi.fn();
    render(<CommandPalette open onClose={onClose} />);
    fireEvent.click(screen.getByRole("option", { name: "Help" }));
    expect(onClose).toHaveBeenCalled();
    expect(useShellStore.getState().helpOpen).toBe(true);
    expect(openTo).not.toHaveBeenCalled();
  });

  it("Keyboard Shortcuts opens Settings shortcuts tab", () => {
    const onClose = vi.fn();
    render(<CommandPalette open onClose={onClose} />);
    fireEvent.click(screen.getByRole("option", { name: /Keyboard Shortcuts/ }));
    expect(onClose).toHaveBeenCalled();
    expect(openTo).toHaveBeenCalledWith("shortcuts");
  });

  it("Replay tutorial opens tutorial without clearing completion", () => {
    useSettingsStore.setState({ tutorialCompleted: true, openTo } as never);
    const onClose = vi.fn();
    render(<CommandPalette open onClose={onClose} />);
    fireEvent.click(screen.getByRole("option", { name: /Replay tutorial/i }));
    expect(onClose).toHaveBeenCalled();
    expect(useShellStore.getState().tutorialOpen).toBe(true);
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
  });
});

import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";

const aiReady = vi.hoisted(() => ({ value: true }));
vi.mock("@/ai/canUseAi", async (orig) => ({
  ...(await orig<typeof import("@/ai/canUseAi")>()),
  canUseAi: () => aiReady.value,
}));

describe("CommandPalette 'Clean up manuscript…'", () => {
  afterEach(() => cleanup());

  it("offers the cleanup for the open project (the post-import offer can be skipped)", () => {
    const offer = vi.fn();
    useProjectStore.setState({ activeProjectId: "p1" } as never);
    useFirstTimeCleanupStore.setState({ phase: "idle", offer } as never);
    render(<CommandPalette open onClose={() => {}} />);
    fireEvent.click(screen.getByRole("option", { name: /Clean up manuscript/ }));
    expect(offer).toHaveBeenCalledWith("p1");
  });

  it("offers cleanup when Ollama is stopped and no cloud key is saved", () => {
    aiReady.value = false;
    useSettingsStore.setState({ aiMode: "local", ollamaModel: "llama3.1" });
    useOllamaStatusStore.setState({ connected: false, models: [] });
    useCloudKeyStatusStore.setState({ byProvider: {}, present: false, forProvider: null });
    useToastStore.setState({ toasts: [] });
    const offer = vi.fn();
    useProjectStore.setState({ activeProjectId: "p1" } as never);
    useFirstTimeCleanupStore.setState({ phase: "idle", offer } as never);
    render(<CommandPalette open onClose={() => {}} />);
    fireEvent.click(screen.getByRole("option", { name: /Clean up manuscript/ }));
    expect(offer).toHaveBeenCalledWith("p1");
    expect(
      useToastStore.getState().toasts.some((t) => /needs AI/i.test(t.message)),
    ).toBe(false);
    aiReady.value = true;
  });

  it("never restarts a cleanup that is already underway", () => {
    const offer = vi.fn();
    useProjectStore.setState({ activeProjectId: "p1" } as never);
    useFirstTimeCleanupStore.setState({ phase: "running", offer } as never);
    render(<CommandPalette open onClose={() => {}} />);
    fireEvent.click(screen.getByRole("option", { name: /Clean up manuscript/ }));
    expect(offer).not.toHaveBeenCalled();
  });
});

describe("Ctrl+K while the tutorial is open", () => {
  afterEach(() => cleanup());

  it("keeps the tour open (not completed) and Esc closes only the palette", () => {
    useSettingsStore.setState({ tutorialCompleted: false, tutorialIntroSeen: true });
    useShellStore.setState({ tutorialOpen: true });
    render(
      <>
        <FirstRunTutorialModal />
        <CommandPaletteHost />
      </>,
    );
    expect(document.getElementById("dc-tutorial-title")).toBeTruthy();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(useShellStore.getState().tutorialOpen).toBe(true);
    expect(useSettingsStore.getState().tutorialCompleted).toBe(false);
    expect(screen.getByLabelText("Command palette")).toBeTruthy();
    expect(document.getElementById("dc-tutorial-title")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByLabelText("Command palette")).toBeNull();
    expect(useShellStore.getState().tutorialOpen).toBe(true);
    expect(useSettingsStore.getState().tutorialCompleted).toBe(false);
    expect(document.getElementById("dc-tutorial-title")).toBeTruthy();
  });
});

describe("What's new from the command palette", () => {
  afterEach(() => cleanup());

  it("opens the changelog", () => {
    useShellStore.setState({ whatsNewOpen: false });
    render(<CommandPalette open onClose={() => {}} />);
    fireEvent.click(screen.getByRole("option", { name: "What's new" }));
    expect(useShellStore.getState().whatsNewOpen).toBe(true);
  });
});
