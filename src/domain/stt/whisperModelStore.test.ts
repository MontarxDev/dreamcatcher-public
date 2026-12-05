/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...a: unknown[]) => (invokeMock as (...x: unknown[]) => unknown)(...a),
}));

import {
  WhisperModelMissingError,
  loadWhisperModelFiles,
  makeLocalFileCache,
  parseModelUrl,
  whisperStatus,
} from "@/domain/stt/whisperModelStore";

const REPO = "Xenova/whisper-base.en";

function setTauri(on: boolean) {
  const w = window as unknown as Record<string, unknown>;
  if (on) w.__TAURI_INTERNALS__ = {};
  else delete w.__TAURI_INTERNALS__;
}

beforeEach(() => {
  invokeMock.mockReset();
  setTauri(true);
});

describe("parseModelUrl", () => {
  it("reads repo and file from a Hugging Face resolve URL", () => {
    expect(
      parseModelUrl(`https://huggingface.co/${REPO}/resolve/main/config.json`),
    ).toEqual({ repo: REPO, file: "config.json" });
  });
  it("reads nested files (onnx/…)", () => {
    expect(
      parseModelUrl(`https://huggingface.co/${REPO}/resolve/main/onnx/encoder_model_quantized.onnx`),
    ).toEqual({ repo: REPO, file: "onnx/encoder_model_quantized.onnx" });
  });
  it("reads the local-model-path form Transformers.js tries first", () => {
    expect(parseModelUrl(`/models/${REPO}/tokenizer.json`)).toEqual({
      repo: REPO,
      file: "tokenizer.json",
    });
  });
  it("returns null for anything else", () => {
    expect(parseModelUrl("https://example.com/a.json")).toBeNull();
    expect(parseModelUrl("")).toBeNull();
  });
});

describe("makeLocalFileCache", () => {
  const bytes = new Uint8Array([1, 2, 3]).buffer;
  const cache = makeLocalFileCache({ [`${REPO}/config.json`]: bytes });

  it("answers from memory for a known file (no network)", async () => {
    const res = await cache.match(
      `https://huggingface.co/${REPO}/resolve/main/config.json`,
    );
    expect(res).toBeDefined();
    expect(new Uint8Array(await res!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(res!.status).toBe(200);
  });
  it("answers undefined for an unknown file so the loader fails closed", async () => {
    expect(
      await cache.match(`https://huggingface.co/${REPO}/resolve/main/nope.json`),
    ).toBeUndefined();
  });
  it("put() never stores anything", async () => {
    await cache.put("x", new Response("hi"));
    expect(
      await cache.match(`https://huggingface.co/${REPO}/resolve/main/x`),
    ).toBeUndefined();
  });
});

describe("whisperStatus", () => {
  it("is empty outside the desktop app", async () => {
    setTauri(false);
    expect(await whisperStatus()).toEqual([]);
    expect(invokeMock).not.toHaveBeenCalled();
  });
  it("asks Rust (local disk only)", async () => {
    invokeMock.mockResolvedValue([{ id: "base.en", present: true }]);
    expect(await whisperStatus()).toEqual([{ id: "base.en", present: true }]);
    expect(invokeMock).toHaveBeenCalledWith("stt_whisper_status");
  });
});

describe("loadWhisperModelFiles", () => {
  it("loads every available file through Rust", async () => {
    invokeMock.mockImplementation(async (_cmd: string, args: { file: string }) =>
      new TextEncoder().encode(args.file).buffer,
    );
    const files = await loadWhisperModelFiles(REPO);
    expect(Object.keys(files)).toContain(`${REPO}/onnx/encoder_model_quantized.onnx`);
    expect(Object.keys(files)).toContain(`${REPO}/config.json`);
    expect(invokeMock.mock.calls.every((c) => c[0] === "stt_whisper_read_file")).toBe(true);
  });
  it("tolerates a missing optional file", async () => {
    invokeMock.mockImplementation(async (_c: string, args: { file: string }) => {
      if (args.file === "generation_config.json") throw new Error("Missing");
      return new Uint8Array([9]).buffer;
    });
    const files = await loadWhisperModelFiles(REPO);
    expect(files[`${REPO}/generation_config.json`]).toBeUndefined();
  });
  it("throws a clear, offline-honest error when a required file is missing", async () => {
    invokeMock.mockImplementation(async (cmd: string, args: { file: string }) => {
      if (cmd === "stt_whisper_status") {
        return [{ id: "base.en", repo: REPO, present: false, path: "/data/models/stt/whisper/Xenova/whisper-base.en", missing: ["config.json"] }];
      }
      if (args?.file === "config.json") throw new Error("Missing");
      return new Uint8Array([9]).buffer;
    });
    const err = await loadWhisperModelFiles(REPO).catch((e) => e);
    expect(err).toBeInstanceOf(WhisperModelMissingError);
    expect(err.message).toMatch(/not installed/i);
    expect(err.message).toMatch(/Settings/);
    expect(err.message).toMatch(/\/data\/models\/stt\/whisper\/Xenova\/whisper-base\.en/);
    expect(err.message).toMatch(/never downloads|does not download|no internet is used/i);
  });
});
