import { useEffect, useRef } from "react";
import { toggleTypewriter } from "@/lib/typewriterToggle";
import { listen } from "@tauri-apps/api/event";
import { installCloseFlush } from "@/lib/flushOnClose";
import { flushAllPendingSaves } from "@/lib/flushPendingSaves";
import {
  createMenuActionDispatcher,
  matchFindShortcut,
  matchMenuShortcut,
  requestAppQuit,
} from "@/lib/menuShortcutFallback";
import { navigateToHome } from "@/lib/navigationHistory";
import { getActiveEditor } from "@/lib/editorRegistry";
import { afterFirstPaint } from "@/lib/afterFirstPaint";
import { restoreLastSession, trackLastSession } from "@/lib/lastSession";
import { useBibleStore } from "@/stores/bibleStore";
import { useFindReplaceStore } from "@/stores/findReplaceStore";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { bootLocalAi } from "@/stores/localAiStore";
import { useProjectStore } from "@/stores/projectStore";
import { useAiSetupFocusStore } from "@/stores/aiSetupFocusStore";
import { useRecycleStore } from "@/stores/recycleStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { useSttStore } from "@/stores/sttStore";

/**
 * Ctrl/Cmd+F / Ctrl/Cmd+H and the Edit-menu Find…/Replace… items: open the
 * project-wide Find & Replace dialog (seeded with a short one-line selection
 * from the draft), or just refocus its field when it is already open.
 */
export function canOpenFindReplace(): boolean {
  return (
    useFindReplaceStore.getState().open ||
    Boolean(useProjectStore.getState().activeProjectId)
  );
}

export function openFindReplace(focus: "find" | "replace"): boolean {
  const fr = useFindReplaceStore.getState();
  if (fr.open) {
    fr.requestFocus(focus);
    return true;
  }
  if (!useProjectStore.getState().activeProjectId) return false;
  const sel = window.getSelection();
  const anchor =
    sel?.anchorNode instanceof Element ? sel.anchorNode : sel?.anchorNode?.parentElement;
  const picked = anchor?.closest(".ProseMirror") ? (sel?.toString() ?? "").trim() : "";
  const seed = picked && picked.length <= 100 && !/[\r\n]/.test(picked) ? picked : undefined;
  fr.openModal(seed, focus);
  return true;
}

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Bridges native menu events + keyboard shortcuts into stores. */
export function useMenuBridge() {
  const openTo = useSettingsStore((s) => s.openTo);
  const loadProjects = useProjectStore((s) => s.loadProjects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const loadForProject = useBibleStore((s) => s.loadForProject);
  const openModal = useBibleStore((s) => s.openModal);
  const refreshOllama = useOllamaStatusStore((s) => s.refresh);
  const refreshCloudKey = useCloudKeyStatusStore((s) => s.refresh);
  const aiMode = useSettingsStore((s) => s.aiMode);
  const cloudProvider = useSettingsStore((s) => s.cloudProvider);
  const localAiOnlyWhileOpen = useSettingsStore((s) => s.localAiOnlyWhileOpen);

  const booted = useRef(false);

  // File-menu actions shared by the native menu events and the Linux/Windows
  // keyboard fallback (the GTK accelerators don't fire reliably on every
  // Linux setup); de-duplicated so one press never runs twice.
  const newProjectRef = useRef<() => void>(() => undefined);
  newProjectRef.current = () => {
    useShellStore.getState().setNewProjectOpen(true);
  };
  const newChapterRef = useRef<() => void>(() => undefined);
  newChapterRef.current = () => {
    const { activeProjectId: id, createDocument } = useProjectStore.getState();
    if (id && useShellStore.getState().view === "editor") {
      void createDocument("Untitled", "document");
    }
  };
  const dispatchMenuActionRef = useRef<
    ReturnType<typeof createMenuActionDispatcher> | null
  >(null);
  if (!dispatchMenuActionRef.current) {
    dispatchMenuActionRef.current = createMenuActionDispatcher({
      "new-project": () => newProjectRef.current(),
      "open-home": () => navigateToHome(),
      quit: () => void requestAppQuit(),
      "focus-mode": () => useShellStore.getState().toggleFocusMode(),
      find: () => void openFindReplace("find"),
      replace: () => void openFindReplace("replace"),
      "new-chapter": () => newChapterRef.current(),
    });
  }
  const dispatchMenuAction = dispatchMenuActionRef.current;

  // I9: flush pending manuscript/Bible saves before the window closes / quits.
  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | null = null;
    void installCloseFlush().then((d) => {
      if (cancelled) d();
      else dispose = d;
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);

  useEffect(() => {
    if (!booted.current) {
      booted.current = true;
      void loadProjects()
        .then(() => restoreLastSession())
        .catch((err) => {
          console.error("Failed to load projects on boot", err);
        });
    }
  }, [loadProjects]);

  useEffect(() => trackLastSession(), []);

  useEffect(() => {
    // DreamCatcher's own local AI: start it with the app when the writer wants
    // it (Rust stops it when the app closes).
    if (!isTauri()) return;
    return afterFirstPaint(() => {
      void bootLocalAi(aiMode, localAiOnlyWhileOpen, () => refreshOllama());
    });
  }, [aiMode, localAiOnlyWhileOpen, refreshOllama]);

  useEffect(() => {
    // Local + hybrid need Ollama; pure cloud skips the poll.
    // After first paint so this health IPC does not queue ahead of opening a project.
    if (aiMode === "cloud") return;
    let interval = 0;
    return afterFirstPaint(() => {
      void refreshOllama();
      interval = window.setInterval(() => void refreshOllama(), 30_000);
      return () => window.clearInterval(interval);
    });
  }, [aiMode, refreshOllama]);

  useEffect(() => {
    // Cloud + hybrid both need key presence for canUseAi(); local ignores keys.
    if (aiMode === "local") return;
    return afterFirstPaint(() => {
      void refreshCloudKey();
    });
  }, [aiMode, cloudProvider, refreshCloudKey]);

  useEffect(() => {
    void loadForProject(activeProjectId);
  }, [activeProjectId, loadForProject]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Ctrl+Q / Ctrl+N / Ctrl+Shift+H (desktop app, not macOS): run the
      // same paths as the File menu — Quit closes via the close-flush.
      if (isTauri()) {
        const action = matchMenuShortcut(
          event,
          typeof navigator !== "undefined" ? navigator.platform : "",
        );
        if (action) {
          event.preventDefault();
          dispatchMenuAction(action);
          return;
        }
      }
      // Ctrl/Cmd+F → Find, Ctrl/Cmd+H → Replace. The page owns the key.
      const findAction = matchFindShortcut(event);
      if (findAction) {
        const t = event.target;
        const inOtherField =
          t instanceof Element &&
          !useFindReplaceStore.getState().open &&
          t.closest("input, textarea, select") !== null;
        if (!inOtherField && canOpenFindReplace()) {
          event.preventDefault();
          dispatchMenuAction(findAction);
          return;
        }
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "t") {
        event.preventDefault();
        if (!event.repeat) toggleTypewriter();
        return;
      }
      if (event.key === "F11") {
        event.preventDefault();
        // Shared with the View-menu accelerator: one press toggles once.
        if (!event.repeat) dispatchMenuAction("focus-mode");
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void flushAllPendingSaves();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        // In a text field / the manuscript, plain Ctrl+B is Bold — don't also
        // pop the Story Bible over it (QA r3). Ctrl+Shift+B opens it anywhere.
        const t = event.target as HTMLElement | null;
        const typing = !!t?.closest?.('[contenteditable="true"],input,textarea');
        if (typing && !event.shiftKey) return;
        event.preventDefault();
        if (useProjectStore.getState().activeProjectId) {
          openModal();
        }
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.code === "Space"
      ) {
        event.preventDefault();
        const stt = useSttStore.getState();
        if (stt.status === "listening") {
          void stt.stop();
        } else if (stt.status !== "transcribing") {
          void stt.startForField("document-editor", { kind: "tiptap" });
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openModal, dispatchMenuAction]);

  useEffect(() => {
    if (!isTauri()) return;

    const unsubs: Array<() => void> = [];
    let cancelled = false;

    void (async () => {
      try {
        unsubs.push(
          await listen("menu://new-project", () => {
            dispatchMenuAction("new-project");
          }),
        );
        unsubs.push(
          await listen("menu://open-home", () => {
            dispatchMenuAction("open-home");
          }),
        );
        unsubs.push(
          await listen("menu://focus-mode", () => {
            dispatchMenuAction("focus-mode");
          }),
        );
        unsubs.push(
          await listen("menu://find", () => {
            dispatchMenuAction("find");
          }),
        );
        unsubs.push(
          await listen("menu://replace", () => {
            dispatchMenuAction("replace");
          }),
        );
        unsubs.push(
          await listen("menu://new-chapter", () => {
            dispatchMenuAction("new-chapter");
          }),
        );
        unsubs.push(
          await listen("menu://shortcuts", () => {
            openTo("shortcuts");
          }),
        );
        unsubs.push(
          await listen("menu://tutorial", () => {
            useShellStore.getState().setTutorialOpen(true);
          }),
        );
        unsubs.push(
          await listen("menu://about", () => {
            openTo("about");
          }),
        );
        unsubs.push(await listen("menu://undo", () => runEditHistory("undo")));
        unsubs.push(await listen("menu://redo", () => runEditHistory("redo")));
        unsubs.push(
          await listen("menu://recycling-bin", () => {
            useRecycleStore.getState().setPanelOpen(true);
          }),
        );
        // AI menu (top bar). It used to hold one disabled line, so it did nothing.
        unsubs.push(
          await listen("menu://ai-setup", () => {
            openTo("ai");
            useAiSetupFocusStore.getState().ask("setup");
          }),
        );
        unsubs.push(
          await listen("menu://ai-test", () => {
            openTo("ai");
            useAiSetupFocusStore.getState().ask("test");
          }),
        );
        unsubs.push(
          await listen("menu://ai-settings", () => {
            openTo("ai");
          }),
        );
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to bind menu events", err);
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [
    dispatchMenuAction,
    openTo,
  ]);
}

/** Edit → Undo / Redo: the manuscript's history, else the focused field's. */
export function runEditHistory(kind: "undo" | "redo"): void {
  const ed = getActiveEditor();
  const active = document.activeElement as HTMLElement | null;
  const inField = !!active?.closest?.("input,textarea") ;
  if (ed && !ed.isDestroyed && !inField) {
    ed.chain().focus()[kind]().run();
    return;
  }
  document.execCommand(kind);
}
