import { useEffect, useMemo, useRef } from "react";
import { chapterDiff, diffStats, type ParaDiff } from "@/domain/snapshots/chapterDiff";

type Side = "before" | "after";

/** What one side of a Before/After pair shows: unchanged text plus its own changes. */
export function sideParagraphs(diff: ParaDiff[], side: Side): { text: string; mark: boolean }[][] {
  const mine = side === "before" ? "del" : "add";
  const out: { text: string; mark: boolean }[][] = [];
  for (const p of diff) {
    if (p.kind === "same") out.push([{ text: p.text, mark: false }]);
    else if (p.kind === mine) out.push([{ text: p.text, mark: true }]);
    else if (p.kind === "change")
      out.push(
        p.parts
          .filter((x) => x.kind === "same" || x.kind === mine)
          .map((x) => ({ text: x.text, mark: x.kind !== "same" })),
      );
  }
  return out.map(mergeRuns);
}

/** "a" "b" with only a space between them read as one highlighted phrase. */
function mergeRuns(segs: { text: string; mark: boolean }[]): { text: string; mark: boolean }[] {
  const out: { text: string; mark: boolean }[] = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]!;
    const last = out[out.length - 1];
    const bridge = !s.mark && /^\s+$/.test(s.text) && Boolean(last?.mark) && Boolean(segs[i + 1]?.mark);
    const mark = s.mark || bridge;
    if (last && last.mark === mark) last.text += s.text;
    else out.push({ text: s.text, mark });
  }
  return out;
}

/**
 * One side of a Before/After comparison with the changed words highlighted
 * (removed on the Before side, added on the After side). Used by the cleanup
 * review and AI previews so a writer can see exactly what changed instead of
 * re-reading two near-identical paragraphs.
 */
export function ChangeDiff({
  before,
  after,
  side,
  className,
  scrollToFirstChange = true,
}: {
  before: string;
  after: string;
  side: Side;
  className?: string;
  scrollToFirstChange?: boolean;
}) {
  const diff = useMemo(() => chapterDiff(before, after), [before, after]);
  const paras = useMemo(() => sideParagraphs(diff, side), [diff, side]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!scrollToFirstChange || !box) return;
    const first = box.querySelector<HTMLElement>("[data-change]");
    if (first && box.scrollHeight > box.clientHeight) box.scrollTop = Math.max(0, first.offsetTop - box.offsetTop - 24);
  }, [paras, scrollToFirstChange]);
  const Mark = side === "before" ? "del" : "ins";
  const cls = side === "before" ? "dc-change-del" : "dc-change-ins";
  return (
    <div ref={ref} className={className} data-testid={`change-diff-${side}`}>
      {paras.map((p, i) => (
        <p key={i} className="mb-2 last:mb-0">
          {p.map((s, k) =>
            s.mark ? (
              <Mark key={k} data-change="" className={cls}>
                {s.text}
              </Mark>
            ) : (
              <span key={k}>{s.text}</span>
            ),
          )}
        </p>
      ))}
    </div>
  );
}

export function changeSummary(before: string, after: string): string {
  const { added, removed } = diffStats(chapterDiff(before, after));
  if (!added && !removed) return "No changes";
  return `${removed} word${removed === 1 ? "" : "s"} out · ${added} in`;
}
