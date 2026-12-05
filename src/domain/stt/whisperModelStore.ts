import { invoke } from "@tauri-apps/api/core";
export { makeLocalFileCache, parseModelUrl } from "@/domain/stt/localFileCache";

/** Row returned by the Rust `stt_whisper_status` command (local disk only). */
export type WhisperModelInfo = {
  id: string;
  label: string;
  repo: string;
  approxBytes: number;
  present: boolean;
  path: string;
  missing: string[];
};

/** Files Transformers.js reads for a quantized Whisper pipeline. */
const FILES: Array<[string, boolean]> = [
  ["config.json", true],
  ["preprocessor_config.json", true],
  ["tokenizer.json", true],
  ["tokenizer_config.json", true],
  ["generation_config.json", false],
  ["onnx/encoder_model_quantized.onnx", true],
  ["onnx/decoder_model_merged_quantized.onnx", true],
];

export class WhisperModelMissingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WhisperModelMissingError";
  }
}

function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Install state of every Whisper model — reads the local disk only. */
export async function whisperStatus(): Promise<WhisperModelInfo[]> {
  if (!inTauri()) return [];
  return invoke<WhisperModelInfo[]>("stt_whisper_status");
}

/** One-time, user-initiated download (the ONLY online step in voice). */
export async function downloadWhisperModel(
  modelId: string,
): Promise<WhisperModelInfo> {
  return invoke<WhisperModelInfo>("stt_whisper_download", { modelId });
}

/**
 * Read every file of an installed model through Rust. Throws
 * `WhisperModelMissingError` (clear, offline-honest text) if a required file
 * is not on disk. Never touches the network.
 */
export async function loadWhisperModelFiles(
  repo: string,
): Promise<Record<string, ArrayBuffer>> {
  const files: Record<string, ArrayBuffer> = {};
  for (const [file, required] of FILES) {
    try {
      files[`${repo}/${file}`] = await invoke<ArrayBuffer>("stt_whisper_read_file", {
        repo,
        file,
      });
    } catch (err) {
      if (!required) continue;
      throw await missingError(repo, file, err);
    }
  }
  return files;
}

async function missingError(repo: string, file: string, cause: unknown): Promise<Error> {
  let path = "";
  try {
    const info = (await whisperStatus()).find((m) => m.repo === repo);
    path = info?.path ?? "";
  } catch {
    /* status is best effort */
  }
  const where = path
    ? ` You can also copy the model folder into ${path}.`
    : "";
  const detail = cause instanceof Error ? ` (${cause.message})` : "";
  return new WhisperModelMissingError(
    `The speech model (${repo.split("/").pop()}) is not installed — missing ${file}${detail}. ` +
      `Open Settings → Voice and press Download once (needs internet one time), or side-load the files.${where} ` +
      `Dictation never downloads anything by itself, and no audio ever leaves this computer.`,
  );
}
