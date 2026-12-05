import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toggleTypewriter } from "@/lib/typewriterToggle";
import { useVersionsStore } from "@/stores/versionsStore";
import { usePovStore } from "@/stores/povStore";
import { exportActiveProjectManuscript } from "@/domain/export/exportManuscript";
import { IMPORT_FILE_ACCEPT } from "@/domain/import/accept";
import {
  ContinuityCoachPanel,
  openContinuityCoachPanel,
} from "@/components/continuity/ContinuityCoachPanel";
import { OverlayDialog, useOverlayPresence } from "@/components/ui/OverlayDialog";
import { navigateToHome } from "@/lib/navigationHistory";
import { cn } from "@/lib/utils";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDraftStore } from "@/stores/draftStore";
import { useFindReplaceStore } from "@/stores/findReplaceStore";
import { useStoryToolsStore } from "@/stores/storyToolsStore";
import { useProjectStore } from "@/stores/projectStore";
import { useRecycleStore } from "@/stores/recycleStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";
import { usePromiseTrackerStore } from "@/stores/promiseTrackerStore";
import { useWorldMapStore } from "@/stores/worldMapStore";

type PaletteAction = {
  id: string;
  label: string;
  hint?: string;
  keywords?: string;
  run: () => void | Promise<void>;
};

type CommandPaletteProps = {
  open: boolean;
  onClose: () => void;
};

/** After a command opens a panel/menu, move keyboard focus into it (a11y: focus was left on <body>). */
export function focusNewestSurface(delay = 80) {
  window.setTimeout(() => {
    const surfaces = Array.from(
      document.querySelectorAll<HTMLElement>('[role="dialog"],[role="alertdialog"],[role="menu"]'),
    ).filter((el) => el.getClientRects().length > 0);
    const top = surfaces[surfaces.length - 1];
    if (!top || top.contains(document.activeElement)) return;
    const target = top.querySelector<HTMLElement>(
      'input:not([disabled]),textarea:not([disabled]),select:not([disabled]),button:not([disabled]),[href],[tabindex]:not([tabindex="-1"]),[role="menuitem"]:not([aria-disabled="true"])',
    );
    (target ?? top).focus?.();
  }, delay);
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const presence = useOverlayPresence(open);
  const tutorialOpen = useShellStore((s) => s.tutorialOpen);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const actions = useMemo((): PaletteAction[] => {
    return [
      {
        id: "home",
        label: "Go to Home",
        keywords: "homepage projects",
        run: () => navigateToHome(),
      },
      {
        id: "focus",
        label: "Toggle focus mode",
        hint: "F11",
        keywords: "fullscreen hide sidebars",
        run: () => useShellStore.getState().toggleFocusMode(),
      },
      {
        id: "typewriter",
        label: "Toggle typewriter scrolling",
        hint: "Ctrl+Shift+T",
        keywords: "focus centre center current line scroll",
        run: () => toggleTypewriter(),
      },
      {
        id: "bible",
        label: "Open Story Bible",
        hint: "Ctrl+B",
        keywords: "characters world plot",
        run: () => useBibleStore.getState().openModal(),
      },
      {
        id: "settings",
        label: "Open Settings",
        keywords: "ai theme appearance",
        run: () => useSettingsStore.getState().openTo("appearance"),
      },
      {
        id: "settings-ai",
        label: "Settings → AI & Models",
        keywords: "ollama grok key",
        run: () => useSettingsStore.getState().openTo("ai"),
      },
      {
        id: "settings-data",
        label: "Settings → Data (Export / Import)",
        keywords: "backup manuscript docx",
        run: () => useSettingsStore.getState().openTo("data"),
      },
      {
        id: "settings-backups",
        label: "Settings → Backups",
        keywords: "backup restore snapshot save",
        run: () => useSettingsStore.getState().openTo("backups"),
      },
      {
        id: "shortcuts",
        label: "Keyboard Shortcuts",
        keywords: "hotkeys keys bindings keymap",
        run: () => useSettingsStore.getState().openTo("shortcuts"),
      },
      {
        id: "help",
        label: "Help",
        keywords: "help dialog tutorial support",
        run: () => useShellStore.getState().setHelpOpen(true),
      },
      {
        id: "replay-tutorial",
        label: "Replay tutorial",
        keywords: "onboarding first run help tour guide",
        run: () => useShellStore.getState().setTutorialOpen(true),
      },
      {
        id: "find-replace",
        label: "Find & Replace in project",
        hint: "Ctrl+F",
        keywords: "search replace mass edit bible documents",
        run: () => {
          if (!useProjectStore.getState().activeProjectId) {
            toast("Open a project first", "error");
            return;
          }
          useFindReplaceStore.getState().openModal();
        },
      },
      ...(["docx", "pdf", "md", "txt", "epub"] as const).map((format) => ({
        id: `export-${format}`,
        label: `Export chapters as .${format}`,
        keywords: "manuscript chapter headings docx pdf markdown text epub",
        run: async () => {
          const path = await exportActiveProjectManuscript(format);
          toast(`Exported .${format}: ${path}`, "success");
        },
      })),
      {
        id: "import",
        label: "Import project or manuscript…",
        keywords: "restore open archive docx pdf txt markdown",
        run: () => fileRef.current?.click(),
      },
      {
        id: "draft",
        label: "Open First Draft / Scenes",
        keywords: "chapter generate",
        run: () => useDraftStore.getState().setPanelOpen(true),
      },
      {
        id: "canvas",
        label: "Open Canvas",
        keywords: "board outline",
        run: () => useCanvasStore.getState().setBoardOpen(true),
      },
      {
        id: "worldmap",
        label: "Open World Map",
        keywords: "places locations journey geography map",
        run: () => useWorldMapStore.getState().setPanelOpen(true),
      },
      {
        id: "plugins",
        label: "Open Story Tools",
        keywords: "curated tools",
        run: () => useStoryToolsStore.getState().setPanelOpen(true),
      },
      {
        id: "chapter-versions",
        label: "Chapter versions (snapshots)…",
        keywords: "snapshot history compare restore version undo",
        run: () => {
          const id = useProjectStore.getState().activeDocumentId;
          if (id) useVersionsStore.getState().open(id);
        },
      },
      {
        id: "change-pov",
        label: "Change point of view…",
        keywords: "pov first person third person narrator tense",
        run: () => usePovStore.getState().setPanelOpen(true),
      },
      {
        id: "recycle",
        label: "Open Recycling Bin",
        keywords: "trash deleted restore undelete",
        run: () => useRecycleStore.getState().setPanelOpen(true),
      },
      {
        id: "promise",
        label: "Open Promise tracker",
        keywords: "promises foreshadowing payoff continuity",
        run: () => usePromiseTrackerStore.getState().setPanelOpen(true),
      },
      {
        id: "write",
        label: "Open Write tool",
        run: () => useShellStore.getState().setOpenTool("write"),
      },
      {
        id: "rewrite",
        label: "Open Rewrite tool",
        run: () => useShellStore.getState().setOpenTool("rewrite"),
      },
      {
        id: "analyze",
        label: "Analyze Story…",
        keywords: "bible style canvas draft world map extract autofill import",
        run: () =>
          useAnalyzeStore.getState().openPanel({ scope: "project" }),
      },
      {
        id: "cleanup",
        label: "Clean up manuscript…",
        keywords: "spelling dictation grammar typos fix chapters first-time cleanup",
        run: () => {
          const projectId = useProjectStore.getState().activeProjectId;
          if (!projectId) {
            toast("Open a project first", "info");
            return;
          }
          const cleanup = useFirstTimeCleanupStore.getState();
          // offer() resets the flow — never abort a cleanup already underway.
          if (cleanup.phase !== "idle") {
            toast("Cleanup is already open", "info");
            return;
          }
          cleanup.offer(projectId);
        },
      },
      {
        id: "continuity",
        label: "Continuity Coach",
        keywords: "continuity contradictions bible questions flags advice",
        run: () => {
          openContinuityCoachPanel();
        },
      },
      {
        id: "new-project",
        label: "New project",
        hint: "Ctrl+N",
        run: () => {
          useShellStore.getState().setNewProjectOpen(true);
        },
      },
      {
        id: "whats-new",
        label: "What's new",
        keywords: "changelog release notes updates",
        run: () => useShellStore.getState().setWhatsNewOpen(true),
      },
      {
        id: "about",
        label: "About DreamCatcher",
        run: () => useShellStore.getState().setAboutOpen(true),
      },
    ];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => {
      const hay = `${a.label} ${a.keywords ?? ""} ${a.hint ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [actions, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 10);
  }, [open]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const action = filtered[index];
        if (action) void runAction(action);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, index, onClose]);

  const runAction = async (action: PaletteAction) => {
    onClose();
    try {
      await action.run();
      focusNewestSurface();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Command failed", "error");
    }
  };

  return (
    <>
      {presence.mounted && (
    <OverlayDialog
      open={open}
      onClose={onClose}
      onExited={presence.onExited}
      labelledBy="dc-command-palette-input"
      zClass="z-[var(--dc-z-modal)]"
      frameClassName={
        tutorialOpen
          ? "items-start justify-center p-4 pt-10"
          : "items-center justify-center p-4"
      }
      panelClassName="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] shadow-2xl"
    >
        <input
          id="dc-command-palette-input"
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Command palette"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls="dc-command-palette-list"
          aria-activedescendant={filtered[index] ? `dc-cmd-${filtered[index].id}` : undefined}
          placeholder="Type a command…"
          className="w-full border-b border-[var(--dc-border)] bg-transparent px-4 py-3 text-sm outline-none"
        />
        <ul id="dc-command-palette-list" role="listbox" aria-label="Commands" className="max-h-72 overflow-auto p-1">
          {filtered.length === 0 && (
            <li role="presentation" aria-live="polite" className="px-3 py-6 text-center text-sm text-[var(--dc-ink-muted)]">
              No matching commands
            </li>
          )}
          {filtered.map((a, i) => (
            <li key={a.id} role="presentation">
              <div
                id={`dc-cmd-${a.id}`}
                role="option"
                aria-selected={i === index}
                ref={i === index ? (el) => el?.scrollIntoView?.({ block: "nearest" }) : undefined}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm",
                  i === index ? "bg-[var(--dc-tool-bar)]" : "hover:bg-[var(--dc-hover-fill)]",
                )}
                onMouseEnter={() => setIndex(i)}
                onClick={() => void runAction(a)}
              >
                <span>{a.label}</span>
                {a.hint && (
                  <span className="font-mono text-xs text-[var(--dc-ink-muted)]">
                    {a.hint}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="border-t border-[var(--dc-border)] px-3 py-2 text-xs text-[var(--dc-ink-muted)]">
          Ctrl/Cmd+K · Esc to close · API keys never included in exports
        </p>
    </OverlayDialog>
      )}
      {/* Outside the dialog: the palette closes before the picker returns, so
          the input must stay mounted or the chosen file is dropped (QA r3). */}
      <input
        ref={fileRef}
        type="file"
        accept={IMPORT_FILE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          void import("@/domain/import/importAnyFile")
            .then(({ importAnyFile, importSuccessMessage }) => importAnyFile(file).then((result) => ({ result, importSuccessMessage })))
            .then(({ result, importSuccessMessage }) =>
              toast(importSuccessMessage(result), "success", {
                ttlMs: 9000,
                action: {
                  label: "Analyze Story",
                  onClick: () =>
                    useAnalyzeStore.getState().openPanel({ scope: "project" }),
                },
              }),
            )
            .catch((err) =>
              toast(err instanceof Error ? err.message : "Import failed", "error"),
            );
        }}
      />
    </>
  );
}

/** Global Ctrl/Cmd+K listener host. */
export function CommandPaletteHost() {
  const [open, setOpen] = useState(false);
  const onClose = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <CommandPalette open={open} onClose={onClose} />
      <ContinuityCoachPanel />
    </>
  );
}
