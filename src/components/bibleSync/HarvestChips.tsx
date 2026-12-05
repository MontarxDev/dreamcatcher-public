import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import {
  addHarvestCandidateToBible,
  unlistedHarvestCandidates,
} from "@/domain/bibleSync/harvestAdd";
import type { HarvestCandidate } from "@/domain/bibleSync/types";
import { useBibleStore } from "@/stores/bibleStore";
import { toast } from "@/stores/toastStore";

/** How long a refusal note stays under the chips. */
export const HARVEST_NOTICE_MS = 5000;

/**
 * “Add to Bible” chips for names a selection tool saw nearby that aren't in
 * the Story Bible. Each click runs the auto-create safety checks against the
 * live Bible; a collision shows a short note instead of creating anything.
 */
export function HarvestChips({
  candidates,
  projectId,
}: {
  candidates: HarvestCandidate[];
  projectId?: string | null;
}) {
  const data = useBibleStore((s) => s.data);
  const bibleProjectId = useBibleStore((s) => s.projectId);
  const bibleOn = useBibleStore((s) => s.enabled);
  const [notice, setNotice] = useState<string | null>(null);
  // The note clears after a few seconds, and when the chips change (next
  // selection / next tool run).
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), HARVEST_NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);
  const candidateSig = candidates.map((c) => `${c.kind}:${c.name}`).join("|");
  useEffect(() => {
    setNotice(null);
  }, [candidateSig]);
  const visible = useMemo(
    () => unlistedHarvestCandidates(data, candidates, bibleProjectId),
    [data, candidates, bibleProjectId],
  );
  if (projectId && bibleProjectId && projectId !== bibleProjectId) return null;
  // Story Bible switched off for this project: offer no Bible writes.
  if (bibleOn === false) return null;
  if (visible.length === 0 && !notice) return null;

  return (
    <div className="mt-1.5" data-testid="harvest-chips">
      {visible.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-[var(--dc-ink-muted)]">Add to Bible:</span>
          {visible.map((c) => {
            const as =
              c.kind === "faction"
                ? "as a faction"
                : c.kind === "location"
                  ? "as a location"
                  : "as Supporting";
            return (
              <button
                key={`${c.kind}:${c.name}`}
                type="button"
                className="inline-flex items-center gap-1 rounded-full bg-[var(--dc-tool-bar)] px-2 py-0.5 text-xs text-[var(--dc-ink)] ring-1 ring-[var(--dc-border)] hover:bg-[var(--dc-hover-fill)]"
                title={`Add to Bible ${as}`}
                aria-label={`Add ${c.name} to Bible ${as}`}
                onClick={() => {
                  const out = addHarvestCandidateToBible(c, { projectId });
                  if (out.status === "added") {
                    setNotice(null);
                    toast(out.message, "success");
                  } else {
                    setNotice(out.message);
                  }
                }}
              >
                <Plus className="size-3" aria-hidden />
                {c.name}
              </button>
            );
          })}
        </div>
      )}
      {notice && (
        <p role="status" className="mt-1 text-xs text-[var(--dc-warn-fg)]">
          {notice}
        </p>
      )}
    </div>
  );
}
