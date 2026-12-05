import { useEffect } from "react";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";

/** Marker so we never treat foreign history entries as ours. */
export const DC_NAV_MARKER = "dreamcatcherNav" as const;

export type DcNavView = "home" | "editor";

export type DcNavState = {
  [DC_NAV_MARKER]: true;
  view: DcNavView;
  projectId?: string | null;
};

export function isDcNavState(state: unknown): state is DcNavState {
  if (!state || typeof state !== "object") return false;
  const s = state as Record<string, unknown>;
  return (
    s[DC_NAV_MARKER] === true &&
    (s.view === "home" || s.view === "editor")
  );
}

export function readNavState(
  state: unknown = window.history.state,
): DcNavState | null {
  return isDcNavState(state) ? state : null;
}

function currentUrl(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

/** Tag the boot entry as DreamCatcher home so later back() stays in-app. */
export function ensureHomeHistoryEntry(): void {
  if (typeof window === "undefined") return;
  if (isDcNavState(window.history.state)) return;
  window.history.replaceState(
    { [DC_NAV_MARKER]: true, view: "home" } satisfies DcNavState,
    "",
    currentUrl(),
  );
}

export function pushEditorHistory(projectId: string): void {
  if (typeof window === "undefined" || !projectId) return;
  const cur = readNavState();
  if (cur?.view === "editor" && cur.projectId === projectId) return;
  window.history.pushState(
    {
      [DC_NAV_MARKER]: true,
      view: "editor",
      projectId,
    } satisfies DcNavState,
    "",
    currentUrl(),
  );
}

export function pushHomeHistory(): void {
  if (typeof window === "undefined") return;
  const cur = readNavState();
  if (cur?.view === "home") return;
  window.history.pushState(
    { [DC_NAV_MARKER]: true, view: "home" } satisfies DcNavState,
    "",
    currentUrl(),
  );
}

/** Close active project and show homepage (no history mutation). */
export async function applyHomeNavigation(): Promise<void> {
  await useProjectStore.getState().closeProject();
  void useBibleStore.getState().loadForProject(null);
  useShellStore.getState().goHome();
}

/**
 * True when history.back() is safe: current entry is our editor for this
 * project (so Forward can restore it) and we are not at the first entry.
 */
export function canHistoryBackToHome(projectId?: string | null): boolean {
  if (typeof window === "undefined") return false;
  const cur = readNavState();
  if (!cur || cur.view !== "editor") return false;
  if (projectId != null && cur.projectId != null && cur.projectId !== projectId) {
    return false;
  }
  // Avoid leaving the Vite/Tauri origin: only back when we know we pushed
  // over a prior same-document entry (length > 1 after ensureHome + push).
  return window.history.length > 1;
}

/**
 * Go home with history awareness.
 * Prefer history.back() when the current entry is our same-project editor so
 * browser Forward restores the editor; otherwise apply home + pushState.
 */
export function navigateToHome(options?: { projectId?: string | null }): void {
  const projectId =
    options?.projectId !== undefined
      ? options.projectId
      : useProjectStore.getState().activeProjectId;

  if (canHistoryBackToHome(projectId)) {
    window.history.back();
    return;
  }

  void (async () => {
    await applyHomeNavigation();
    pushHomeHistory();
  })();
}

/**
 * openEditor + pushState for a project already loaded into the store. No-op
 * when a newer open/create/close superseded it (the store holds another
 * project), so a slow open never shows the editor for the wrong book.
 */
export function openEditorWithHistory(projectId: string): void {
  if (useProjectStore.getState().activeProjectId !== projectId) return;
  useShellStore.getState().openEditor();
  pushEditorHistory(projectId);
}

/** Apply a history state (popstate / restore). */
export async function applyNavState(state: unknown): Promise<void> {
  const nav = readNavState(state);
  if (nav?.view === "editor" && nav.projectId) {
    try {
      await useProjectStore.getState().openProject(nav.projectId);
    } catch (err) {
      // e.g. Back/Forward to a project deleted since: go home, don't strand.
      console.warn("openProject from history failed", err);
      toast("Couldn't open that project — it may have been deleted.", "error");
      await applyHomeNavigation();
      if (typeof window !== "undefined") {
        window.history.replaceState(
          { [DC_NAV_MARKER]: true, view: "home" } satisfies DcNavState,
          "",
          currentUrl(),
        );
      }
      return;
    }
    // Superseded by a newer navigation: leave the view to that one.
    if (useProjectStore.getState().activeProjectId !== nav.projectId) return;
    useShellStore.getState().openEditor();
    return;
  }
  await applyHomeNavigation();
}

/** Boot: seed home history + listen for Back/Forward. Wire from App. */
export function useNavigationHistory(): void {
  useEffect(() => {
    ensureHomeHistoryEntry();
    const onPopState = (event: PopStateEvent) => {
      void applyNavState(event.state);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
}
