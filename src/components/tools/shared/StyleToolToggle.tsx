import { useState } from "react";
import { formatCloseness, type StyleToolId } from "@/domain/style/profile";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";

const TOOL_LABEL: Record<StyleToolId, string> = {
  write: "Write",
  rewrite: "Rewrite",
  expand: "Expand",
  describe: "Describe",
  brainstorm: "Brainstorm",
};

/**
 * Per-tool switch for the project style profile. It stays usable when local
 * AI is off; generation buttons keep their own offline hint.
 */
export function StyleToolToggle({ tool }: { tool: StyleToolId }) {
  const data = useBibleStore((s) => s.data);
  const setData = useBibleStore((s) => s.setData);
  const openModal = useBibleStore((s) => s.openModal);
  const profile = data.styleProfile;
  const [report, setReport] = useState<string[] | null>(null);
  const checked = Boolean(profile?.tools[tool]);

  const onToggle = (on: boolean) => {
    if (!profile) return;
    setData({
      ...data,
      styleProfile: { ...profile, tools: { ...profile.tools, [tool]: on } },
    });
  };

  const howClose = () => {
    if (!profile) return;
    const card = useHistoryStore
      .getState()
      .cards.find((c) => c.tool === tool && c.status === "complete" && c.content.trim());
    if (!card) {
      setReport([`No ${TOOL_LABEL[tool]} passage yet. Generate one, then check again.`]);
      return;
    }
    void import("@/domain/style/fromSamples").then(({ scorePassage }) => {
      setReport(formatCloseness(scorePassage(card.content, profile)));
    });
  };

  return (
    <div className="space-y-1" data-testid={`style-toggle-${tool}`}>
      <label className="flex items-center gap-2 text-xs text-[var(--dc-ink)]">
        <input
          type="checkbox"
          checked={checked}
          disabled={!profile}
          onChange={(e) => onToggle(e.target.checked)}
        />
        Use my style
      </label>
      {!profile ? (
        <button
          type="button"
          className="text-xs font-medium text-[var(--dc-accent-text)] underline-offset-2 hover:underline"
          onClick={() => openModal("overview")}
        >
          Set up Match My Style
        </button>
      ) : (
        <button
          type="button"
          className="text-xs font-medium text-[var(--dc-accent-text)] underline-offset-2 hover:underline"
          onClick={howClose}
        >
          How close?
        </button>
      )}
      {profile && !profile.enabled && (
        <p className="text-xs leading-snug text-[var(--dc-ink-muted)]">
          The style profile is off. Turn it on in the Story Bible.
        </p>
      )}
      {report && (
        <ul className="max-h-36 space-y-1 overflow-auto text-xs leading-snug text-[var(--dc-ink-muted)]">
          {report.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
