import { useEffect, useRef, useState, type ReactNode } from "react";
import { cloudBaseUrlRejection } from "@/domain/security/urlAllowlist";
import { useSettingsStore } from "@/stores/settingsStore";

/**
 * Settings → AI → Custom → Base URL (SEC-001).
 *
 * Same pattern as TrustedHostsField: the input edits a local draft, so a URL
 * can be typed key by key (every partial value like "h" or "https://llm" is
 * invalid and used to be refused per keystroke, leaving the box stuck). The
 * draft is validated and saved on Enter, on blur, or when Settings closes
 * while the field has focus. A refused value is named with the reason; the
 * box always shows the Base URL actually in effect when not being edited.
 */
export function BaseUrlField() {
  const saved = useSettingsStore((s) => s.customBaseUrl);
  const allowlist = useSettingsStore((s) => s.customBaseUrlAllowlist);
  const refused = useSettingsStore((s) => s.customBaseUrlRefused);
  const setBaseUrl = useSettingsStore((s) => s.setCustomBaseUrl);

  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  draftRef.current = draft;

  /** Validate + save the pending draft (no-op when nothing was edited). */
  const commit = () => {
    const d = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (d === null) return;
    if (d.trim() === useSettingsStore.getState().customBaseUrl) return;
    setBaseUrl(d);
  };

  // Settings can close (Esc / ✕) while the field still has focus.
  useEffect(
    () => () => {
      const d = draftRef.current;
      if (d !== null && d.trim() !== useSettingsStore.getState().customBaseUrl) {
        useSettingsStore.getState().setCustomBaseUrl(d);
      }
    },
    [],
  );

  const editing = draft !== null;
  const pending = editing && draft.trim() !== saved;
  const savedProblem = saved ? cloudBaseUrlRejection(saved, allowlist) : null;

  let note: { tone: "muted" | "warn"; body: ReactNode } | null = null;
  if (pending) {
    note = {
      tone: "muted",
      body: "Not saved yet — press Enter or leave the field to save.",
    };
  } else if (!editing && refused) {
    note = {
      tone: "warn",
      body: (
        <>
          <span className="font-medium">
            {refused.cleared ? "Base URL cleared:" : "Not saved:"}
          </span>{" "}
          <code className="break-all font-mono">{refused.value}</code>: {refused.reason}.{" "}
          {saved ? (
            <>
              Still using <code className="break-all font-mono">{saved}</code>.
            </>
          ) : (
            "No Base URL saved — the Custom provider can't connect until you enter one."
          )}
        </>
      ),
    };
  } else if (!editing && !saved) {
    note = {
      tone: "warn",
      body: "No Base URL saved — the Custom provider can't connect until you enter one.",
    };
  } else if (!editing && savedProblem) {
    note = {
      tone: "warn",
      body: <>Saved Base URL won&apos;t connect: {savedProblem}.</>,
    };
  }

  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">Base URL</span>
      <input
        aria-label="Base URL"
        aria-describedby={note ? "dc-base-url-help dc-base-url-note" : "dc-base-url-help"}
        aria-invalid={note?.tone === "warn" ? true : undefined}
        className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 font-mono text-xs"
        value={editing ? draft : saved}
        onFocus={() => setDraft(saved)}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        onBlur={commit}
        placeholder="https://api.openai.com/v1"
        spellCheck={false}
        autoComplete="off"
      />
      <span
        id="dc-base-url-help"
        data-testid="base-url-help"
        className="mt-1 block text-xs text-[var(--dc-ink-muted)]"
      >
        Must be https to a built-in provider host (OpenAI, OpenRouter, Together,
        Fireworks, Groq, Azure, …) or to a host listed under Trusted custom
        hosts, or http(s)://127.0.0.1 / localhost for a local proxy. API keys
        are never sent over http://. Saved when you press Enter or leave the
        field.
      </span>
      {note && (
        <span
          id="dc-base-url-note"
          data-testid="base-url-note"
          role="status"
          className={
            note.tone === "warn"
              ? "dc-banner-warn mt-2 block rounded-md px-2 py-1.5 text-xs"
              : "mt-1 block text-xs italic text-[var(--dc-ink-muted)]"
          }
        >
          {note.body}
        </span>
      )}
    </label>
  );
}
