import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  closeAllOverlays,
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";

export type AppView = "home" | "editor";

export type MoreToolsSection =
  "menu" | "quickEdit" | "feedback" | "visualize" | "analyze";
export type RightSidebarTab = "history" | "chat";

type ShellState = {
  view: AppView;
  focusMode: boolean;
  leftSidebarCollapsed: boolean;
  rightSidebarCollapsed: boolean;
  leftWidth: number;
  rightWidth: number;
  openTool: string | null;
  moreToolsSection: MoreToolsSection;
  rightSidebarTab: RightSidebarTab;
  /** Bumped whenever something asks to reveal History (narrow windows dot the tab). */
  rightRevealTick: number;
  /** Bumped when the writer explicitly asks for the History/Chat panel (opens the drawer on narrow windows). */
  rightOpenTick: number;
  openRightSidebar: () => void;
  aboutOpen: boolean;
  tutorialOpen: boolean;
  /** Slide to open the tutorial on (skips the intro); consumed by the modal. */
  tutorialStartSlide: string | null;
  openTutorialAt: (slideId: string) => void;
  clearTutorialStartSlide: () => void;
  helpOpen: boolean;
  whatsNewOpen: boolean;
  /** Home’s New-project dialog. Ctrl+N and the command palette open this too. */
  newProjectOpen: boolean;
  setView: (view: AppView) => void;
  toggleFocusMode: () => void;
  setFocusMode: (value: boolean) => void;
  toggleLeftSidebar: () => void;
  toggleRightSidebar: () => void;
  setLeftSidebarCollapsed: (value: boolean) => void;
  setRightSidebarCollapsed: (value: boolean) => void;
  setLeftWidth: (width: number) => void;
  setRightWidth: (width: number) => void;
  setOpenTool: (tool: string | null) => void;
  setMoreToolsSection: (section: MoreToolsSection) => void;
  setRightSidebarTab: (tab: RightSidebarTab) => void;
  goHome: () => void;
  openEditor: () => void;
  setAboutOpen: (open: boolean) => void;
  setTutorialOpen: (open: boolean) => void;
  setHelpOpen: (open: boolean) => void;
  setWhatsNewOpen: (open: boolean) => void;
  setNewProjectOpen: (open: boolean) => void;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Sidebar width limits (px). The chosen widths persist across launches. */
export const LEFT_WIDTH = { min: 180, max: 420, default: 280 } as const;
/** Pre-2026-10 default; a stored 240 means "never resized", so it follows the new default. */
const LEGACY_LEFT_DEFAULT = 240;
export const RIGHT_WIDTH = { min: 240, max: 480, default: 320 } as const;

export const useShellStore = create<ShellState>()(
  persist(
    (set, get) => ({
      view: "home",
      focusMode: false,
      leftSidebarCollapsed: false,
      rightSidebarCollapsed: false,
      leftWidth: LEFT_WIDTH.default,
      rightWidth: RIGHT_WIDTH.default,
      openTool: null,
      moreToolsSection: "menu",
      rightSidebarTab: "history",
      rightRevealTick: 0,
      rightOpenTick: 0,
      openRightSidebar: () =>
        set({
          rightSidebarCollapsed: false,
          rightOpenTick: get().rightOpenTick + 1,
        }),
      aboutOpen: false,
      tutorialOpen: false,
      tutorialStartSlide: null,
      helpOpen: false,
      whatsNewOpen: false,
      newProjectOpen: false,
      setView: (view) => set({ view }),
      toggleFocusMode: () => set({ focusMode: !get().focusMode }),
      setFocusMode: (value) => set({ focusMode: value }),
      toggleLeftSidebar: () =>
        set({ leftSidebarCollapsed: !get().leftSidebarCollapsed }),
      toggleRightSidebar: () =>
        set({ rightSidebarCollapsed: !get().rightSidebarCollapsed }),
      setLeftSidebarCollapsed: (value) => set({ leftSidebarCollapsed: value }),
      setRightSidebarCollapsed: (value) =>
        set(
          value
            ? { rightSidebarCollapsed: true }
            : {
                rightSidebarCollapsed: false,
                rightRevealTick: get().rightRevealTick + 1,
              },
        ),
      setLeftWidth: (width) =>
        set({
          leftWidth: clamp(Math.round(width), LEFT_WIDTH.min, LEFT_WIDTH.max),
        }),
      setRightWidth: (width) =>
        set({
          rightWidth: clamp(
            Math.round(width),
            RIGHT_WIDTH.min,
            RIGHT_WIDTH.max,
          ),
        }),
      setOpenTool: (tool) => {
        const cur = get().openTool;
        if (tool == null) {
          if (cur == null && get().moreToolsSection === "menu") return;
          set({ openTool: null, moreToolsSection: "menu" });
          return;
        }
        if (cur === tool) return;
        set({ openTool: tool });
      },
      setMoreToolsSection: (section) => set({ moreToolsSection: section }),
      setRightSidebarTab: (tab) => set({ rightSidebarTab: tab }),
      goHome: () => {
        closeAllOverlays();
        set({
          view: "home",
          focusMode: false,
          leftSidebarCollapsed: false,
          rightSidebarCollapsed: false,
          openTool: null,
          moreToolsSection: "menu",
          rightSidebarTab: "history",
        });
      },
      openEditor: () =>
        set({
          view: "editor",
          focusMode: false,
        }),
      setAboutOpen: (open) => {
        if (open) closePeerOverlays("about");
        set({ aboutOpen: open });
      },
      setTutorialOpen: (open) => {
        if (open) closePeerOverlays("tutorial");
        set({ tutorialOpen: open });
      },
      openTutorialAt: (slideId) => {
        closePeerOverlays("tutorial");
        set({ tutorialOpen: true, tutorialStartSlide: slideId });
      },
      clearTutorialStartSlide: () => set({ tutorialStartSlide: null }),
      setHelpOpen: (open) => {
        if (open) closePeerOverlays("help");
        set({ helpOpen: open });
      },
      setWhatsNewOpen: (open) => {
        if (open) closePeerOverlays("whatsNew");
        set({ whatsNewOpen: open });
      },
      setNewProjectOpen: (open) => {
        if (open) closePeerOverlays("newProject");
        set({ newProjectOpen: open });
      },
    }),
    {
      name: "dreamcatcher.shell",
      // Only the layout the writer chose is remembered; every overlay, tool and
      // view flag starts fresh.
      partialize: (s) => ({ leftWidth: s.leftWidth, rightWidth: s.rightWidth }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<ShellState>;
        return {
          ...current,
          leftWidth:
            typeof p.leftWidth === "number" && Number.isFinite(p.leftWidth)
              ? p.leftWidth === LEGACY_LEFT_DEFAULT
                ? LEFT_WIDTH.default
                : clamp(p.leftWidth, LEFT_WIDTH.min, LEFT_WIDTH.max)
              : current.leftWidth,
          rightWidth:
            typeof p.rightWidth === "number" && Number.isFinite(p.rightWidth)
              ? clamp(p.rightWidth, RIGHT_WIDTH.min, RIGHT_WIDTH.max)
              : current.rightWidth,
        };
      },
    },
  ),
);

registerOverlayCloser("about", () =>
  useShellStore.getState().setAboutOpen(false),
);
registerOverlayCloser("tutorial", () =>
  useShellStore.getState().setTutorialOpen(false),
);
registerOverlayCloser("help", () =>
  useShellStore.getState().setHelpOpen(false),
);
registerOverlayCloser("whatsNew", () =>
  useShellStore.getState().setWhatsNewOpen(false),
);
registerOverlayCloser("newProject", () =>
  useShellStore.getState().setNewProjectOpen(false),
);
