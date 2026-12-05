import { useState } from "react";
import { addPlotline, quietPlotlines, removePlotline, toggleChapterPlotline } from "@/domain/bible/plotGrid";
import type { StoryBibleData } from "@/domain/bible/types";

/** Plotlines × outline chapters. A dot = that chapter advances the thread. */
export function PlotGrid({ data, onChange }: { data: StoryBibleData; onChange: (d: StoryBibleData) => void }) {
  const chapters = data.plot.outlineChapters;
  const plotlines = data.plot.plotlines ?? [];
  const [name, setName] = useState("");
  const quiet = quietPlotlines(chapters, plotlines);

  return (
    <div className="space-y-3" data-testid="plot-grid">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onChange(addPlotline(data, name));
          setName("");
        }}
      >
        <input aria-label="New plotline" className="flex-1 rounded-lg border border-[var(--dc-border)] px-3 py-1.5 text-sm" placeholder="Add a plotline (e.g. Romance, The heist)" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="rounded-lg border px-3 py-1.5 text-sm" disabled={!name.trim()}>Add</button>
      </form>
      {chapters.length === 0 ? (
        <p className="text-sm text-[var(--dc-ink-muted)]">Add outline chapters to use the grid.</p>
      ) : plotlines.length === 0 ? (
        <p className="text-sm text-[var(--dc-ink-muted)]">Add a plotline, then tick the chapters where it moves forward.</p>
      ) : (
        <div className="overflow-auto">
          <table className="border-collapse text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 bg-[var(--dc-panel-solid,#fff)] p-1 text-left font-medium">Plotline</th>
                {chapters.map((c, i) => (
                  <th key={c.id} className="max-w-[6rem] truncate p-1 text-xs font-normal text-[var(--dc-ink-muted)]" title={c.title}>
                    {i + 1}. {c.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {plotlines.map((p) => (
                <tr key={p.id}>
                  <th scope="row" className="sticky left-0 bg-[var(--dc-panel-solid,#fff)] p-1 text-left font-normal">
                    <span className="mr-1 inline-block size-2.5 rounded-full align-middle" style={{ background: p.color }} aria-hidden />
                    {p.name}
                    {quiet.has(p.id) && (
                      <span className="ml-1 text-xs text-[var(--dc-ink-muted)]" data-testid={`quiet-${p.id}`}>
                        · quiet since ch {quiet.get(p.id)! + 1}
                      </span>
                    )}
                    <button type="button" className="ml-1 text-xs opacity-50 hover:opacity-100" aria-label={`Remove plotline ${p.name}`} onClick={() => onChange(removePlotline(data, p.id))}>✕</button>
                  </th>
                  {chapters.map((c) => {
                    const on = Boolean(c.plotlines?.includes(p.id));
                    return (
                      <td key={c.id} className="p-1 text-center">
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={`${p.name} in ${c.title || "chapter"}`}
                          className="size-6 rounded-full border border-[var(--dc-border)]"
                          style={on ? { background: p.color, borderColor: p.color } : undefined}
                          onClick={() => onChange(toggleChapterPlotline(data, c.id, p.id))}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
