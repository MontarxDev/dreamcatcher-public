import { useEffect, useState } from "react";
import { cloudProviderLabel } from "@/ai/connectionStatus";
import { backgroundCloudModel, backgroundModelFailed } from "@/ai/router";
import { DEFAULT_AI_SETTINGS } from "@/ai/types";
import { useSettingsStore } from "@/stores/settingsStore";

type Choice = "auto" | "same" | "custom";

function choiceOf(pref: string): Choice {
  if (pref === "auto" || pref === "same") return pref;
  return "custom";
}

/**
 * Model for quiet (idle) Bible sync on cloud providers: the provider's cheap
 * default, the main model, or a model id. A failing background model falls
 * back to the main model, and is then skipped for the rest of the session
 * (router), so a wrong id costs one failed call, not one per idle run.
 */
export function BibleBackgroundModelField() {
  const pref = useSettingsStore((s) => s.bibleBackgroundModel);
  const setPref = useSettingsStore((s) => s.setBibleBackgroundModel);
  const cloudProvider = useSettingsStore((s) => s.cloudProvider);
  const [choice, setChoice] = useState<Choice>(choiceOf(pref));
  const [draft, setDraft] = useState(choiceOf(pref) === "custom" ? pref : "");

  useEffect(() => {
    // Runs only when the stored setting changes (the user's own pick, or an
    // outside change such as a reset). Choosing "Other model id…" doesn't
    // change the setting until an id is committed, so that stays open.
    const c = choiceOf(pref);
    setChoice(c);
    if (c === "custom") setDraft(pref);
  }, [pref]);

  const autoModel =
    cloudProvider === "custom"
      ? null
      : backgroundCloudModel(
          { ...DEFAULT_AI_SETTINGS, bibleBackgroundModel: "auto" },
          cloudProvider,
        );

  const providerName = cloudProviderLabel(cloudProvider);
  const article = /^[AEIOU]/.test(providerName) ? "an" : "a";
  const idHint =
    cloudProvider === "custom"
      ? "Must be a model id your Custom endpoint serves."
      : `Must be ${article} ${providerName} model id.`;
  const committedId = choiceOf(pref) === "custom" ? pref.trim() : "";
  const failed =
    committedId !== "" && cloudProvider !== "ollama"
      ? backgroundModelFailed(cloudProvider, committedId)
      : false;

  const commitDraft = () => {
    const id = draft.trim();
    if (id && id !== "auto" && id !== "same") setPref(id);
  };

  return (
    <div className="space-y-1">
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Model for quiet Bible updates</span>
        <select
          aria-label="Model for quiet Bible updates"
          className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
          value={choice}
          onChange={(e) => {
            const next = e.target.value as Choice;
            setChoice(next);
            if (next !== "custom") setPref(next);
            else if (draft.trim()) commitDraft();
          }}
        >
          <option value="auto">
            {autoModel
              ? `Auto: cheap default (${autoModel})`
              : "Auto: same as main model"}
          </option>
          <option value="same">Same as main model</option>
          <option value="custom">Other model id…</option>
        </select>
      </label>
      {choice === "custom" && (
        <input
          aria-label="Quiet Bible model id"
          className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 text-sm"
          placeholder={autoModel ? `e.g. ${autoModel}` : "model id"}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitDraft();
          }}
        />
      )}
      {choice === "custom" && (
        <p className="text-xs text-[var(--dc-ink-muted)]">
          {idHint} If it fails, the main model is used for the rest of this
          session.
          {failed && " This id failed this session, so the main model is in use."}
        </p>
      )}
      <p className="text-xs text-[var(--dc-ink-muted)]">
        Used only for quiet background updates. The Update button always uses
        the main model.
      </p>
    </div>
  );
}
