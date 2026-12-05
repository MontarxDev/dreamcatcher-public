/**
 * Cheap AI next-book brainstorm for a series (JSON ideas, soft-fail offline).
 */

import { aiOfflineHint, canUseAi } from "@/ai/canUseAi";
import { callAI } from "@/ai/router";
import type { CallAiInput, CallAiResult } from "@/ai/types";
import type { SeriesNextBookContext } from "@/domain/series/assembleNextBookContext";

export type SeriesNextBookIdea = {
  title: string;
  premise: string;
  howItFits: string;
  hook?: string;
};

export type RunSeriesNextBookBrainstormResult = {
  ideas: SeriesNextBookIdea[];
  error?: string;
};

export type CallAiFn = (input: CallAiInput) => Promise<CallAiResult>;

export const SERIES_NEXT_BOOK_SYSTEM_PROMPT =
  "You propose the next volume in an existing fiction series. Infer the series' recurring pattern from the listed books (powers, POVs, eras, cases, etc.). Prefer named cast, places, and motifs from each book's Story Bible notes and the Series Codex — keep continuity with recurring characters, established rules, and tone. Do not invent a different franchise or swap in unrelated tropes. Mark any speculative new characters as \"(new)\". When Story Bible or Codex snippets list established names/places/rules, each howItFits must cite at least one of them. Prefer variety within the pattern; avoid duplicating an existing book's premise. Reply with JSON only.";

const SYSTEM_PROMPT = SERIES_NEXT_BOOK_SYSTEM_PROMPT;

function stripFences(raw: string): string {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1]!.trim();
  return text;
}

function tryParseJson(raw: string): unknown | null {
  const text = stripFences(raw);
  const tryParse = (s: string): unknown | null => {
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  };
  const direct = tryParse(text);
  if (direct != null) return direct;

  const arrStart = text.indexOf("[");
  const arrEnd = text.lastIndexOf("]");
  if (arrStart >= 0 && arrEnd > arrStart) {
    const sliced = tryParse(text.slice(arrStart, arrEnd + 1));
    if (sliced != null) return sliced;
  }

  const objStart = text.indexOf("{");
  const objEnd = text.lastIndexOf("}");
  if (objStart >= 0 && objEnd > objStart) {
    const sliced = tryParse(text.slice(objStart, objEnd + 1));
    if (sliced != null) return sliced;
  }
  return null;
}

function asIdea(raw: unknown): SeriesNextBookIdea | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const title = typeof o.title === "string" ? o.title.trim() : "";
  const premise = typeof o.premise === "string" ? o.premise.trim() : "";
  const howItFits =
    typeof o.howItFits === "string"
      ? o.howItFits.trim()
      : typeof o.how_it_fits === "string"
        ? o.how_it_fits.trim()
        : "";
  if (!title || !premise || !howItFits) return null;
  const hookRaw =
    typeof o.hook === "string"
      ? o.hook.trim()
      : typeof o.protagonistHook === "string"
        ? o.protagonistHook.trim()
        : "";
  const idea: SeriesNextBookIdea = { title, premise, howItFits };
  if (hookRaw) idea.hook = hookRaw;
  return idea;
}

/** Parse model output into idea objects; incomplete rows dropped. */
export function parseSeriesNextBookIdeas(raw: string): SeriesNextBookIdea[] {
  const data = tryParseJson(raw);
  if (data == null) return [];
  let list: unknown[] = [];
  if (Array.isArray(data)) {
    list = data;
  } else if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    if (Array.isArray(o.ideas)) list = o.ideas;
    else if (Array.isArray(o.books)) list = o.books;
  }
  const ideas: SeriesNextBookIdea[] = [];
  for (const item of list) {
    const idea = asIdea(item);
    if (idea) ideas.push(idea);
  }
  return ideas;
}

export function formatSeriesNextBookIdeaContent(
  idea: SeriesNextBookIdea,
): string {
  const lines = [idea.title, "", idea.premise, "", `How it fits: ${idea.howItFits}`];
  if (idea.hook?.trim()) {
    lines.push("", `Hook: ${idea.hook.trim()}`);
  }
  return lines.join("\n");
}

export function buildSeriesNextBookUserPrompt(
  ctx: SeriesNextBookContext,
): string {
  const bookLines =
    ctx.members.length === 0
      ? "(no books yet)"
      : ctx.members
          .map((m, i) => {
            const syn = m.synopsis.trim() || "(no synopsis)";
            const bible = m.bibleSnippet.trim();
            const bibleBlock = bible
              ? `\n   Story Bible:\n${bible
                  .split("\n")
                  .map((line) => `   ${line}`)
                  .join("\n")}`
              : "";
            return `${i + 1}. ${m.title}\n   Synopsis: ${syn}${bibleBlock}`;
          })
          .join("\n");

  const codex = ctx.codexSnippet.trim()
    ? `\nLight Series Codex:\n${ctx.codexSnippet.trim()}\n`
    : "";

  return [
    `Series: ${ctx.seriesName}`,
    `Existing books in reading order (keep continuity with their Story Bibles):`,
    bookLines,
    codex,
    `Propose exactly 5 distinct next-volume ideas that continue this series' pattern.`,
    `Ground each idea in the named cast, places, and motifs from the Story Bible / Codex snippets above — do not invent a different franchise.`,
    `Reuse established cast, places, and world rules where they fit; still invent a fresh premise for the new book.`,
    `Mark speculative new characters with "(new)" after their name.`,
    `When Story Bible or Codex snippets are present, each howItFits must cite at least one established name, place, or world rule from those snippets.`,
    `Return a JSON array of objects with keys: title, premise, howItFits, hook (optional).`,
    `No manuscript prose. No commentary outside JSON.`,
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export async function runSeriesNextBookBrainstorm(
  ctx: SeriesNextBookContext,
  opts?: {
    callAi?: CallAiFn;
    signal?: AbortSignal;
    /** Skip canUseAi gate (tests / already gated). */
    skipCanUseAi?: boolean;
  },
): Promise<RunSeriesNextBookBrainstormResult> {
  if (!opts?.skipCanUseAi && !canUseAi()) {
    return { ideas: [], error: aiOfflineHint() };
  }

  const callAi = opts?.callAi ?? callAI;
  try {
    const result = await callAi({
      tool: "brainstorm",
      system: SYSTEM_PROMPT,
      prompt: buildSeriesNextBookUserPrompt(ctx),
      options: {
        temperature: 0.85,
        maxTokens: 900,
        signal: opts?.signal,
      },
    });
    if (result.kind !== "text" || !result.text.trim()) {
      return { ideas: [], error: "No ideas returned from AI." };
    }
    const ideas = parseSeriesNextBookIdeas(result.text).slice(0, 5);
    if (ideas.length === 0) {
      return {
        ideas: [],
        error: "Could not parse next-book ideas. Try again.",
      };
    }
    return { ideas };
  } catch (err) {
    const aborted =
      (err instanceof DOMException && err.name === "AbortError") ||
      (err instanceof Error && err.name === "AbortError");
    if (aborted) {
      return { ideas: [], error: "Cancelled." };
    }
    const msg = err instanceof Error ? err.message : "Next-book brainstorm failed";
    return { ideas: [], error: msg };
  }
}
