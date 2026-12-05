/**
 * Optional second canon check on the LOCAL model (extras round). Off by
 * default (Settings → AI). Free: it only ever calls Ollama on this computer —
 * never the cloud, even in Hybrid — and only flags, never edits.
 */
import { localChat, localModelFor } from "@/ai/localEngine";
import { getAiSettings } from "@/ai/router";
import type { CanonWarning } from "@/domain/canon/canonCheck";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { create } from "zustand";

export const LOCAL_CANON_TOOLS = new Set(["rewrite", "expand", "describe", "write", "draft", "shrink", "quickEdit", "toneRestyle", "sensory"]);

type LocalCanonState = {
  /** cardId -> "checking" | warnings found. */
  results: Record<string, "checking" | CanonWarning[]>;
  set: (cardId: string, v: "checking" | CanonWarning[]) => void;
};
export const useLocalCanonStore = create<LocalCanonState>()((set) => ({
  results: {},
  set: (cardId, v) => set((s) => ({ results: { ...s.results, [cardId]: v } })),
}));

export function localCanonPrompt(canon: string, output: string): { system: string; prompt: string } {
  return {
    system:
      "You check fiction for continuity errors. Compare the NEW TEXT with the CANON facts. Report only clear contradictions (wrong clothing, wrong relationship, a dead or destroyed thing returning, wrong names or ages, events out of order). Never report style. Answer JSON only.",
    prompt: `CANON:\n${canon.slice(0, 6000)}\n\nNEW TEXT:\n${output.slice(0, 4000)}\n\nReply exactly as {"issues":["short sentence", ...]} with at most 3 issues, or {"issues":[]} when nothing contradicts the canon.`,
  };
}

/** Parse the model's JSON; tolerant of code fences and stray prose. */
export function parseLocalCanon(text: string): string[] {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return [];
  try {
    const v = JSON.parse(m[0]) as { issues?: unknown };
    return Array.isArray(v.issues)
      ? v.issues.filter((x): x is string => typeof x === "string" && x.trim().length > 3).map((x) => x.trim().slice(0, 240)).slice(0, 3)
      : [];
  } catch {
    return [];
  }
}

export async function runLocalCanonCheck(opts: { cardId: string; tool: string; canon: string; output: string }): Promise<CanonWarning[] | null> {
  if (!LOCAL_CANON_TOOLS.has(opts.tool) || !opts.canon.trim() || !opts.output.trim()) return null;
  const settings = getAiSettings();
  const model = localModelFor(settings, useOllamaStatusStore.getState().models);
  if (!model) return null;
  const store = useLocalCanonStore.getState();
  store.set(opts.cardId, "checking");
  try {
    const { system, prompt } = localCanonPrompt(opts.canon, opts.output);
    const res = await localChat(settings, model, {
      tool: "canonCheck",
      prompt,
      system,
      options: { stream: false, jsonFormat: true, temperature: 0, maxTokens: 300 },
    });
    const issues = res.kind === "text" ? parseLocalCanon(res.text) : [];
    const warnings = issues.map((message) => ({ kind: "local" as const, message }));
    useLocalCanonStore.getState().set(opts.cardId, warnings);
    return warnings;
  } catch {
    // Local model busy / offline: the check is optional, say nothing.
    useLocalCanonStore.getState().set(opts.cardId, []);
    return null;
  }
}
