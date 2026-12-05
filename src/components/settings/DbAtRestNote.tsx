import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { requestConfirm } from "@/stores/confirmStore";
import { toast } from "@/stores/toastStore";

type Status = { mode: string; message: string };

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Where the manuscript database sits on disk. Honest when it is not encrypted. */
export function DbAtRestNote() {
  const [message, setMessage] = useState(
    "Manuscript database encryption runs in the desktop app.",
  );
  const [plaintextBackup, setPlaintextBackup] = useState<string | null>(null);

  const load = () => {
    if (!isTauri()) return;
    void invoke<Status>("db_at_rest_status")
      .then((status) => setMessage(status.message))
      .catch(() =>
        setMessage("Couldn't read how the manuscript database is stored."),
      );
    void invoke<string | null>("db_plaintext_backup")
      .then((path) => setPlaintextBackup(path))
      .catch(() => setPlaintextBackup(null));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-1" data-testid="db-at-rest-note">
      <p className="text-xs text-[var(--dc-ink-muted)]">
        {message}
        {plaintextBackup && (
          <>
            {" "}
            <button
              type="button"
              className="underline"
              onClick={() => {
                void (async () => {
                  const ok = await requestConfirm({
                    title: "Delete the pre-encryption copy?",
                    description:
                      "This removes only dreamcatcher.db.pre-sqlcipher. The encrypted manuscript database stays.",
                    confirmLabel: "Delete copy",
                    mode: "generic",
                  });
                  if (!ok) return;
                  try {
                    await invoke("db_delete_plaintext_backup");
                    toast("Deleted the pre-encryption copy", "success");
                    load();
                  } catch (err) {
                    toast(err instanceof Error ? err.message : "Couldn't delete that copy", "error");
                  }
                })();
              }}
            >
              Delete it
            </button>
          </>
        )}
      </p>
    </div>
  );
}
