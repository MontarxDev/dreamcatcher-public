import { callAI } from "@/ai/router";
import type { StoryBibleData } from "@/domain/bible/types";
import {
  chapterPlainTextsFromDocs,
  selectStyleWritingSample,
} from "@/domain/bible/styleWritingSample";
import { fillOrAppend } from "@/domain/analyze/normalizeName";
import { getRewriteSourceText } from "@/lib/editorRegistry";
import { applyOutlineChapterSummary } from "@/domain/bible/updateOutlineSummaryFromChapter";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

export type BibleSuggestTarget =
  | { kind: "timeline" }
  | { kind: "styleSample" }
  | { kind: "locationNotes"; locationId: string }
  | { kind: "characterRelationships"; characterId: string }
  | { kind: "outlineChapterSummary"; outlineChapterId: string };

/** Primary History / toast action label for accepting a bible-suggest card. */
export function bibleSuggestAcceptLabel(target: BibleSuggestTarget): string {
  switch (target.kind) {
    case "styleSample":
      return "Accept into Style";
    case "timeline":
      return "Accept into Timeline";
    case "locationNotes":
      return "Accept into Location";
    case "characterRelationships":
      return "Accept into Relationships";
    case "outlineChapterSummary":
      return "Accept into outline summary";
  }
}

/**
 * Suggest text for an empty (or appendable) Bible field from passage + Bible context.
 * Returns suggestion text; does not mutate Bible until acceptBibleFieldSuggestion.
 * Uses bibleStore.formatForPrompt so Series Codex merge applies (P1-04).
 */
export async function suggestBibleField(
  target: BibleSuggestTarget,
  signal?: AbortSignal,
): Promise<string> {
  if (target.kind === "outlineChapterSummary") {
    throw new Error(
      "Use updateOutlineSummaryFromChapter for outline summaries.",
    );
  }
  const store = useBibleStore.getState();
  const bible = store.data;

  let passage: string;
  let contextText: string | undefined;

  if (target.kind === "styleSample") {
    const selection = getRewriteSourceText()?.text ?? "";
    const docs = useProjectStore.getState().documents ?? [];
    const sample = selectStyleWritingSample({
      selectionText: selection,
      chapterPlainTexts: chapterPlainTextsFromDocs(docs),
    });
    passage =
      sample.source === "none"
        ? "(no manuscript sample — use Bible only)"
        : sample.source === "selection"
          ? sample.text
          : `(manuscript chapter sample, ${sample.wordCount} words)\n${sample.text}`;
    contextText = sample.text || undefined;
  } else {
    passage =
      getRewriteSourceText()?.text?.slice(0, 1600) ||
      " (no selection — use Bible only)";
    contextText =
      typeof passage === "string" && !passage.startsWith(" (no selection")
        ? passage
        : undefined;
  }

  let fieldLabel = "";
  let emptyOnly = true;
  let existing = "";

  switch (target.kind) {
    case "timeline":
      fieldLabel = "world timeline notes";
      existing = bible.world.timeline;
      emptyOnly = false; // append allowed
      break;
    case "styleSample":
      fieldLabel = "writing style sample (2–5 sentences Style prompt)";
      existing = bible.overview.styleSample;
      emptyOnly = true;
      break;
    case "locationNotes": {
      const loc = bible.world.locations.find((l) => l.id === target.locationId);
      if (!loc) throw new Error("Location not found");
      fieldLabel = `notes for location "${loc.name}"`;
      existing = loc.notes;
      emptyOnly = false;
      break;
    }
    case "characterRelationships": {
      const ch = bible.characters.find((c) => c.id === target.characterId);
      if (!ch) throw new Error("Character not found");
      fieldLabel = `relationship notes for character "${ch.name}" (who they know and how)`;
      existing = ch.relationshipLinks.map((l) => l.note).join("; ");
      emptyOnly = false;
      break;
    }
  }

  if (emptyOnly && existing.trim()) {
    throw new Error("Field already has content — Suggest only fills empty fields.");
  }

  const projectId = useProjectStore.getState().activeProjectId;
  const history = useHistoryStore.getState();
  const controller = signal ? null : new AbortController();
  const sig = signal ?? controller?.signal;
  if (controller) history.setAbort(controller);

  const cardId = history.addPending({
    projectId,
    tool: "bible-suggest",
    label: `Bible Suggest · ${fieldLabel.slice(0, 40)}`,
    promptSummary: fieldLabel,
    bibleSuggestTarget: target,
  });

  try {
    // Store path merges series Codex when injectCodex is on (not raw store.data).
    const bibleBlock = store
      .formatForPrompt(undefined, {
        mode: "slim",
        maxWords: 700,
        contextText,
      })
      .slice(0, 2500);

    const { system, user } = buildSuggestPrompt({
      target,
      fieldLabel,
      existing,
      bibleBlock,
      passage,
    });

    const result = await callAI({
      tool: "bible-suggest",
      prompt: user,
      system,
      options: { temperature: 0.4, maxTokens: 500, signal: sig },
    });
    if (result.kind !== "text" || !result.text.trim()) {
      throw new Error("No suggestion returned");
    }
    const text = result.text.trim();
    history.finishCard(cardId, {
      content: text,
      label: `Bible Suggest · ready`,
      clearAbort: true,
    });
    return text;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Suggest failed";
    history.failCard(
      cardId,
      msg,
      err instanceof Error && err.name === "AbortError" ? "cancelled" : "error",
    );
    if (controller) history.setAbort(null);
    throw err;
  }
}

function buildSuggestPrompt(input: {
  target: BibleSuggestTarget;
  fieldLabel: string;
  existing: string;
  bibleBlock: string;
  passage: string;
}): { system: string; user: string } {
  if (input.target.kind === "styleSample") {
    const system =
      "You write high-quality Style prompts for fiction continuation. " +
      "Output 2–5 sentences of plain Style guidance covering tone, POV/tense, diction, " +
      "sentence rhythm, and dialogue vs narration habits. " +
      "Do not paste manuscript excerpts. Do not rewrite the manuscript. " +
      "If the sample is spoken or dictated (rambling, false starts, plain spoken diction), " +
      "describe the intended literary voice implied by the sample — do not catalogue dictation errors. " +
      "Output plain text only — no markdown headings.";
    const user = [
      `Field to fill: ${input.fieldLabel}`,
      input.existing.trim()
        ? `Existing (must stay empty — do not overwrite):\n${input.existing.slice(0, 400)}`
        : "Existing: (empty)",
      `Bible context:\n${input.bibleBlock || "(empty)"}`,
      `Writing sample:\n${input.passage}`,
      "Write the Style prompt now (2–5 sentences).",
    ].join("\n\n");
    return { system, user };
  }

  const system =
    "You help fill Story Bible fields. Propose concise text only for the requested field. " +
    "Do not rewrite the manuscript. Do not invent facts that contradict the Bible. " +
    "If unsure, stay brief. Output plain text only — no markdown headings.";
  const user = [
    `Field to fill: ${input.fieldLabel}`,
    input.existing.trim()
      ? `Existing (append if needed):\n${input.existing.slice(0, 400)}`
      : "Existing: (empty)",
    `Bible context:\n${input.bibleBlock || "(empty)"}`,
    `Passage / selection:\n${input.passage}`,
    "Write the suggestion now.",
  ].join("\n\n");
  return { system, user };
}

/** Non-destructive accept: empty-fill or append only. Returns true if Bible data changed. */
export function acceptBibleFieldSuggestion(
  target: BibleSuggestTarget,
  suggestion: string,
): boolean {
  const text = suggestion.trim();
  if (!text) return false;
  const store = useBibleStore.getState();
  const data = structuredClone(store.data) as StoryBibleData;

  switch (target.kind) {
    case "timeline": {
      const before = data.world.timeline;
      data.world.timeline = fillOrAppend(data.world.timeline, text);
      if (data.world.timeline === before) return false;
      break;
    }
    case "styleSample":
      // Never overwrite an existing Style sample — keep suggestion in History.
      if (data.overview.styleSample.trim()) return false;
      data.overview.styleSample = text;
      break;
    case "locationNotes": {
      const loc = data.world.locations.find((l) => l.id === target.locationId);
      if (!loc) return false;
      const before = loc.notes;
      loc.notes = fillOrAppend(loc.notes, text);
      if (loc.notes === before) return false;
      break;
    }
    case "characterRelationships": {
      const ch = data.characters.find((c) => c.id === target.characterId);
      if (!ch) return false;
      const before = JSON.stringify(ch.relationshipLinks);
      // Append as general unlinked note if no structured parse
      const hasGeneral = ch.relationshipLinks.some((l) => !l.targetId);
      if (hasGeneral) {
        ch.relationshipLinks = ch.relationshipLinks.map((l) =>
          !l.targetId ? { ...l, note: fillOrAppend(l.note, text) } : l,
        );
      } else {
        ch.relationshipLinks = [
          ...ch.relationshipLinks,
          { targetId: "", note: text },
        ];
      }
      if (JSON.stringify(ch.relationshipLinks) === before) return false;
      break;
    }
    case "outlineChapterSummary":
      // Dedicated write path (summary only); already persists via store.setData.
      return applyOutlineChapterSummary(target.outlineChapterId, text);
  }
  store.setData(data);
  return true;
}
