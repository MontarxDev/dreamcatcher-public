import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * The ONNX runtime WASM that Transformers.js needs. By default it is fetched
 * from cdn.jsdelivr.net at first use; we serve it from the app itself
 * (`/ort/…`, copied into dist/ort at build) so voice has no CDN dependency.
 */
/** SIMD build only. Linux x86_64 WebKit has WASM SIMD; the plain fallback is not shipped. */
export const ORT_WASM_FILES = ["ort-wasm-simd.wasm"] as const;

export function ortWasmPath(file: string): string {
  return fileURLToPath(
    new URL(`../../node_modules/@xenova/transformers/dist/${file}`, import.meta.url),
  );
}

export function ortWasmMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  const m = /^\/ort\/([a-z0-9.-]+\.wasm)(?:\?.*)?$/i.exec(req.url ?? "");
  const file = m?.[1];
  if (!file || !(ORT_WASM_FILES as readonly string[]).includes(file)) {
    next();
    return;
  }
  res.setHeader("content-type", "application/wasm");
  res.setHeader("cache-control", "no-store");
  res.end(readFileSync(ortWasmPath(file)));
}

/** Vite plugin: dev middleware + emit into dist/ort/. */
export function ortWasmAssets() {
  return {
    name: "ort-wasm-assets",
    configureServer(server: {
      middlewares: { use: (fn: typeof ortWasmMiddleware) => void };
    }) {
      server.middlewares.use(ortWasmMiddleware);
    },
    generateBundle(this: {
      emitFile: (f: { type: "asset"; fileName: string; source: Uint8Array }) => void;
    }) {
      for (const f of ORT_WASM_FILES) {
        this.emitFile({ type: "asset", fileName: `ort/${f}`, source: readFileSync(ortWasmPath(f)) });
      }
    },
  };
}
