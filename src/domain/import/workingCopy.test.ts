/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));

import { fileStem, parentFolder, saveWorkingCopy, useWorkingCopySettings } from "@/domain/import/workingCopy";

describe("import working copy (tester round, item 17)", () => {
  beforeEach(() => {
    invoke.mockReset();
    useWorkingCopySettings.setState({ enabled: true, folder: null });
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  });

  it("saves next to the original by default — a new numbered file, never the original", async () => {
    invoke.mockResolvedValue("/home/d/Books/Harvest — DreamCatcher V1.md");
    const p = await saveWorkingCopy({ sourcePath: "/home/d/Books/Harvest.docx", sourceName: "Harvest.docx", markdown: "# Harvest" });
    expect(invoke).toHaveBeenCalledWith("write_working_copy", { dir: "/home/d/Books", stem: "Harvest", contents: "# Harvest" });
    expect(p).not.toBe("/home/d/Books/Harvest.docx");
  });

  it("uses the chosen folder when set, and does nothing when turned off", async () => {
    invoke.mockResolvedValue("x");
    useWorkingCopySettings.getState().setFolder("/home/d/Drafts");
    await saveWorkingCopy({ sourcePath: "/home/d/Books/Harvest.docx", sourceName: "Harvest.docx", markdown: "m" });
    expect(invoke.mock.calls[0]![1]).toMatchObject({ dir: "/home/d/Drafts" });
    useWorkingCopySettings.getState().setEnabled(false);
    invoke.mockClear();
    expect(await saveWorkingCopy({ sourceName: "a.md", markdown: "m" })).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("path helpers", () => {
    expect(parentFolder("/a/b/c.md")).toBe("/a/b");
    expect(parentFolder(null)).toBeNull();
    expect(fileStem("/a/My Book.final.docx")).toBe("My Book.final");
  });
});
