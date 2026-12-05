import type { EntityMemory } from "@/domain/analyze/entityMemory";
import type { ProposalRowKind, ProjectAnalyzeProposal } from "@/domain/analyze/types";

export type MemoryCounts = {
  characters: number;
  locations: number;
  factions: number;
  beats: number;
  scenes: number;
  themes: number;
  travels: number;
  styleNotes: number;
};

export function countWords(text: string): number {
  const t = text.trim();
  if (!t) return 0;
  return t.split(/\s+/).filter(Boolean).length;
}

export function memoryCounts(memory: EntityMemory): MemoryCounts {
  return {
    characters: memory.characters.length,
    locations: memory.locations.length,
    factions: (memory.factions ?? []).length,
    beats: memory.beats.length,
    scenes: memory.scenes.length,
    themes: memory.themes.length,
    travels: memory.travels.length,
    styleNotes: memory.styleNotes.length,
  };
}

export function formatMemoryCounts(c: MemoryCounts): string {
  return `chars=${c.characters} locs=${c.locations} factions=${c.factions} beats=${c.beats} scenes=${c.scenes} themes=${c.themes} travels=${c.travels} style=${c.styleNotes}`;
}

export function formatMemoryDelta(before: MemoryCounts, after: MemoryCounts): string {
  const parts: string[] = [];
  const keys: Array<keyof MemoryCounts> = [
    "characters",
    "locations",
    "factions",
    "beats",
    "scenes",
    "themes",
    "travels",
    "styleNotes",
  ];
  for (const k of keys) {
    const d = (after[k] ?? 0) - (before[k] ?? 0);
    if (d !== 0) parts.push(`${k}${d > 0 ? "+" : ""}${d}`);
  }
  return parts.length ? parts.join(" ") : "no_delta";
}

export function formatDurationMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Short raw snippet for parse failures (no full model dump). */
export function snippetRaw(raw: string, max = 180): string {
  const one = raw.replace(/\s+/g, " ").trim();
  if (one.length <= max) return one;
  return `${one.slice(0, max)}…`;
}

export function countProposalByKind(
  proposal: ProjectAnalyzeProposal,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of proposal.rows) {
    const k = row.kind as ProposalRowKind;
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

export function formatProposalCounts(
  counts: Record<string, number>,
): string {
  return Object.entries(counts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, n]) => `${k}=${n}`)
    .join(" ");
}
