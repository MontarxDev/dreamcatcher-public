import { depsAppendLog, formatErrDetails } from "@/domain/deps/installLog";
import { prepareWhisperAudio, whisperDecodeOptions } from "@/domain/stt/audioPrep";
import { transcribeWithRetry } from "@/domain/stt/whisperRetry";
import { configureEnvForRepo } from "@/domain/stt/whisperLoader";
import { readSessionChunk } from "@/domain/stt/capture";
import {
  countWhisperWindows,
  mergeOverlapText,
  WHISPER_WINDOW_SAMPLES,
  windowOffset,
} from "@/domain/stt/chunkMerge";
import type { TranscribeProgress, WhisperModelId } from "@/domain/stt/types";
import {
  inferWhisperChunk,
  resetWhisperWorkerForTests,
} from "@/domain/stt/whisperWorkerClient";

type AsrPipeline = (
  audio: Float32Array | Float64Array,
  opts?: Record<string, unknown>,
) => Promise<{ text: string } | Array<{ text: string }>>;

let pipelinePromise: Promise<AsrPipeline> | null = null;
/** Repo id currently loading or loaded (internal pipeline cache key). */
let loadedModel: string | null = null;
/** Repo id that finished loading successfully — used for honest offline UI. */
let readyModel: string | null = null;

/** True when the given Whisper model finished loading in-process (offline-ready). */
export function isWhisperModelLoadedInMemory(
  model: WhisperModelId = "base.en",
): boolean {
  return readyModel === modelRepo(model);
}

/**
 * Honest offline status for Settings Voice.
 * Only reports ready when the selected model finished loading this session.
 * First dictate/preload may need network; thereafter offline works.
 */
export function isWhisperOfflineReady(
  model: WhisperModelId = "base.en",
): boolean {
  return isWhisperModelLoadedInMemory(model);
}

const MIN_SAMPLES = 1600; // 100 ms @ 16 kHz
const SAMPLE_RATE = 16000;

function modelRepo(id: WhisperModelId): string {
  switch (id) {
    case "tiny.en":
      return "Xenova/whisper-tiny.en";
    case "small.en":
      return "Xenova/whisper-small.en";
    case "base.en":
    default:
      return "Xenova/whisper-base.en";
  }
}

function clearPipelineCache(): void {
  pipelinePromise = null;
  loadedModel = null;
  readyModel = null;
  resetWhisperWorkerForTests();
}

/** Test helper — clears cached Transformers.js pipeline. */
export function resetWhisperPipelineForTests(): void {
  clearPipelineCache();
}

function wrapLoadError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    /JSON Parse|Unrecognized token\s*'<'|Unexpected token\s*</i.test(msg)
  ) {
    return new Error(
      "The speech model files are damaged or incomplete (got a web page instead of model data). Open Settings → Voice and download the model again, or re-copy the model folder. No audio has left this computer.",
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

function wrapInferError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (/Float32Array|Float64Array|got Object|feature extractor/i.test(msg)) {
    return new Error(
      "Whisper received audio in the wrong format. Expected a 16 kHz Float32Array from the mic capture path.",
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

/** Validate PCM before sending to Transformers.js. */
export function assertWhisperAudio(
  audio: unknown,
): asserts audio is Float32Array | Float64Array {
  if (!(audio instanceof Float32Array) && !(audio instanceof Float64Array)) {
    const kind =
      audio === null
        ? "null"
        : Array.isArray(audio)
          ? "Array"
          : typeof audio === "object"
            ? Object.prototype.toString.call(audio)
            : typeof audio;
    throw new Error(
      `Whisper expects a Float32Array (16 kHz mono), got ${kind}.`,
    );
  }
  if (audio.length < MIN_SAMPLES) {
    throw new Error("Recording too short. Hold the mic a bit longer.");
  }
  for (let i = 0; i < Math.min(audio.length, 64); i++) {
    if (!Number.isFinite(audio[i]!)) {
      throw new Error("Recording contains invalid audio samples.");
    }
  }
}

async function getPipeline(model: WhisperModelId): Promise<AsrPipeline> {
  const repo = modelRepo(model);
  if (pipelinePromise && loadedModel === repo) return pipelinePromise;
  loadedModel = repo;
  pipelinePromise = (async () => {
    const started = Date.now();
    try {
      await depsAppendLog([
        `whisper:load_start model=${model} repo=${repo}`,
      ]);
      const { pipeline, env } = await import("@xenova/transformers");
      await configureEnvForRepo(env, repo);
      await depsAppendLog([
        `whisper:env allowLocalModels=${env.allowLocalModels} allowRemoteModels=${env.allowRemoteModels}`,
      ]);
      const pipe = await pipeline("automatic-speech-recognition", repo, {
        quantized: true,
      });
      readyModel = repo;
      await depsAppendLog([
        `whisper:load_ok model=${model} ms=${Date.now() - started}`,
      ]);
      return pipe as unknown as AsrPipeline;
    } catch (err) {
      clearPipelineCache();
      const wrapped = wrapLoadError(err);
      await depsAppendLog([
        `whisper:load_fail model=${model} ms=${Date.now() - started}`,
        ...formatErrDetails(err),
        `wrapped=${wrapped.message}`,
      ]);
      throw wrapped;
    }
  })();
  return pipelinePromise;
}

/** Download/cache Whisper weights without recording audio. */
export async function preloadWhisperModel(
  model: WhisperModelId = "base.en",
): Promise<void> {
  await getPipeline(model);
}

function extractText(
  result: { text: string } | Array<{ text: string }>,
): string {
  return Array.isArray(result)
    ? result.map((r) => r.text).join(" ").trim()
    : (result.text ?? "").trim();
}

/** Transcribe 16 kHz mono float32 with local Whisper (Transformers.js). */
export async function transcribeWhisper(
  audio16k: Float32Array,
  model: WhisperModelId = "base.en",
): Promise<string> {
  assertWhisperAudio(audio16k);
  await depsAppendLog([
    `whisper:infer_start model=${model} ctor=${audio16k.constructor.name} samples=${audio16k.length} rate=${SAMPLE_RATE}`,
  ]);
  try {
    const pipe = await getPipeline(model);
    let text: string;
    if (audio16k.length > WHISPER_WINDOW_SAMPLES) {
      const prepared = prepareWhisperAudio(audio16k);
      text = extractText(
        await pipe(prepared, {
          chunk_length_s: 30,
          stride_length_s: 5,
          ...whisperDecodeOptions(WHISPER_WINDOW_SAMPLES),
        }),
      );
    } else {
      text = await transcribeWithRetry(audio16k, async (prepared) =>
        extractText(await pipe(prepared, whisperDecodeOptions(prepared.length))),
      );
    }
    if (!text) {
      throw new Error(
        "Heard silence or could not understand speech. Try again closer to the mic.",
      );
    }
    await depsAppendLog([
      `whisper:infer_ok model=${model} chars=${text.length}`,
    ]);
    return text;
  } catch (err) {
    const wrapped = wrapInferError(err);
    await depsAppendLog([
      `whisper:infer_fail model=${model}`,
      ...formatErrDetails(err),
      `wrapped=${wrapped.message}`,
    ]);
    throw wrapped;
  }
}

/**
 * Transcribe a disk-backed capture session in overlapping windows.
 * Emits provisional text after each window; never loads the full recording.
 */
export async function transcribeWhisperSession(
  sessionId: string,
  sampleCount: number,
  model: WhisperModelId = "base.en",
  opts?: {
    onProgress?: (p: TranscribeProgress) => void;
    signal?: AbortSignal;
  },
): Promise<string> {
  if (sampleCount < MIN_SAMPLES) {
    throw new Error("Recording too short. Hold the mic a bit longer.");
  }
  const total = countWhisperWindows(sampleCount);
  const repo = modelRepo(model);
  let merged = "";
  await depsAppendLog([
    `whisper:session_start model=${model} session=${sessionId} samples=${sampleCount} windows=${total}`,
  ]);

  try {
    for (let i = 0; i < total; i++) {
      if (opts?.signal?.aborted) {
        throw new DOMException("Transcription cancelled.", "AbortError");
      }
      const offset = windowOffset(i);
      const remaining = sampleCount - offset;
      if (remaining < MIN_SAMPLES) break;
      const length = Math.min(WHISPER_WINDOW_SAMPLES, remaining);
      const chunk = await readSessionChunk(sessionId, offset, length);
      assertWhisperAudio(chunk);
      const piece = await inferWhisperChunk(repo, chunk, opts?.signal);
      merged = mergeOverlapText(merged, piece);
      opts?.onProgress?.({
        completed: i + 1,
        total,
        provisionalText: merged,
      });
      // Yield so React can paint provisional text / progress.
      await new Promise<void>((r) => setTimeout(r, 0));
    }
    if (!merged.trim()) {
      throw new Error(
        "Heard silence or could not understand speech. Try again closer to the mic.",
      );
    }
    await depsAppendLog([
      `whisper:session_ok model=${model} chars=${merged.length}`,
    ]);
    return merged.trim();
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    const wrapped = wrapInferError(err);
    await depsAppendLog([
      `whisper:session_fail model=${model}`,
      ...formatErrDetails(err),
      `wrapped=${wrapped.message}`,
    ]);
    throw wrapped;
  }
}

export function whisperModelLabel(id: WhisperModelId): string {
  switch (id) {
    case "tiny.en":
      return "Whisper tiny.en";
    case "small.en":
      return "Whisper small.en";
    default:
      return "Whisper base.en";
  }
}
