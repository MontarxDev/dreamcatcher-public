import { describe, expect, it, vi } from "vitest";
import { isSuspiciousTranscript, transcribeWithRetry } from "@/domain/stt/whisperRetry";

const SR = 16000;
function speech(sec: number, gaps: number[] = []): Float32Array {
  const a = new Float32Array(Math.round(sec * SR));
  for (let i = 0; i < a.length; i++) a[i] = Math.sin(i / 7) * 0.3;
  for (const g of gaps) a.fill(0, Math.round(g * SR), Math.round((g + 0.6) * SR));
  return a;
}

describe("isSuspiciousTranscript", () => {
  it.each([
    ["", 3],
    ["[Music]", 4],
    ["(music)", 4],
    ["*The Game*", 4],
    ["the the the the the the the the the the the the", 8],
    ["are", 11],
    ["The harbor is the C", 16],
  ])("flags %j over %ds", (t, s) => {
    expect(isSuspiciousTranscript(t, s)).toBe(true);
  });
  it.each([
    ["He opened the door and stepped into the cold hallway.", 5],
    ["Yes.", 1.5],
    ["No no no no no no no no.", 4],
    ["She was very very tired after the long climb and she had had enough of the cold.", 10],
  ])("accepts %j over %ds", (t, s) => {
    expect(isSuspiciousTranscript(t, s)).toBe(false);
  });
});

describe("transcribeWithRetry", () => {
  it("returns the first pass when it looks fine (one engine call)", async () => {
    const run = vi.fn(async () => "He opened the door and stepped into the cold hallway.");
    const out = await transcribeWithRetry(speech(5), run);
    expect(out).toBe("He opened the door and stepped into the cold hallway.");
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("retries in shorter pause-split pieces when the first pass is garbage", async () => {
    const run = vi.fn(async (a: Float32Array) =>
      a.length > 9 * SR ? "[Music]" : "A good short piece of speech here.",
    );
    const out = await transcribeWithRetry(speech(14, [4.7, 9.4]), run);
    expect(out).toMatch(/A good short piece/);
    expect(run.mock.calls.length).toBeGreaterThan(1);
    expect(out).not.toMatch(/Music/);
  });
  it("falls back to the most informative attempt when everything is poor", async () => {
    const run = vi.fn(async (a: Float32Array) => (a.length > 9 * SR ? "[Music]" : "ok"));
    const out = await transcribeWithRetry(speech(14, [4.7, 9.4]), run);
    expect(out.length).toBeGreaterThan(0);
    expect(out).not.toMatch(/Music/);
  });
  it("never throws away a first pass that is the best available", async () => {
    const run = vi.fn(async () => "yes");
    expect(await transcribeWithRetry(speech(4), run)).toBe("yes");
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("propagates engine errors", async () => {
    await expect(
      transcribeWithRetry(speech(3), async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });
});
