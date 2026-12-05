import { useEffect } from "react";
import { CenterEditor } from "@/components/editor/CenterEditor";
import { NewProjectHost } from "@/components/homepage/NewProjectDialog";
import { ThreeColumn } from "@/components/layout/ThreeColumn";
import { EditorTopBar } from "@/components/shell/EditorTopBar";
import { installTypingFade } from "@/lib/typingFade";
import { StatusBadge } from "@/components/shell/StatusBadge";
import { ToolBar } from "@/components/shell/ToolBar";
import { LeftSidebar } from "@/components/sidebar-left/LeftSidebar";
import { RightSidebar } from "@/components/sidebar-right/RightSidebar";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";
import { getActiveEditor } from "@/lib/editorRegistry";

export function EditorWorkspace() {
  const focusMode = useShellStore((s) => s.focusMode);
  useEffect(() => installTypingFade(() => useShellStore.getState().focusMode), []);
  const leftSidebarCollapsed = useShellStore((s) => s.leftSidebarCollapsed);
  const rightSidebarCollapsed = useShellStore((s) => s.rightSidebarCollapsed);
  const leftWidth = useShellStore((s) => s.leftWidth);
  const rightWidth = useShellStore((s) => s.rightWidth);
  const setLeftWidth = useShellStore((s) => s.setLeftWidth);
  const setRightWidth = useShellStore((s) => s.setRightWidth);
  const setLeftSidebarCollapsed = useShellStore((s) => s.setLeftSidebarCollapsed);
  const setRightSidebarCollapsed = useShellStore(
    (s) => s.setRightSidebarCollapsed,
  );
  const setOpenTool = useShellStore((s) => s.setOpenTool);
  const projectName = useProjectStore((s) => s.activeProject()?.name ?? "");

  return (
    <div
      className="dc-gradient-bg h-screen p-1.5"
      onClick={(e) => {
        // Portaled menus (selection tools, submenus, toolbar panels) bubble
        // through the React tree. A click inside one must not dismiss the
        // tool it just opened.
        const target = e.target;
        if (
          target instanceof Element &&
          target.closest("[data-floating-layer], [data-anchored-menu], [data-submenu]")
        ) {
          return;
        }
        setOpenTool(null);
      }}
    >
      {/* First Tab stop: jump past the toolbar and the chapter list. */}
      <a
        href="#dc-main"
        className="dc-skip-link"
        onClick={(e) => {
          e.preventDefault();
          const editor = getActiveEditor();
          if (editor && !editor.isDestroyed) editor.commands.focus();
          else document.getElementById("dc-main")?.focus();
        }}
      >
        Skip to manuscript
      </a>
      <div className="dc-sans flex h-full flex-col overflow-hidden rounded-xl bg-[var(--dc-surface)]">
      <div className="dc-fade-on-type" onClick={(e) => e.stopPropagation()}>
        <EditorTopBar tools={<ToolBar />} />
      </div>

      <ThreeColumn
        focusMode={focusMode}
        leftCollapsed={leftSidebarCollapsed}
        rightCollapsed={rightSidebarCollapsed}
        leftWidth={leftWidth}
        rightWidth={rightWidth}
        onLeftWidthChange={setLeftWidth}
        onRightWidthChange={setRightWidth}
        onExpandLeft={() => setLeftSidebarCollapsed(false)}
        onExpandRight={() => setRightSidebarCollapsed(false)}
        left={<LeftSidebar />}
        center={
          <>
            {/* The page's one level-one heading (the visible title is an input). */}
            <h1 className="sr-only">{projectName || "Manuscript"}</h1>
            <CenterEditor />
          </>
        }
        right={<RightSidebar />}
      />

      <div className="dc-fade-on-type">
        <StatusBadge />
      </div>
      </div>
      <NewProjectHost />
    </div>
  );
}
