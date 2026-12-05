/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { startup, openLogFolder } = vi.hoisted(() => ({
  startup: vi.fn(),
  openLogFolder: vi.fn(async () => undefined),
}));

vi.mock("@/domain/crash/client", () => ({
  crashStartup: () => startup(),
  openLogFolder: () => openLogFolder(),
}));

import { CrashRecoveryNote } from "@/components/shell/CrashRecoveryNote";

afterEach(() => {
  cleanup();
  startup.mockReset();
  openLogFolder.mockClear();
});

describe("crash recovery note", () => {
  it("shows the backup time and can be dismissed", async () => {
    startup.mockResolvedValue({
      unexpected: true,
      lastBackupAt: "2026-10-18T08:10:00Z",
      lastError: "disk full",
    });
    render(<CrashRecoveryNote />);
    const note = await screen.findByTestId("crash-recovery-note");
    expect(note.textContent).toMatch(
      /DreamCatcher closed unexpectedly\. Your work was backed up at 2026-10-18 \d{2}:10/,
    );
    expect(note.textContent).not.toMatch(/manuscript|sk-/);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("crash-recovery-note")).toBeNull();
  });

  it("does not invent a backup time", async () => {
    startup.mockResolvedValue({
      unexpected: true,
      lastBackupAt: null,
      lastError: null,
    });
    render(<CrashRecoveryNote />);
    const note = await screen.findByTestId("crash-recovery-note");
    expect(note.textContent).toContain("DreamCatcher closed unexpectedly.");
    expect(note.textContent).not.toContain("backed up at");
  });

  it("stays quiet after a clean exit", async () => {
    startup.mockResolvedValue({
      unexpected: false,
      lastBackupAt: "2026-10-18T08:10:00Z",
      lastError: null,
    });
    render(<CrashRecoveryNote />);
    await Promise.resolve();
    expect(screen.queryByTestId("crash-recovery-note")).toBeNull();
  });
});
