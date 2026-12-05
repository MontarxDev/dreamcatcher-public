import {
  cleanDisfluencies,
  type DisfluencyLevel,
} from "@/domain/stt/disfluency";
import { cleanTranscript } from "@/domain/stt/insertTranscript";
import { correctNamesFromBible } from "@/domain/stt/nameHints";

export const MAX_WORD_LIST = 100;

export function normalizeDisfluencyLevel(v: unknown): DisfluencyLevel {
  return v === "off" || v === "full" || v === "light" ? v : "light";
}

/** Parse the Settings "always keep / always remove" text into a clean list. */
export function parseWordList(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(/[,\n;]+/)) {
    const w = part.trim().toLowerCase().replace(/\s+/g, " ");
    if (w && w.length <= 40) seen.add(w);
    if (seen.size >= MAX_WORD_LIST) break;
  }
  return [...seen];
}

export type DictationCleanOptions = {
  level: DisfluencyLevel;
  keepWords?: string;
  removeWords?: string;
  /** Story Bible names for offline spelling correction. */
  names?: string[];
};

/**
 * The whole offline dictation clean-up: disfluencies (fillers, stutters,
 * optional false starts) then spacing/capitalisation. Pure; no AI, no network.
 */
export function cleanDictatedText(
  raw: string,
  opts: DictationCleanOptions,
): string {
  const level = normalizeDisfluencyLevel(opts.level);
  const cleaned = cleanDisfluencies(raw, {
    level,
    keepWords: parseWordList(opts.keepWords),
    removeWords: parseWordList(opts.removeWords),
  });
  const named = opts.names?.length
    ? correctNamesFromBible(cleaned, opts.names)
    : cleaned;
  return cleanTranscript(named);
}
