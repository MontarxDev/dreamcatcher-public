import { describe, expect, it } from "vitest";
import { ORT_WASM_BASE, configureTransformersEnv } from "@/domain/stt/whisperEnv";

function fakeEnv() {
  return {
    allowLocalModels: true,
    allowRemoteModels: true,
    useBrowserCache: true,
    useFSCache: true,
    useCustomCache: false,
    customCache: null as unknown,
    backends: { onnx: { wasm: { wasmPaths: "https://cdn.jsdelivr.net/x/", numThreads: 4 } } },
  };
}

describe("configureTransformersEnv", () => {
  it("desktop: remote loading is OFF, files come from the local store", () => {
    const env = fakeEnv();
    const cache = { match: async () => undefined, put: async () => {} };
    configureTransformersEnv(env as never, { localCache: cache });
    expect(env.allowRemoteModels).toBe(false);
    // local stays on only because Transformers.js refuses to start with both off
    expect(env.allowLocalModels).toBe(true);
    expect(env.useBrowserCache).toBe(false);
    expect(env.useFSCache).toBe(false);
    expect(env.useCustomCache).toBe(true);
    expect(env.customCache).toBe(cache);
  });
  it("always points the WASM runtime at the bundled /ort/ copy, never a CDN", () => {
    const env = fakeEnv();
    configureTransformersEnv(env as never, {});
    expect(env.backends.onnx.wasm.wasmPaths).toBe(ORT_WASM_BASE());
    expect(String(env.backends.onnx.wasm.wasmPaths)).not.toMatch(/jsdelivr|cdn|https?:\/\/(?!localhost|127\.0\.0\.1)/);
    expect(env.backends.onnx.wasm.numThreads).toBe(1);
  });
  it("web/dev (no local cache) leaves the legacy remote loader alone", () => {
    const env = fakeEnv();
    configureTransformersEnv(env as never, {});
    expect(env.allowRemoteModels).toBe(true);
    expect(env.useCustomCache).toBe(false);
  });
  it("copes with a mocked env that has no backends", () => {
    const env = { allowLocalModels: true, allowRemoteModels: true };
    expect(() => configureTransformersEnv(env as never, {})).not.toThrow();
  });
});
