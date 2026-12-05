/** @vitest-environment happy-dom */
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useAutoOpenTutorial } from "./useAutoOpenTutorial";
import { useDepsStore } from "@/stores/depsStore";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

function resetStores(overrides?: {
  hydrated?: boolean;
  projects?: { id: string; name: string }[];
  tutorialCompleted?: boolean;
  settingsOpen?: boolean;
  depsOpen?: boolean;
  aboutOpen?: boolean;
  helpOpen?: boolean;
  tutorialOpen?: boolean;
  newProjectOpen?: boolean;
  cleanupPhase?: "idle" | "offer" | "running" | "review" | "refreshing" | "done";
}) {
  useProjectStore.setState({
    hydrated: overrides?.hydrated ?? true,
    projects: (overrides?.projects ?? []) as never,
  });
  useSettingsStore.setState({
    tutorialCompleted: overrides?.tutorialCompleted ?? false,
    open: overrides?.settingsOpen ?? false,
  });
  useDepsStore.setState({
    open: overrides?.depsOpen ?? false,
  });
  useShellStore.setState({
    aboutOpen: overrides?.aboutOpen ?? false,
    helpOpen: overrides?.helpOpen ?? false,
    tutorialOpen: overrides?.tutorialOpen ?? false,
    newProjectOpen: overrides?.newProjectOpen ?? false,
  });
  useFirstTimeCleanupStore.setState({
    phase: overrides?.cleanupPhase ?? "idle",
  });
}

describe("useAutoOpenTutorial", () => {
  beforeEach(() => {
    resetStores();
  });

  afterEach(() => {
    cleanup();
  });

  it("opens tutorial when hydrated empty library and not completed", async () => {
    resetStores({
      hydrated: true,
      projects: [],
      tutorialCompleted: false,
    });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(true);
    });
  });

  it("does not open when projectCount >= 1", async () => {
    resetStores({
      projects: [{ id: "p1", name: "Novel" }],
    });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(false);
    });
  });

  it("does not open when tutorialCompleted", async () => {
    resetStores({ tutorialCompleted: true });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(false);
    });
  });

  it("does not open when depsGateOpen", async () => {
    resetStores({ depsOpen: true });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(false);
    });
  });

  it("does not open when settings exclusive overlay is open", async () => {
    resetStores({ settingsOpen: true });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(false);
    });
  });

  it("does not open when about or help is open", async () => {
    resetStores({ aboutOpen: true });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(false);
    });

    resetStores({ helpOpen: true });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(false);
    });
  });

  it("does not open over the New project dialog", async () => {
    resetStores({ newProjectOpen: true });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(false);
    });
    expect(useShellStore.getState().newProjectOpen).toBe(true);
  });

  it("does not open when first-time cleanup is active", async () => {
    resetStores({ cleanupPhase: "offer" });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(false);
    });
  });

  it("does not reopen while tutorialOpen is already true", async () => {
    resetStores({ tutorialOpen: true });
    const setSpy = { calls: 0 };
    const original = useShellStore.getState().setTutorialOpen;
    useShellStore.setState({
      setTutorialOpen: (open: boolean) => {
        setSpy.calls += 1;
        original(open);
      },
    });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(true);
    });
    expect(setSpy.calls).toBe(0);
  });

  it("does not open before hydrated", async () => {
    resetStores({ hydrated: false });
    renderHook(() => useAutoOpenTutorial());
    await waitFor(() => {
      expect(useShellStore.getState().tutorialOpen).toBe(false);
    });
  });
});
