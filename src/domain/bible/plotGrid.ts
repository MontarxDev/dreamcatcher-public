import { newId, PLOTLINE_COLORS, type OutlineChapter, type Plotline, type StoryBibleData } from "@/domain/bible/types";

export function addPlotline(data: StoryBibleData, name: string): StoryBibleData {
  const list = data.plot.plotlines ?? [];
  const p: Plotline = { id: newId("pl"), name: name.trim(), color: PLOTLINE_COLORS[list.length % PLOTLINE_COLORS.length]! };
  return { ...data, plot: { ...data.plot, plotlines: [...list, p] } };
}

export function removePlotline(data: StoryBibleData, id: string): StoryBibleData {
  const list = (data.plot.plotlines ?? []).filter((p) => p.id !== id);
  return {
    ...data,
    plot: {
      ...data.plot,
      plotlines: list.length ? list : undefined,
      outlineChapters: data.plot.outlineChapters.map((c) => withPlotlines(c, (c.plotlines ?? []).filter((x) => x !== id))),
    },
  };
}

function withPlotlines(c: OutlineChapter, ids: string[]): OutlineChapter {
  const { plotlines: _drop, ...rest } = c;
  return ids.length ? { ...rest, plotlines: ids } : rest;
}

export function toggleChapterPlotline(data: StoryBibleData, chapterId: string, plotlineId: string): StoryBibleData {
  return {
    ...data,
    plot: {
      ...data.plot,
      outlineChapters: data.plot.outlineChapters.map((c) => {
        if (c.id !== chapterId) return c;
        const has = c.plotlines?.includes(plotlineId);
        return withPlotlines(c, has ? c.plotlines!.filter((x) => x !== plotlineId) : [...(c.plotlines ?? []), plotlineId]);
      }),
    },
  };
}

/**
 * Threads that went quiet: used before, then absent for the last `gap`+
 * chapters of the outline. Returns plotline id → index of its last chapter.
 */
export function quietPlotlines(chapters: OutlineChapter[], plotlines: Plotline[], gap = 3): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of plotlines) {
    let last = -1;
    chapters.forEach((c, i) => {
      if (c.plotlines?.includes(p.id)) last = i;
    });
    if (last >= 0 && chapters.length - 1 - last >= gap) out.set(p.id, last);
  }
  return out;
}
