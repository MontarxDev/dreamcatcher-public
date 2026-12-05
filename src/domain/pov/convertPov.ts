/**
 * Change POV runner. Chapter by chapter, 600–900 word chunks, dialogue masked,
 * a per-chapter ledger carries the previous ~150 converted words. Never sends
 * the whole book at once. Results are staged (nothing is written here).
 * A resumable job file (input hashes + finished chunks) survives a cancel/crash.
 */
import type { AiProviderId, CallAiInput, CallAiResult } from "@/ai/types";
import {
  chunkForPov,
  hashText,
  lastWords,
  LEDGER_TAIL_WORDS,
  maskDialogue,
  newLedger,
  povSystemPrompt,
  povUserPrompt,
  restoreDialogue,
  samplePassages,
  tokensIntact,
  type PovTarget,
} from "./povCore";

export type PovChapterInput = { documentId: string; title: string; plain: string };

export type PovChapterResult = {
  documentId: string;
  title: string;
  before: string;
  after: string;
  /** Chunks kept unchanged because the model altered dialogue twice. */
  keptChunks: number;
};

export type PovJob = {
  version: 1;
  projectId: string;
  target: PovTarget;
  narrator: string;
  /** documentId → input hash + finished converted chunks */
  chapters: Record<string, { hash: string; done: string[] }>;
  updatedAt: string;
};

export type PovJobStore = {
  load(projectId: string): PovJob | null;
  save(job: PovJob): void;
  clear(projectId: string): void;
};

const JOB_KEY = (id: string) => `dreamcatcher.povJob.${id}`;

export const localPovJobStore: PovJobStore = {
  load(projectId) {
    try {
      const raw = localStorage.getItem(JOB_KEY(projectId));
      return raw ? (JSON.parse(raw) as PovJob) : null;
    } catch {
      return null;
    }
  },
  save(job) {
    try {
      localStorage.setItem(JOB_KEY(job.projectId), JSON.stringify(job));
    } catch {
      /* quota: resume just restarts */
    }
  },
  clear(projectId) {
    try {
      localStorage.removeItem(JOB_KEY(projectId));
    } catch {
      /* ignore */
    }
  },
};

type Call = (input: CallAiInput) => Promise<CallAiResult>;

export type RunPovOptions = {
  projectId: string;
  target: PovTarget;
  narrator: string;
  chapters: PovChapterInput[];
  bible: string;
  call: Call;
  provider?: AiProviderId;
  signal?: AbortSignal;
  jobs?: PovJobStore;
  onProgress?: (p: { done: number; total: number; chapterTitle: string }) => void;
};

function clean(text: string): string {
  return text.replace(/^```[a-z]*\n?|```$/gim, "").trim();
}

async function convertChunk(
  o: RunPovOptions,
  system: string,
  prompt: (masked: string) => string,
  chunk: string,
): Promise<{ text: string; kept: boolean }> {
  const m = maskDialogue(chunk);
  for (let attempt = 0; attempt < 2; attempt++) {
    if (o.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    const r = await o.call({
      tool: "change-pov",
      system,
      prompt: prompt(m.text),
      options: {
        temperature: 0.2,
        maxTokens: 2400,
        signal: o.signal,
        ...(o.provider ? { forceProvider: o.provider } : {}),
      },
    });
    if (r.kind !== "text") continue;
    const out = clean(r.text);
    if (out && tokensIntact(out, m.lines.length)) {
      return { text: restoreDialogue(out, m.lines), kept: false };
    }
  }
  return { text: chunk, kept: true };
}

export async function runPovConversion(o: RunPovOptions): Promise<PovChapterResult[]> {
  const jobs = o.jobs ?? localPovJobStore;
  const prev = jobs.load(o.projectId);
  const job: PovJob =
    prev && prev.target === o.target && prev.narrator === o.narrator
      ? prev
      : { version: 1, projectId: o.projectId, target: o.target, narrator: o.narrator, chapters: {}, updatedAt: "" };

  const plan = o.chapters.map((c) => ({ c, chunks: chunkForPov(c.plain), hash: hashText(c.plain) }));
  const total = plan.reduce((n, p) => n + p.chunks.length, 0);
  let done = 0;
  const results: PovChapterResult[] = [];

  for (const { c, chunks, hash } of plan) {
    const saved = job.chapters[c.documentId];
    const finished = saved && saved.hash === hash ? [...saved.done] : [];
    job.chapters[c.documentId] = { hash, done: finished };
    const ledger = newLedger(o.target, o.narrator, c.plain);
    const system = povSystemPrompt(ledger, o.bible);
    let kept = 0;
    for (let i = 0; i < chunks.length; i++) {
      if (i < finished.length) {
        ledger.prevTail = lastWords(finished[i]!, LEDGER_TAIL_WORDS);
        done++;
        continue;
      }
      o.onProgress?.({ done, total, chapterTitle: c.title });
      const r = await convertChunk(o, system, (masked) => povUserPrompt(ledger, c.title, masked), chunks[i]!);
      if (r.kept) kept++;
      finished.push(r.text);
      ledger.prevTail = lastWords(r.text, LEDGER_TAIL_WORDS);
      job.chapters[c.documentId] = { hash, done: finished };
      job.updatedAt = new Date().toISOString();
      jobs.save(job);
      done++;
    }
    results.push({ documentId: c.documentId, title: c.title, before: c.plain, after: finished.join("\n\n"), keptChunks: kept });
  }
  o.onProgress?.({ done: total, total, chapterTitle: "" });
  return results;
}

export type PovSample = { before: string[]; after: string[] };

/** Light preview: ~2 paragraphs + 1–2 short lines, one request. */
export async function samplePovConversion(o: Omit<RunPovOptions, "jobs" | "onProgress">): Promise<PovSample> {
  const first = o.chapters.find((c) => c.plain.trim()) ?? o.chapters[0];
  if (!first) return { before: [], after: [] };
  const s = samplePassages(first.plain, o.narrator);
  const before = [...s.paragraphs, ...s.lines];
  if (!before.length) return { before: [], after: [] };
  const ledger = newLedger(o.target, o.narrator, first.plain);
  const system = povSystemPrompt(ledger, o.bible);
  const joined = before.join("\n\n");
  const r = await convertChunk(
    { ...o, signal: o.signal },
    system,
    (masked) => `Chapter: ${first.title}\n\nConvert each paragraph below separately, keeping them separated by blank lines:\n${masked}`,
    joined,
  );
  const after = r.text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return { before, after };
}
