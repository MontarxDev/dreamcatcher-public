import { AiProgress } from "@/components/ui/AiProgress";
import { useBibleFillJobStore } from "@/stores/bibleFillJobStore";
import { useBibleStore } from "@/stores/bibleStore";

/**
 * Pinned under the Story Bible toolbar while a whole-book fill runs (tester
 * round, item 2: the first fill used to run invisibly after import, so the
 * Bible looked empty and the writer clicked Fill again).
 */
export function BibleFillBanner() {
  const projectId = useBibleStore((s) => s.projectId);
  const job = useBibleFillJobStore();
  if (!projectId || job.projectId !== projectId) return null;
  return (
    <div
      role="status"
      data-testid="bible-fill-banner"
      className="shrink-0 border-b-2 border-[var(--dc-accent-text)] bg-[var(--dc-toast-info-bg)] px-5 py-3 text-[var(--dc-ink)]"
    >
      <p className="text-base font-medium">
        Filling your Story Bible from the manuscript — characters, places and your writing style appear here as it
        finishes.
      </p>
      <AiProgress
        className="mt-2"
        label={job.label}
        fraction={job.fraction ?? undefined}
        startedAt={job.startedAt ?? undefined}
      />
    </div>
  );
}
