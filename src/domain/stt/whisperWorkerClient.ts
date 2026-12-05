import { whisperDecodeOptions } from "@/domain/stt/audioPrep";
import { applyModelFiles, modelFilesForWorker } from "@/domain/stt/whisperLoader";
import { transcribeWithRetry } from "@/domain/stt/whisperRetry";

/** Thin client for the Whisper inference worker (falls back to main thread). */

type AsrPipeline = (
  audio: Float32Array | Float64Array,
  opts?: Record<string, unknown>,
) => Promise<{ text: string } | Array<{ text: string }>>;

type ResMsg =
  | { id: number; ok: true; text: string }
  | { id: number; ok: false; error: string };

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<
  number,
  { resolve: (t: string) => void; reject: (e: Error) => void }
>();

let initedRepo: string | null = null;
let mainPipe: AsrPipeline | null = null;
let mainRepo: string | null = null;

function extractText(
  result: { text: string } | Array<{ text: string }>,
): string {
  return Array.isArray(result)
    ? result.map((r) => r.text).join(" ").trim()
    : (result.text ?? "").trim();
}

function ensureWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(
      new URL("./whisperInfer.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = (ev: MessageEvent<ResMsg>) => {
      const msg = ev.data;
      const slot = pending.get(msg.id);
      if (!slot) return;
      pending.delete(msg.id);
      if (msg.ok) slot.resolve(msg.text);
      else slot.reject(new Error(msg.error));
    };
    worker.onerror = () => {
      /* fall back to main on next call */
      worker = null;
    };
    return worker;
  } catch {
    worker = null;
    return null;
  }
}

async function transcribeOnMain(
  repo: string,
  samples: Float32Array,
): Promise<string> {
  if (!mainPipe || mainRepo !== repo) {
    const { pipeline, env } = await import("@xenova/transformers");
    applyModelFiles(env, await modelFilesForWorker(repo));
    mainRepo = repo;
    mainPipe = (await pipeline("automatic-speech-recognition", repo, {
      quantized: true,
    })) as unknown as AsrPipeline;
  }
  const pipe = mainPipe;
  return transcribeWithRetry(samples, async (prepared) =>
    extractText(await pipe(prepared, whisperDecodeOptions(prepared.length))),
  );
}

/** Hand the worker its model files once per repo (read via Rust, no network). */
async function initWorkerModel(w: Worker, repo: string): Promise<void> {
  if (initedRepo === repo) return;
  const files = await modelFilesForWorker(repo);
  const id = nextId++;
  await new Promise<void>((resolve, reject) => {
    pending.set(id, { resolve: () => resolve(), reject });
    const buffers = files ? Object.values(files) : [];
    w.postMessage({ id, type: "init", repo, files }, buffers);
  });
  initedRepo = repo;
}

export async function inferWhisperChunk(
  repo: string,
  samples: Float32Array,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  const w = ensureWorker();
  if (w) {
    await initWorkerModel(w, repo);
    const id = nextId++;
    const text = await new Promise<string>((resolve, reject) => {
      const onAbort = () => {
        pending.delete(id);
        reject(new DOMException("Aborted", "AbortError"));
      };
      if (signal) {
        if (signal.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      }
      pending.set(id, {
        resolve: (t) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(t);
        },
        reject: (e) => {
          signal?.removeEventListener("abort", onAbort);
          reject(e);
        },
      });
      // Transfer the underlying buffer when possible for lower copy cost.
      const copy = new Float32Array(samples);
      w.postMessage({ id, type: "transcribe", repo, samples: copy }, [
        copy.buffer,
      ]);
    });
    return text;
  }

  return transcribeOnMain(repo, samples);
}

export function resetWhisperWorkerForTests(): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  pending.clear();
  mainPipe = null;
  mainRepo = null;
  initedRepo = null;
}
