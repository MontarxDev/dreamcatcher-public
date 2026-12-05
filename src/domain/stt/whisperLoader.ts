import { configureTransformersEnv } from "@/domain/stt/whisperEnv";
import { makeLocalFileCache } from "@/domain/stt/localFileCache";
import { loadWhisperModelFiles } from "@/domain/stt/whisperModelStore";

type EnvLike = Parameters<typeof configureTransformersEnv>[0];

export function runningInDesktopApp(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * Files to hand the inference worker (desktop only). The worker cannot call
 * Tauri `invoke`, so the main thread reads them from the local model store.
 * Throws `WhisperModelMissingError` when the model is not installed.
 */
export async function modelFilesForWorker(
  repo: string,
): Promise<Record<string, ArrayBuffer> | null> {
  return runningInDesktopApp() ? loadWhisperModelFiles(repo) : null;
}

/** Point Transformers.js at the local store (desktop) or leave web/dev as is. */
export function applyModelFiles(
  env: EnvLike,
  files: Record<string, ArrayBuffer> | null,
): void {
  if (files) {
    configureTransformersEnv(env, { localCache: makeLocalFileCache(files) });
  } else {
    env.allowLocalModels = false;
    configureTransformersEnv(env, {});
  }
}

/** Main-thread equivalent of the worker `init` message. */
export async function configureEnvForRepo(env: EnvLike, repo: string): Promise<void> {
  applyModelFiles(env, await modelFilesForWorker(repo));
}
