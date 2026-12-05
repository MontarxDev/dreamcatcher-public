import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type Status = { mode: string; message: string };

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * Tells the writer where API keys live. When the system keyring is down, keys
 * are not written in plaintext: this session only, or a passphrase file.
 */
export function SecretsStorageNote() {
  const [status, setStatus] = useState<Status>({
    mode: "session",
    message: "In this browser session, API keys stay in memory and are not written to disk.",
  });
  const [passphrase, setPassphrase] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const refresh = () => {
    if (!isTauri()) return;
    void invoke<Status>("secrets_storage_status")
      .then(setStatus)
      .catch(() =>
        setStatus({
          mode: "session",
          message:
            "Couldn't read key storage. API keys are not written in plaintext from this screen.",
        }),
      );
  };

  useEffect(() => {
    refresh();
  }, []);

  const savePassphrase = () => {
    setNote(null);
    void invoke("secrets_set_passphrase", { passphrase })
      .then(() => {
        setPassphrase("");
        setNote("Keys saved in an encrypted file for this computer.");
        refresh();
      })
      .catch((err: unknown) => {
        setNote(err instanceof Error ? err.message : "Couldn't save the passphrase.");
      });
  };

  const unlock = () => {
    setNote(null);
    void invoke("secrets_unlock", { passphrase })
      .then(() => {
        setPassphrase("");
        setNote("Keys unlocked for this session.");
        refresh();
      })
      .catch((err: unknown) => {
        setNote(err instanceof Error ? err.message : "Couldn't unlock the keys.");
      });
  };

  const showPassphrase = isTauri() && (status.mode === "session" || status.mode === "locked");

  return (
    <div className="space-y-2" data-testid="secrets-storage-note">
      <p className="text-sm text-[var(--dc-ink-muted)]">{status.message}</p>
      {showPassphrase ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            autoComplete="off"
            aria-label="Key file passphrase"
            className="min-w-[12rem] flex-1 rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 text-sm"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
          />
          {status.mode === "locked" ? (
            <Button type="button" size="sm" variant="outline" onClick={unlock}>
              Unlock
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={savePassphrase}>
              Save encrypted
            </Button>
          )}
        </div>
      ) : null}
      {note ? <p className="text-xs text-[var(--dc-ink-muted)]">{note}</p> : null}
    </div>
  );
}
