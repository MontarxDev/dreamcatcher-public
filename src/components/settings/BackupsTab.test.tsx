/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { listBackups, previewBackup, restoreBackupCopy } = vi.hoisted(() => ({
  listBackups: vi.fn(async () => ({
    items: [
      {
        id: "p/1.abc.dcbackup",
        projectId: "p",
        projectName: "Novel",
        takenAt: "2026-10-18T08:10:00Z",
        takenAtMs: 1,
        wordCount: 120,
        chapterCount: 2,
        bytes: 2048,
        day: "2026-10-18",
      },
    ],
    totalBytes: 2048,
  })),
  previewBackup: vi.fn(async (_id: string) => ({
    id: "p/1.abc.dcbackup",
    projectName: "Novel",
    takenAt: "2026-10-18T08:10:00Z",
    wordCount: 120,
    chapterCount: 2,
    chapters: [
      {
        title: "One",
        wordCount: 4,
        body: "<p>Once upon a time</p>",
        inBin: false,
      },
    ],
  })),
  restoreBackupCopy: vi.fn(async (_id: string) => ({
    id: "copy",
    name: "Novel (restored 2026-10-18 08:10)",
    createdAt: "",
    updatedAt: "",
    wordCount: 120,
  })),
}));

vi.mock("@/domain/backup/client", async () => {
  const actual = await vi.importActual<typeof import("@/domain/backup/client")>(
    "@/domain/backup/client",
  );
  return {
    ...actual,
    listBackups: () => listBackups(),
    previewBackup: (id: string) => previewBackup(id),
    restoreBackupCopy: (id: string) => restoreBackupCopy(id),
    takeBackup: vi.fn(async () => ({
      written: 1,
      skipped: 0,
      warnings: [],
      lastTakenAt: "2026-10-18T08:10:00Z",
      totalBytes: 2048,
    })),
    openBackupsFolder: vi.fn(async () => undefined),
    pickBackupDirectory: vi.fn(async () => null),
    importBackupText: vi.fn(),
  };
});

vi.mock("@/stores/projectStore", () => ({
  useProjectStore: {
    getState: () => ({ loadProjects: vi.fn(async () => undefined) }),
  },
}));

import { BackupsTab } from "@/components/settings/BackupsTab";
import { useConfirmStore } from "@/stores/confirmStore";

afterEach(() => {
  cleanup();
  restoreBackupCopy.mockClear();
  useConfirmStore.getState().respond(false);
});

describe("Backups settings", () => {
  it("lists a backup and restores it as a copy only after confirm", async () => {
    render(<BackupsTab />);
    expect(await screen.findByText("Novel")).toBeTruthy();
    expect(screen.getByText(/120 words/)).toBeTruthy();
    expect(screen.getByText(/2 chapters/)).toBeTruthy();
    expect(screen.getByTestId("backup-size").textContent).toContain("2.0 KB");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const box = await screen.findByLabelText("Backup chapter text");
    expect((box as HTMLTextAreaElement).value).toBe("Once upon a time");
    expect((box as HTMLTextAreaElement).readOnly).toBe(true);
    fireEvent.click(screen.getAllByRole("button", { name: "Restore as copy" })[0]!);
    const ask = useConfirmStore.getState().request;
    expect(ask?.description).toContain("creates a new project");
    expect(ask?.description).toContain("left untouched");
    expect(restoreBackupCopy).not.toHaveBeenCalled();
    useConfirmStore.getState().respond(false);
    await Promise.resolve();
    expect(restoreBackupCopy).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Restore as copy" })[0]!);
    useConfirmStore.getState().respond(true);
    await vi.waitFor(() =>
      expect(restoreBackupCopy).toHaveBeenCalledWith("p/1.abc.dcbackup"),
    );
  });
});
