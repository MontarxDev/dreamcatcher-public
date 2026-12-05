/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@/stores/confirmStore", () => ({ requestConfirm: vi.fn() }));
vi.mock("@/stores/toastStore", () => ({ toast: vi.fn() }));

import { invoke } from "@tauri-apps/api/core";
import { DbAtRestNote } from "@/components/settings/DbAtRestNote";
import { requestConfirm } from "@/stores/confirmStore";

const BACKUP = "/home/writer/.local/share/dreamcatcher/dreamcatcher.db.pre-sqlcipher";
const WITH_FILE = `The manuscript database is encrypted. A plaintext backup from before encryption is kept at ${BACKUP}.`;
const WITHOUT_FILE = "The manuscript database is encrypted. The key is in the system keyring.";

describe("DbAtRestNote plaintext backup", () => {
  beforeEach(() => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    vi.mocked(invoke).mockReset();
    vi.mocked(requestConfirm).mockReset();
  });

  afterEach(() => {
    cleanup();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  it("shows the backup path once, then drops it after the copy is deleted", async () => {
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === "db_at_rest_status") return { mode: "encrypted", message: WITH_FILE };
      if (cmd === "db_plaintext_backup") return BACKUP;
      return null;
    });
    render(<DbAtRestNote />);

    await waitFor(() => {
      expect(screen.getByTestId("db-at-rest-note").textContent).toContain(BACKUP);
    });
    const before = screen.getByTestId("db-at-rest-note").textContent ?? "";
    expect(before.split(BACKUP).length - 1).toBe(1);
    expect(before).not.toContain("A plaintext copy from before encryption is at");
    expect(screen.getByRole("button", { name: "Delete it" })).toBeTruthy();

    vi.mocked(requestConfirm).mockResolvedValue(true);
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === "db_delete_plaintext_backup") return null;
      if (cmd === "db_at_rest_status") return { mode: "encrypted", message: WITHOUT_FILE };
      if (cmd === "db_plaintext_backup") return null;
      return null;
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));

    await waitFor(() => {
      const note = screen.getByTestId("db-at-rest-note").textContent ?? "";
      expect(note).toContain(WITHOUT_FILE);
      expect(note).not.toContain(BACKUP);
    });
    expect(screen.queryByRole("button", { name: "Delete it" })).toBeNull();
  });
});
