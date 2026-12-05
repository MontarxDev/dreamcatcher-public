import { useState } from "react";
import {
  acceptBibleFieldSuggestion,
  bibleSuggestAcceptLabel,
  suggestBibleField,
  type BibleSuggestTarget,
} from "@/domain/bible/suggestBibleField";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { useHistoryStore } from "@/stores/historyStore";
import { toast } from "@/stores/toastStore";
import { Sparkles } from "lucide-react";

/** AC-2: empty-field / append Suggest for Bible surfaces. */
export function SuggestFieldButton({
  target,
  emptyOnly,
  isEmpty,
  label = "Suggest",
}: {
  target: BibleSuggestTarget;
  /** When true, hide if field already has content. */
  emptyOnly?: boolean;
  isEmpty: boolean;
  label?: string;
}) {
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [pending, setPending] = useState(false);

  if (emptyOnly && !isEmpty) return null;

  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded-full border border-[var(--dc-border)] px-2 py-0.5 text-xs text-[var(--dc-muted)] hover:bg-[var(--dc-panel-solid,#fff)] disabled:opacity-40"
      disabled={!canAi || busy || pending}
      title={
        !canAi
          ? aiOfflineHint()
          : target.kind === "styleSample"
            ? "Match My Style from selection or chapter prose (review in History)"
            : "AI suggest (review in History, then accept)"
      }
      onClick={() => {
        setPending(true);
        void suggestBibleField(target)
          .then((text) => {
            toast("Bible suggestion ready in History", "success", {
              ttlMs: 8000,
              action: {
                label: bibleSuggestAcceptLabel(target),
                onClick: () => {
                  const applied = acceptBibleFieldSuggestion(target, text);
                  if (applied) {
                    toast("Applied suggestion", "success");
                  } else {
                    toast(
                      target.kind === "styleSample"
                        ? "Style already set — suggestion kept in History"
                        : "Already in Bible — suggestion kept in History",
                      "info",
                    );
                  }
                },
              },
            });
          })
          .catch((err) =>
            toast(err instanceof Error ? err.message : "Suggest failed", "error"),
          )
          .finally(() => setPending(false));
      }}
    >
      <Sparkles className="size-3" />
      {pending ? "…" : label}
    </button>
  );
}
