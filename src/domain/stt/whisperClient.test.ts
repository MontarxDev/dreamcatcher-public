import { beforeEach, describe, expect, it, vi } from "vitest";

const pipeMock = vi.fn();
const pipelineMock = vi.fn(async () => pipeMock);

vi.mock("@xenova/transformers", () => ({
  pipeline: (...args: unknown[]) =>
    (pipelineMock as (...a: unknown[]) => unknown)(...args),
  env: { allowLocalModels: true, allowRemoteModels: true },
}));

vi.mock("@/domain/deps/installLog", () => ({
  depsAppendLog: vi.fn(async () => null),
  formatErrDetails: (err: unknown) => [
    `message=${err instanceof Error ? err.message : String(err)}`,
  ],
}));

import {
  assertWhisperAudio,
  resetWhisperPipelineForTests,
  transcribeWhisper,
} from "@/domain/stt/whisperClient";

function makeAudio(n = 3200): Float32Array {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = Math.sin(i / 20) * 0.2;
  return a;
}

describe("assertWhisperAudio", () => {
  it("rejects plain objects", () => {
    expect(() =>
      assertWhisperAudio({ array: makeAudio(), sampling_rate: 16000 }),
    ).toThrow(/Float32Array/);
  });

  it("rejects too-short audio", () => {
    expect(() => assertWhisperAudio(new Float32Array(100))).toThrow(
      /too short/i,
    );
  });

  it("rejects non-finite samples", () => {
    const a = makeAudio();
    a[0] = Number.NaN;
    expect(() => assertWhisperAudio(a)).toThrow(/invalid/i);
  });

  it("accepts Float32Array of sufficient length", () => {
    expect(() => assertWhisperAudio(makeAudio())).not.toThrow();
  });
});

describe("transcribeWhisper", () => {
  beforeEach(() => {
    resetWhisperPipelineForTests();
    pipeMock.mockReset();
    pipelineMock.mockClear();
    pipeMock.mockResolvedValue({ text: "  hello world  " });
  });

  it("passes the Float32Array directly to the pipeline (not an object wrapper)", async () => {
    const audio = makeAudio();
    const text = await transcribeWhisper(audio, "base.en");
    expect(text).toBe("hello world");
    expect(pipeMock).toHaveBeenCalledTimes(1);
    const arg = pipeMock.mock.calls[0]![0];
    // padded with lead/trail silence, still the raw Float32Array (no wrapper)
    expect(arg).toBeInstanceOf(Float32Array);
    expect(arg.length).toBeGreaterThan(audio.length);
    expect(pipeMock.mock.calls[0]![1]).toMatchObject({ no_repeat_ngram_size: 4 });
    expect(arg).not.toEqual(
      expect.objectContaining({ sampling_rate: expect.anything() }),
    );
  });

  it("rejects short recordings before calling the pipeline", async () => {
    await expect(
      transcribeWhisper(new Float32Array(100), "tiny.en"),
    ).rejects.toThrow(/too short/i);
    expect(pipeMock).not.toHaveBeenCalled();
  });

  it("wraps feature-extractor Object errors", async () => {
    pipeMock.mockRejectedValueOnce(
      new Error(
        "WhisperFeatureExtractor expects input to be a Float32Array or a Float64Array, but got Object instead.",
      ),
    );
    await expect(transcribeWhisper(makeAudio())).rejects.toThrow(
      /wrong format/i,
    );
  });
});
