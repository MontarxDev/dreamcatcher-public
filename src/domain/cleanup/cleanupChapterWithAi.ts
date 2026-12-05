import { callAI } from "@/ai/router";
import { getAiSettings, setAiSettings } from "@/ai/router";
import { manuscriptAiRoute } from "@/ai/manuscriptAiRoute";
import { countPlainWords, htmlToPlain } from "@/domain/analyze/htmlToPlain";
import {
  CLEANUP_KEPT_ORIGINAL,
  cleanupDrifted,
  paragraphList,
} from "@/domain/cleanup/cleanupLengthGuard";
import { plainToHtml } from "@/domain/import/plainToHtml";
import { useSettingsStore } from "@/stores/settingsStore";
import type { AiProviderId } from "@/ai/types";

export type CleanupChapterOptions = {
  html: string;
  title: string;
  styleHint?: string;
  signal?: AbortSignal;
  temperature?: number;
  maxTokens?: number;
  forceProvider?: "grok" | "openai" | "anthropic" | "gemini" | "ollama";
  /** Injected for tests. When set, skips temporary cheap Grok settings. */
  callAi?: typeof callAI;
};

export type CleanupChapterResult = {
  html: string;
  changed: boolean;
  error?: string;
};

/** Per-chapter budget for cleanup AI calls (must stay under Rust CHAT_TIMEOUT). */
export const CLEANUP_CHAPTER_TIMEOUT_MS = 210_000;

/**
 * Paragraph groups stay a few hundred words so a 1000-token reply cap cannot
 * cut a chapter off. A single huge paragraph is split into the same windows.
 */
export const CLEANUP_CHUNK_WORDS = 350;

function normalizePlain(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function stripFences(raw: string): string {
  let t = raw.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```(?:\w+)?\s*/i, "").replace(/\s*```$/i, "");
  }
  return t.trim();
}

function chunkPlain(plain: string): string[] {
  const paragraphs = paragraphList(plain);
  const units: string[] = [];
  for (const paragraph of paragraphs.length ? paragraphs : [plain]) {
    if (countPlainWords(paragraph) <= CLEANUP_CHUNK_WORDS) {
      units.push(paragraph);
      continue;
    }
    const words = paragraph.split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i += CLEANUP_CHUNK_WORDS) {
      units.push(words.slice(i, i + CLEANUP_CHUNK_WORDS).join(" "));
    }
  }
  const groups: string[] = [];
  let buf: string[] = [];
  let words = 0;
  for (const unit of units) {
    const count = countPlainWords(unit);
    if (buf.length > 0 && words + count > CLEANUP_CHUNK_WORDS) {
      groups.push(buf.join("\n\n"));
      buf = [];
      words = 0;
    }
    buf.push(unit);
    words += count;
  }
  if (buf.length) groups.push(buf.join("\n\n"));
  return groups.length ? groups : [plain];
}

/**
 * Temporarily prefer cheap Grok mini for Cloud / Hybrid-with-key.
 * Local mode never uses this — it would flip the mode to cloud.
 * No-op when tests inject `callAi`.
 */
async function withCheapGrokSettings<T>(fn: () => Promise<T>): Promise<T> {
  useSettingsStore.getState().applyAiRuntime();
  const prev = getAiSettings();
  setAiSettings({
    mode: prev.mode === "local" ? "cloud" : prev.mode,
    // Keep the writer's provider; only Grok gets the cheap mini model.
    ...(prev.cloudProvider === "grok" ? { grokModel: "grok-3-mini" } : {}),
  });
  try {
    return await fn();
  } finally {
    setAiSettings(prev);
  }
}

/**
 * Cheap AI pass: spelling, dictation artifacts, light grammar.
 * Preserves voice; obvious fixes only. Returns original HTML on failure,
 * empty output, or a reply whose length drifted more than 10%.
 */
export async function cleanupChapterWithAi(
  opts: CleanupChapterOptions,
): Promise<CleanupChapterResult> {
  // A leading <h1> (older imports put the chapter title there) is kept as-is
  // and not sent as body; chapters without one never get a title H1 added —
  // the document title already shows it.
  const leadingH1 = opts.html.match(/^\s*<h1\b[^>]*>[\s\S]*?<\/h1>/i)?.[0] ?? "";
  const plain = htmlToPlain(opts.html.slice(leadingH1.length));
  if (!plain.trim()) {
    return { html: opts.html, changed: false };
  }

  const injected = Boolean(opts.callAi);
  const route = injected ? null : manuscriptAiRoute();
  if (!injected && route?.kind === "unavailable") {
    return {
      html: opts.html,
      changed: false,
      error:
        "Cleanup runs on this computer with Ollama. Nothing was sent to a cloud host. Connect Ollama in Settings → AI.",
    };
  }

  const provider: AiProviderId = injected
    ? (opts.forceProvider ?? "grok")
    : route?.kind === "local"
      ? "ollama"
      : (opts.forceProvider ?? (route?.kind === "cloud" ? route.provider : "grok"));

  const styleBit = opts.styleHint?.trim()
    ? ` Match this book's voice/style hint: ${opts.styleHint.trim().slice(0, 240)}.`
    : "";

  const system =
    "You clean spoken/dictated story chapter drafts. " +
    "Fix clear spelling mistakes, dictation artifacts (homophones, missing punctuation from speech), and light grammar only. " +
    "Preserve voice, diction, pacing, and intentional informality. " +
    "Do not rewrite plot, add content, improve prose style, or rename characters creatively. " +
    "When the same entity is clearly misspelled/variant within the chapter (e.g. Bryan/Brian), prefer one consistent spelling that dominates or is clearest. " +
    "Return ONLY the cleaned passage as plain text (paragraphs separated by blank lines). " +
    "No markdown fences, no title line, no commentary. " +
    "Do not drop, summarize, or shorten the passage." +
    styleBit;

  const call = opts.callAi ?? callAI;
  const chunks = chunkPlain(plain);

  const run = async (): Promise<CleanupChapterResult> => {
    const pieces: string[] = [];
    let rejected = false;
    for (const chunk of chunks) {
      const prompt =
        `Chapter title (context only — do not repeat as a heading unless it is part of the body):\n${opts.title}\n\n` +
        `Chapter body:\n${chunk}`;
      const result = await call({
        tool: "import-chapter-cleanup",
        system,
        prompt,
        options: {
          temperature: opts.temperature ?? 0.2,
          maxTokens: opts.maxTokens ?? 1000,
          forceProvider: provider,
          signal: opts.signal,
        },
      });
      if (result.kind !== "text") {
        return {
          html: opts.html,
          changed: false,
          error: "Cleanup expected text from the model",
        };
      }
      const cleanedPlain = stripFences(result.text);
      if (!cleanedPlain) {
        return {
          html: opts.html,
          changed: false,
          error: "Cleanup returned empty text",
        };
      }
      if (cleanupDrifted(chunk, cleanedPlain)) {
        rejected = true;
        pieces.push(chunk);
      } else {
        pieces.push(cleanedPlain);
      }
    }

    const joined = pieces.join("\n\n");
    const same = normalizePlain(joined) === normalizePlain(plain);
    const wholeRejected = cleanupDrifted(plain, joined);
    if (same || wholeRejected) {
      if (rejected || wholeRejected) {
        return { html: opts.html, changed: false, error: CLEANUP_KEPT_ORIGINAL };
      }
      return { html: opts.html, changed: false };
    }

    const bodyHtml = plainToHtml(joined);
    const html = `${leadingH1.trim()}${bodyHtml}`;
    return { html, changed: true };
  };

  try {
    if (injected || route?.kind === "local") {
      if (route?.kind === "local") useSettingsStore.getState().applyAiRuntime();
      return await run();
    }
    return await withCheapGrokSettings(run);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { html: opts.html, changed: false, error: msg };
  }
}
