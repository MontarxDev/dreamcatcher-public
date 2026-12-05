/** @vitest-environment happy-dom */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* ---------- static guard: the voice path has no way to reach the network ---- */

const ROOT = join(__dirname, "..", "..", "..");
function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\.(ts|tsx)$/.test(n)) out.push(p);
  }
  return out;
}
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const VOICE_FILES = [
  ...walk(join(ROOT, "src/domain/stt")),
  ...walk(join(ROOT, "src/components/voice")),
  join(ROOT, "src/stores/sttStore.ts"),
];

describe("voice path source guard", () => {
  it("found the voice sources", () => {
    expect(VOICE_FILES.length).toBeGreaterThan(8);
  });
  it.each(VOICE_FILES.map((f) => [f.replace(ROOT + "/", ""), f]))(
    "%s has no network primitives or remote URLs",
    (_name, file) => {
      const src = stripComments(readFileSync(file as string, "utf8"));
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toMatch(/XMLHttpRequest/);
      expect(src).not.toMatch(/\bWebSocket\b/);
      expect(src).not.toMatch(/\bEventSource\b/);
      expect(src).not.toMatch(/sendBeacon/);
      expect(src).not.toMatch(/https?:\/\/(?!localhost|127\.0\.0\.1)/);
    },
  );
  it.each(VOICE_FILES.map((f) => [f.replace(ROOT + "/", ""), f]))(
    "%s never imports a cloud AI module",
    (_name, file) => {
      const src = stripComments(readFileSync(file as string, "utf8"));
      expect(src).not.toMatch(/from\s+["']@\/ai\//);
      expect(src).not.toMatch(/cleanupChapterWithAi|callAI/);
    },
  );
});

describe("Tauri CSP", () => {
  const conf = JSON.parse(
    readFileSync(join(ROOT, "src-tauri/tauri.conf.json"), "utf8"),
  ) as { app: { security: { csp: string } } };
  const csp = conf.app.security.csp;
  const connect = /connect-src([^;]*)/.exec(csp)?.[1] ?? "";
  it("connect-src allows no internet host (voice models load from the local store)", () => {
    expect(connect).not.toMatch(/huggingface|hf\.co|jsdelivr|unpkg|cdn/i);
    expect(connect).not.toMatch(/https:\/\/(?!ipc\.localhost)[a-z*]/i);
  });
});

/* ---------- dynamic guard: run the real dictation path, count requests ------ */

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...a: unknown[]) => (invokeMock as (...x: unknown[]) => unknown)(...a),
}));
vi.mock("@/domain/deps/installLog", () => ({
  depsAppendLog: vi.fn(async () => null),
  formatErrDetails: () => [],
}));

const pipelineCalls: Array<{ repo: string; env: Record<string, unknown> }> = [];
const fakeEnv: Record<string, unknown> = {
  allowLocalModels: true,
  allowRemoteModels: true,
  useBrowserCache: true,
  useFSCache: true,
  useCustomCache: false,
  customCache: null,
  backends: { onnx: { wasm: { wasmPaths: "x", numThreads: 4 } } },
};
vi.mock("@xenova/transformers", () => ({
  env: fakeEnv,
  pipeline: async (_task: string, repo: string) => {
    pipelineCalls.push({ repo, env: { ...fakeEnv } });
    // a real load would call env.customCache.match for each file
    const cache = fakeEnv.customCache as { match(u: string): Promise<Response | undefined> };
    const r = await cache.match(`https://huggingface.co/${repo}/resolve/main/config.json`);
    if (!r) throw new Error("model file not found locally");
    return async () => ({ text: "um hello there" });
  },
}));

describe("dictation makes zero network requests", () => {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    calls.length = 0;
    pipelineCalls.length = 0;
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    globalThis.fetch = (async (u: unknown) => {
      calls.push(`fetch ${String(u)}`);
      throw new Error("network blocked by test");
    }) as typeof fetch;
    (globalThis as Record<string, unknown>).XMLHttpRequest = class {
      constructor() {
        calls.push("XMLHttpRequest");
      }
    };
    (globalThis as Record<string, unknown>).WebSocket = class {
      constructor(u: string) {
        calls.push(`WebSocket ${u}`);
      }
    };
    (navigator as unknown as Record<string, unknown>).sendBeacon = (u: string) => {
      calls.push(`beacon ${u}`);
      return false;
    };
    invokeMock.mockReset();
    invokeMock.mockImplementation(async () => new Uint8Array([1, 2, 3]).buffer);
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  it("transcribing a recording loads the model from the local store and never touches the network", async () => {
    const { resetWhisperPipelineForTests } = await import("@/domain/stt/whisperClient");
    resetWhisperPipelineForTests();
    const { transcribeCaptureResult } = await import("@/domain/stt/sttClient");
    const audio = new Float32Array(16000);
    for (let i = 0; i < audio.length; i++) audio[i] = Math.sin(i / 20) * 0.2;
    const out = await transcribeCaptureResult(
      { kind: "memory", audio },
      { engine: "whisper", whisperModel: "base.en" },
    );
    expect(out.text).toBe("um hello there");
    expect(calls).toEqual([]);
    expect(pipelineCalls.length).toBeGreaterThan(0);
    for (const c of pipelineCalls) {
      expect(c.env.allowRemoteModels).toBe(false);
      expect(c.env.useCustomCache).toBe(true);
    }
    // only local Rust commands were used
    for (const c of invokeMock.mock.calls) {
      expect(String(c[0])).toMatch(/^stt_/);
    }
  });

  it("a missing model fails closed with a clear message — no download attempt", async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === "stt_whisper_status") return [];
      throw new Error("Missing file");
    });
    const { resetWhisperPipelineForTests } = await import("@/domain/stt/whisperClient");
    resetWhisperPipelineForTests();
    const { transcribeCaptureResult } = await import("@/domain/stt/sttClient");
    const audio = new Float32Array(16000).fill(0.1);
    await expect(
      transcribeCaptureResult({ kind: "memory", audio }, { engine: "whisper", whisperModel: "tiny.en" }),
    ).rejects.toThrow(/not installed/i);
    expect(calls).toEqual([]);
    expect(invokeMock.mock.calls.some((c) => c[0] === "stt_whisper_download")).toBe(false);
  });
});

describe("optional AI step is isolated and opt-in", () => {
  const aiFiles = walk(join(ROOT, "src/domain/voiceAi")).filter((f) =>
    /from\s+["']@\/ai\//.test(readFileSync(f, "utf8")),
  );
  it("only rambleChat.ts (the opt-in off-topic filter) may import the AI layer", () => {
    expect(aiFiles.map((f) => f.replace(ROOT + "/", ""))).toEqual([
      "src/domain/voiceAi/rambleChat.ts",
    ]);
  });
  it("the ramble filter is OFF by default and gated by the setting", () => {
    const store = readFileSync(join(ROOT, "src/stores/settingsStore.ts"), "utf8");
    expect(store).toMatch(/sttRambleFilter:\s*false/);
    const post = stripComments(readFileSync(join(ROOT, "src/domain/voiceAi/postDictation.ts"), "utf8"));
    expect(post).toMatch(/if \(!opts\.ramble\)/);
  });
});
