/** @vitest-environment happy-dom */
/**
 * Command palette "New project" opens the same naming dialog as Home's New
 * button. It must not create "Untitled Project" on its own.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewProjectHost } from "@/components/homepage/NewProjectDialog";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";

afterEach(() => {
  cleanup();
  useShellStore.setState({ newProjectOpen: false } as never);
});

describe("command palette new project", () => {
  it("opens the naming dialog and waits for a name", () => {
    const createProject = vi.fn();
    useProjectStore.setState({ createProject } as never);
    useShellStore.setState({ newProjectOpen: false } as never);
    render(
      <>
        <CommandPalette open onClose={() => undefined} />
        <NewProjectHost />
      </>,
    );
    fireEvent.click(screen.getByRole("option", { name: /New project/i }));
    expect(createProject).not.toHaveBeenCalled();
    expect(useShellStore.getState().newProjectOpen).toBe(true);
    expect(screen.getByLabelText("Project name")).toBeTruthy();
    expect(screen.getByLabelText(/First chapter title/i)).toBeTruthy();
    expect(screen.getByLabelText(/Genre/i)).toBeTruthy();
  });
});
