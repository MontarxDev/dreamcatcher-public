/**
 * One place that decides where Transformers.js may load things from.
 *
 * Desktop app: model files come ONLY from the local model store (read through
 * Rust) via a custom cache; remote loading is switched off, so a missing model
 * is an error, never a silent download. The ONNX WASM runtime is served from
 * the app's own origin (`/ort/`), never a CDN.
 *
 * Plain browser (dev preview / unit tests): the legacy remote loader is left
 * alone so the web harness keeps working.
 */

export type LocalFileCache = {
  match(url: string): Promise<Response | undefined>;
  put(url: string, response: Response): Promise<void>;
};

type EnvLike = {
  allowLocalModels?: boolean;
  allowRemoteModels?: boolean;
  useBrowserCache?: boolean;
  useFSCache?: boolean;
  useCustomCache?: boolean;
  customCache?: unknown;
  backends?: {
    onnx?: { wasm?: { wasmPaths?: unknown; numThreads?: number } };
  };
};

/** Same-origin base of the bundled ONNX runtime (`ort-wasm-simd.wasm`). */
export function ORT_WASM_BASE(): string {
  const loc = (globalThis as { location?: Location }).location;
  const href = loc?.href && /^(https?|tauri):/.test(loc.href) ? loc.href : "http://localhost/";
  try {
    return new URL("/ort/", href).href;
  } catch {
    return "/ort/";
  }
}

export function configureTransformersEnv(
  env: EnvLike,
  opts: { localCache?: LocalFileCache },
): void {
  const wasm = env.backends?.onnx?.wasm;
  if (wasm) {
    wasm.wasmPaths = ORT_WASM_BASE();
    wasm.numThreads = 1;
  }
  if (opts.localCache) {
    // Transformers.js refuses to start if BOTH local and remote are off, so
    // local stays on: lookups hit our in-memory cache first and any miss is a
    // same-origin 404 (never the internet) because remote loading is off.
    env.allowLocalModels = true;
    env.allowRemoteModels = false;
    env.useBrowserCache = false;
    env.useFSCache = false;
    env.useCustomCache = true;
    env.customCache = opts.localCache;
  }
}
