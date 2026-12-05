import { useEffect, useRef, useState } from "react";
import { sanitizeTrustedHosts } from "@/domain/security/urlAllowlist";
import { useSettingsStore } from "@/stores/settingsStore";

/**
 * Settings → AI → Custom → Trusted custom hosts (SEC-001).
 *
 * The textarea edits a local draft so typing (new lines, half-typed hosts)
 * is never re-scrubbed per keystroke. The draft is saved through
 * `setCustomBaseUrlAllowlist` on blur — or on unmount if Settings closes
 * while the box has focus. Entries the sanitizer drops are named inline with
 * the reason: live while typing, and from the store after save / load.
 */
export function TrustedHostsField() {
  const saved = useSettingsStore((s) => s.customBaseUrlAllowlist);
  const savedDropped = useSettingsStore((s) => s.customBaseUrlAllowlistDropped);
  const setAllowlist = useSettingsStore((s) => s.setCustomBaseUrlAllowlist);

  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  draftRef.current = draft;

  const commit = (text: string) => {
    setAllowlist(text.split(/\r?\n/));
  };

  // Settings can close (Esc) while the textarea still has focus; don't lose it.
  useEffect(
    () => () => {
      if (draftRef.current !== null) {
        useSettingsStore
          .getState()
          .setCustomBaseUrlAllowlist(draftRef.current.split(/\r?\n/));
      }
    },
    [],
  );

  const editing = draft !== null;
  const dropped = editing
    ? sanitizeTrustedHosts(draft.split(/\r?\n/)).dropped
    : savedDropped;

  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">Trusted custom hosts</span>
      <textarea
        aria-label="Trusted custom hosts"
        aria-describedby={
          dropped.length ? "dc-trusted-hosts-help dc-trusted-hosts-dropped" : "dc-trusted-hosts-help"
        }
        className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 font-mono text-xs"
        rows={3}
        value={editing ? draft : saved.join("\n")}
        onFocus={() => setDraft(saved.join("\n"))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => {
          commit(e.target.value);
          setDraft(null);
        }}
        placeholder={"llm.mycompany.com\napi.example.net"}
      />
      <span
        id="dc-trusted-hosts-help"
        data-testid="trusted-hosts-help"
        className="mt-1 block text-xs text-[var(--dc-ink-muted)]"
      >
        Exact hostnames only, one per line (e.g. llm.mycompany.com) — no
        https://, port, path or wildcards. Needed only for https hosts not on
        the built-in list; localhost / 127.0.0.1 always work and need no entry.
        IP addresses (LAN, 169.254.x.x, IPv6), .local names and cloud-metadata
        hosts can&apos;t be trusted and are dropped when you leave this box.
      </span>
      {dropped.length > 0 && (
        <span
          id="dc-trusted-hosts-dropped"
          data-testid="trusted-hosts-dropped-note"
          role="status"
          className="dc-banner-warn mt-2 block rounded-md px-2 py-1.5 text-xs"
        >
          <span className="font-medium">
            {editing ? "Won't be saved:" : "Not saved:"}
          </span>
          <ul className="mt-0.5 list-none space-y-0.5">
            {dropped.map((d) => (
              <li key={d.entry}>
                <code className="font-mono">{d.entry}</code>: {d.reason}
              </li>
            ))}
          </ul>
        </span>
      )}
    </label>
  );
}
