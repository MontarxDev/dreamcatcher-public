import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { AiProgress } from "@/components/ui/AiProgress";
import { useBibleFillJobStore } from "@/stores/bibleFillJobStore";
import { useBibleStore } from "@/stores/bibleStore";
import { toast } from "@/stores/toastStore";

/**
 * Always-visible "Fill from my story" (first-run bug: with no local model the
 * only Fill path, the post-import prompt, never appeared and there was no
 * button). When no AI can run it still shows, and says why on click.
 */
export function FillBibleFromStoryButton() {
  const projectId = useBibleStore((s) => s.projectId);
  const canAi = useCanUseAi();
  const [clicked, setClicked] = useState(false);
  const job = useBibleFillJobStore();
  const jobHere = Boolean(projectId) && job.projectId === projectId;
  const busy = clicked || jobHere;

  const run = async () => {
    if (busy) return;
    if (!projectId) {
      toast("Open a project first.", "info");
      return;
    }
    setClicked(true);
    try {
      const { fillStoryBibleFromManuscript } = await import(
        "@/domain/import/importManuscript"
      );
      const out = await fillStoryBibleFromManuscript(projectId);
      if (out.status === "unavailable") toast(out.message, "info", { ttlMs: 9000 });
      else if (out.status === "busy")
        toast("The Story Bible is already being filled — progress shows at the top of the Story Bible.", "info");
      else if (out.status === "applied")
        toast(
          `Added ${out.bibleRows} Story Bible entr${out.bibleRows === 1 ? "y" : "ies"}` +
            (out.toneRows ? ` + ${out.toneRows} writing-style tone${out.toneRows === 1 ? "" : "s"}` : ""),
          "success",
        );
    } catch (err) {
      toast(
        `Story Bible fill failed: ${err instanceof Error ? err.message : String(err)}`,
        "error",
      );
    } finally {
      setClicked(false);
    }
  };

  return (
    <span className="inline-flex flex-col items-stretch gap-1">
      <button
        type="button"
        data-testid="bible-fill-from-story"
        disabled={busy}
        className="inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--dc-border)] px-3 py-1.5 text-sm text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)] disabled:cursor-progress aria-busy:opacity-80"
        aria-busy={busy || undefined}
        data-tooltip={
          canAi
            ? "Reads the whole manuscript and fills the Story Bible and writing style. Only one fill runs at a time."
            : `Fill the Story Bible from your story — ${aiOfflineHint()}`
        }
        onClick={() => void run()}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Sparkles className="size-4" aria-hidden />
        )}
        {busy ? "Filling…" : "Fill from my story"}
      </button>
      {jobHere ? (
        <AiProgress
          className="w-56"
          label={job.label}
          fraction={job.fraction ?? undefined}
          startedAt={job.startedAt ?? undefined}
          showLabel={false}
        />
      ) : null}
    </span>
  );
}
