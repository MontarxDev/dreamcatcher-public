/// <reference lib="webworker" />
import { env, pipeline } from "@xenova/transformers";
import { whisperDecodeOptions } from "@/domain/stt/audioPrep";
import { applyModelFiles } from "@/domain/stt/whisperLoader";
import { transcribeWithRetry } from "@/domain/stt/whisperRetry";

env.allowLocalModels = false;

type AsrPipeline = (
  audio: Float32Array | Float64Array,
  opts?: Record<string, unknown>,
) => Promise<{ text: string } | Array<{ text: string }>>;

type ReqMsg =
  | { id: number; type: "transcribe"; repo: string; samples: Float32Array }
  | {
      id: number;
      type: "init";
      repo: string;
      files: Record<string, ArrayBuffer> | null;
    };

type ResMsg =
  | { id: number; ok: true; text: string }
  | { id: number; ok: false; error: string };

let pipePromise: Promise<AsrPipeline> | null = null;
let loadedRepo: string | null = null;

async function getPipe(repo: string): Promise<AsrPipeline> {
  if (pipePromise && loadedRepo === repo) return pipePromise;
  loadedRepo = repo;
  pipePromise = (async () => {
    const pipe = await pipeline("automatic-speech-recognition", repo, {
      quantized: true,
    });
    return pipe as unknown as AsrPipeline;
  })();
  try {
    return await pipePromise;
  } catch (err) {
    pipePromise = null;
    loadedRepo = null;
    throw err;
  }
}

function extractText(
  result: { text: string } | Array<{ text: string }>,
): string {
  return Array.isArray(result)
    ? result.map((r) => r.text).join(" ").trim()
    : (result.text ?? "").trim();
}

self.onmessage = (ev: MessageEvent<ReqMsg>) => {
  const msg = ev.data;
  if (!msg) return;
  if (msg.type === "init") {
    try {
      applyModelFiles(env, msg.files);
      pipePromise = null;
      loadedRepo = null;
      const res: ResMsg = { id: msg.id, ok: true, text: "" };
      self.postMessage(res);
    } catch (err) {
      const res: ResMsg = {
        id: msg.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(res);
    }
    return;
  }
  if (msg.type !== "transcribe") return;
  void (async () => {
    try {
      const pipe = await getPipe(msg.repo);
      const text = await transcribeWithRetry(msg.samples, async (prepared) =>
        extractText(await pipe(prepared, whisperDecodeOptions(prepared.length))),
      );
      const res: ResMsg = { id: msg.id, ok: true, text };
      self.postMessage(res);
    } catch (err) {
      const res: ResMsg = {
        id: msg.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(res);
    }
  })();
};

export {};
