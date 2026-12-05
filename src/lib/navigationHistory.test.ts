/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyHomeNavigation,
  applyNavState,
  canHistoryBackToHome,
  DC_NAV_MARKER,
  ensureHomeHistoryEntry,
  isDcNavState,
  navigateToHome,
  openEditorWithHistory,
  pushEditorHistory,
  pushHomeHistory,
  readNavState,
} from "@/lib/navigationHistory";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";
import { useToastStore } from "@/stores/toastStore";

function resetHistoryToBlank(): void {
  // happy-dom keeps a stack; replace with a clean non-DC entry then ensure home.
  window.history.replaceState(null, "", "/");
}

describe("navigationHistory", () => {
  beforeEach(() => {
    resetHistoryToBlank();
    useShellStore.setState({
      view: "home",
      goHome: useShellStore.getState().goHome,
      openEditor: useShellStore.getState().openEditor,
    } as never);
    useProjectStore.setState({
      activeProjectId: null,
      documents: [],
      activeDocumentId: null,
      closeProject: useProjectStore.getState().closeProject,
      openProject: vi.fn(async (id: string) => {
        useProjectStore.setState({ activeProjectId: id } as never);
      }),
    } as never);
    useBibleStore.setState({
      loadForProject: vi.fn(async () => undefined),
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("isDcNavState recognizes only marked states", () => {
    expect(isDcNavState(null)).toBe(false);
    expect(isDcNavState({ view: "home" })).toBe(false);
    expect(
      isDcNavState({ [DC_NAV_MARKER]: true, view: "home" }),
    ).toBe(true);
    expect(
      isDcNavState({
        [DC_NAV_MARKER]: true,
        view: "editor",
        projectId: "p1",
      }),
    ).toBe(true);
  });

  it("ensureHomeHistoryEntry replaceStates home without growing stack", () => {
    const lenBefore = window.history.length;
    ensureHomeHistoryEntry();
    expect(readNavState()).toEqual({
      [DC_NAV_MARKER]: true,
      view: "home",
    });
    expect(window.history.length).toBe(lenBefore);
    // idempotent
    ensureHomeHistoryEntry();
    expect(window.history.length).toBe(lenBefore);
  });

  it("pushEditorHistory then navigateToHome via back leaves editor ahead for Forward", async () => {
    ensureHomeHistoryEntry();
    useProjectStore.setState({ activeProjectId: "proj-a" } as never);
    useShellStore.setState({ view: "editor" } as never);

    pushEditorHistory("proj-a");
    expect(readNavState()).toMatchObject({
      view: "editor",
      projectId: "proj-a",
    });
    expect(canHistoryBackToHome("proj-a")).toBe(true);

    const popStates: unknown[] = [];
    const onPop = (e: PopStateEvent) => popStates.push(e.state);
    window.addEventListener("popstate", onPop);

    navigateToHome({ projectId: "proj-a" });

    await vi.waitFor(() => {
      expect(popStates.length).toBeGreaterThanOrEqual(1);
    });
    expect(readNavState()?.view).toBe("home");

    // Simulate App popstate handler applying home
    await applyNavState(window.history.state);
    expect(useShellStore.getState().view).toBe("home");
    expect(useProjectStore.getState().activeProjectId).toBeNull();

    window.history.forward();
    await vi.waitFor(() => {
      expect(readNavState()?.view).toBe("editor");
    });
    expect(readNavState()?.projectId).toBe("proj-a");

    await applyNavState(window.history.state);
    expect(useShellStore.getState().view).toBe("editor");
    expect(useProjectStore.getState().activeProjectId).toBe("proj-a");
    expect(useProjectStore.getState().openProject).toHaveBeenCalledWith(
      "proj-a",
    );

    window.removeEventListener("popstate", onPop);
  });

  it("navigateToHome pushes home when current entry is not our editor", async () => {
    ensureHomeHistoryEntry();
    // Manually put a foreign state on the stack tip
    window.history.pushState({ other: true }, "", "/");
    useProjectStore.setState({ activeProjectId: "proj-b" } as never);
    useShellStore.setState({ view: "editor" } as never);

    expect(canHistoryBackToHome("proj-b")).toBe(false);

    const backSpy = vi.spyOn(window.history, "back");
    navigateToHome({ projectId: "proj-b" });
    expect(backSpy).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(useShellStore.getState().view).toBe("home");
      expect(useProjectStore.getState().activeProjectId).toBeNull();
      expect(readNavState()?.view).toBe("home");
    });
  });

  it("openEditorWithHistory pushes editor state and opens shell editor", () => {
    ensureHomeHistoryEntry();
    useProjectStore.setState({ activeProjectId: "proj-c" } as never);
    openEditorWithHistory("proj-c");
    expect(useShellStore.getState().view).toBe("editor");
    expect(readNavState()).toMatchObject({
      view: "editor",
      projectId: "proj-c",
    });
  });

  it("applyNavState to editor re-opens project after closeProject", async () => {
    const openProject = vi.fn(async (id: string) => {
      useProjectStore.setState({ activeProjectId: id } as never);
    });
    useProjectStore.setState({
      openProject,
      activeProjectId: null,
    } as never);

    await applyNavState({
      [DC_NAV_MARKER]: true,
      view: "editor",
      projectId: "proj-d",
    });

    expect(openProject).toHaveBeenCalledWith("proj-d");
    expect(useShellStore.getState().view).toBe("editor");
    expect(useProjectStore.getState().activeProjectId).toBe("proj-d");
  });

  it("applyHomeNavigation clears project and bible, goes home", async () => {
    useProjectStore.setState({ activeProjectId: "proj-e" } as never);
    useShellStore.setState({ view: "editor" } as never);
    const loadForProject = vi.fn(async () => undefined);
    useBibleStore.setState({ loadForProject } as never);

    await applyHomeNavigation();

    expect(useProjectStore.getState().activeProjectId).toBeNull();
    expect(useShellStore.getState().view).toBe("home");
    expect(loadForProject).toHaveBeenCalledWith(null);
  });

  it("pushHomeHistory is a no-op when already on home", () => {
    ensureHomeHistoryEntry();
    const len = window.history.length;
    pushHomeHistory();
    expect(window.history.length).toBe(len);
  });

  it("does not call history.back when history.length is 1", async () => {
    // Single entry tagged as editor (edge case) — back would leave the app.
    window.history.replaceState(
      {
        [DC_NAV_MARKER]: true,
        view: "editor",
        projectId: "lonely",
      },
      "",
      "/",
    );
    // happy-dom length may still be >1 from prior tests in same window;
    // force the guard by mocking length.
    const lengthDesc = Object.getOwnPropertyDescriptor(
      window.history,
      "length",
    );
    Object.defineProperty(window.history, "length", {
      configurable: true,
      get: () => 1,
    });
    try {
      expect(canHistoryBackToHome("lonely")).toBe(false);
      const backSpy = vi.spyOn(window.history, "back");
      useProjectStore.setState({ activeProjectId: "lonely" } as never);
      useShellStore.setState({ view: "editor" } as never);
      navigateToHome({ projectId: "lonely" });
      expect(backSpy).not.toHaveBeenCalled();
      await vi.waitFor(() => {
        expect(useShellStore.getState().view).toBe("home");
      });
    } finally {
      if (lengthDesc) {
        Object.defineProperty(window.history, "length", lengthDesc);
      } else {
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
        delete (window.history as { length?: number }).length;
      }
    }
  });

  it("openEditorWithHistory is a no-op when that project isn't the loaded one (superseded open)", () => {
    ensureHomeHistoryEntry();
    useProjectStore.setState({ activeProjectId: "proj-newer" } as never);
    openEditorWithHistory("proj-stale");
    expect(useShellStore.getState().view).toBe("home");
    expect(readNavState()).toMatchObject({ view: "home" });
  });

  it("applyNavState to a project that can't be opened falls back home with a message", async () => {
    useToastStore.setState({ toasts: [] });
    useProjectStore.setState({
      openProject: vi.fn(async () => {
        throw new Error("Project not found");
      }),
    } as never);
    useShellStore.setState({ view: "editor" } as never);
    await applyNavState({ [DC_NAV_MARKER]: true, view: "editor", projectId: "gone" });
    expect(useShellStore.getState().view).toBe("home");
    expect(useToastStore.getState().toasts.map((t) => t.message).join(" ")).toMatch(
      /Couldn.t open that project/,
    );
  });

  it("applyNavState doesn't show the editor when a newer navigation superseded the open", async () => {
    useProjectStore.setState({
      activeProjectId: null,
      openProject: vi.fn(async () => undefined), // discarded: active stays null
    } as never);
    await applyNavState({ [DC_NAV_MARKER]: true, view: "editor", projectId: "slow" });
    expect(useShellStore.getState().view).toBe("home");
  });
});
