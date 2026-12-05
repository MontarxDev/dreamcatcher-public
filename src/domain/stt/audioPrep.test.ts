import { describe, expect, it } from "vitest";
import {
  LEAD_PAD_SAMPLES,
  prepareWhisperAudio,
  trimLongSilences,
  splitAtPauses,
  prepareWhisperSegments,
  whisperDecodeOptions,
} from "@/domain/stt/audioPrep";

const SR = 16000;
function tone(sec: number, amp = 0.3): Float32Array {
  const a = new Float32Array(Math.round(sec * SR));
  for (let i = 0; i < a.length; i++) a[i] = Math.sin(i / 9) * amp;
  return a;
}
function silence(sec: number, noise = 0): Float32Array {
  const a = new Float32Array(Math.round(sec * SR));
  if (noise) for (let i = 0; i < a.length; i++) a[i] = ((i * 7919) % 200 - 100) / 100 * noise;
  return a;
}
function cat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

describe("trimLongSilences", () => {
  it("shortens a 3 s pause between speech to ~0.6 s", () => {
    const a = cat(tone(1), silence(3), tone(1));
    const out = trimLongSilences(a);
    const sec = out.length / SR;
    expect(sec).toBeGreaterThan(2.5);
    expect(sec).toBeLessThan(2.8);
  });
  it("leaves ordinary pauses (<= 1 s) untouched", () => {
    const a = cat(tone(1), silence(0.8), tone(1));
    expect(trimLongSilences(a).length).toBe(a.length);
  });
  it("treats low-level room noise as silence", () => {
    const a = cat(tone(1), silence(3, 0.004), tone(1));
    expect(trimLongSilences(a).length / SR).toBeLessThan(2.8);
  });
  it("never drops speech samples", () => {
    const a = cat(tone(1), silence(3), tone(1.5, 0.2));
    const energy = (x: Float32Array) => x.reduce((s, v) => s + Math.abs(v), 0);
    const out = trimLongSilences(a);
    expect(energy(out)).toBeCloseTo(energy(a), 3);
  });
  it("trims very long leading/trailing silence", () => {
    const a = cat(silence(5), tone(1), silence(5));
    expect(trimLongSilences(a).length / SR).toBeLessThan(2.5);
  });
  it("returns all-silence input as a finite non-empty array", () => {
    const out = trimLongSilences(silence(4));
    expect(out.length).toBeGreaterThan(0);
    expect(out.every(Number.isFinite)).toBe(true);
  });
  it("is fast on 30 s of audio", () => {
    const a = cat(tone(10), silence(10), tone(10));
    const t = Date.now();
    trimLongSilences(a);
    expect(Date.now() - t).toBeLessThan(500);
  });
});

describe("prepareWhisperAudio", () => {
  it("adds lead and trail silence so speech never starts at sample 0", () => {
    const a = tone(1);
    const out = prepareWhisperAudio(a);
    expect(out.length).toBe(a.length + 2 * LEAD_PAD_SAMPLES);
    expect(out[0]).toBe(0);
    expect(out[out.length - 1]).toBe(0);
    expect(out[LEAD_PAD_SAMPLES + 100]).toBe(a[100]);
  });
  it("returns a Float32Array", () => {
    expect(prepareWhisperAudio(tone(0.5))).toBeInstanceOf(Float32Array);
  });
});

describe("whisperDecodeOptions", () => {
  it("caps new tokens by clip duration so a hallucination loop cannot run away", () => {
    const o = whisperDecodeOptions(3 * SR);
    expect(o.max_new_tokens).toBeLessThanOrEqual(60);
    expect(o.max_new_tokens).toBeGreaterThanOrEqual(24);
  });
  it("never exceeds Whisper's 448-token decoder limit", () => {
    expect(whisperDecodeOptions(30 * SR).max_new_tokens).toBeLessThanOrEqual(440);
  });
  it("blocks repeating 4-grams", () => {
    expect(whisperDecodeOptions(SR).no_repeat_ngram_size).toBe(4);
  });
});

/** speech = loud tone seconds, gap = near-silence seconds */
function build(parts: Array<["s" | "g", number]>): Float32Array {
  const SR = 16000;
  const total = parts.reduce((n, [, s]) => n + Math.round(s * SR), 0);
  const out = new Float32Array(total);
  let o = 0;
  for (const [k, s] of parts) {
    const n = Math.round(s * SR);
    for (let i = 0; i < n; i++) {
      out[o + i] = k === "s" ? Math.sin(i / 7) * 0.3 : (Math.sin(i / 3) * 0.0005);
    }
    o += n;
  }
  return out;
}

describe("splitAtPauses", () => {
  it("leaves short audio as a single segment", () => {
    const a = build([["s", 3], ["g", 0.5], ["s", 3]]);
    const segs = splitAtPauses(a, 12);
    expect(segs).toHaveLength(1);
    expect(segs[0]!.length).toBe(a.length);
  });

  it("splits long audio at pauses, never inside speech, losing no samples", () => {
    const a = build([["s", 5], ["g", 0.6], ["s", 5], ["g", 0.6], ["s", 5], ["g", 0.6], ["s", 5]]);
    const segs = splitAtPauses(a, 12);
    expect(segs.length).toBeGreaterThanOrEqual(2);
    expect(segs.reduce((n, s) => n + s.length, 0)).toBe(a.length);
    for (const s of segs) expect(s.length).toBeLessThanOrEqual(12 * 16000);
    // each cut sits in a gap: the samples either side of a boundary are quiet
    let off = 0;
    for (let i = 0; i < segs.length - 1; i++) {
      off += segs[i]!.length;
      expect(Math.abs(a[off - 1]!)).toBeLessThan(0.01);
      expect(Math.abs(a[off]!)).toBeLessThan(0.01);
    }
  });

  it("hard-cuts continuous speech that has no pause, still lossless and bounded", () => {
    const a = build([["s", 30]]);
    const segs = splitAtPauses(a, 12);
    expect(segs.length).toBeGreaterThanOrEqual(3);
    expect(segs.reduce((n, s) => n + s.length, 0)).toBe(a.length);
    for (const s of segs) expect(s.length).toBeLessThanOrEqual(12 * 16000);
  });

  it("ignores very short dips (a stutter's micro-gap) when a real pause exists", () => {
    const a = build([["s", 4], ["g", 0.1], ["s", 4], ["g", 0.7], ["s", 6], ["g", 0.1], ["s", 4]]);
    const segs = splitAtPauses(a, 12);
    const first = segs[0]!.length / 16000;
    expect(first).toBeGreaterThan(8); // cut at the 0.7 s pause, not the 0.1 s dip
  });

  it("handles empty input", () => {
    expect(splitAtPauses(new Float32Array(0), 12)).toEqual([new Float32Array(0)]);
  });
});

describe("prepareWhisperSegments", () => {
  it("short clip: one padded segment identical to prepareWhisperAudio", () => {
    const a = build([["s", 2], ["g", 0.4], ["s", 2]]);
    const segs = prepareWhisperSegments(a, 12);
    expect(segs).toHaveLength(1);
    expect(segs[0]).toEqual(prepareWhisperAudio(a));
  });
  it("long clip: every segment is padded and within the cap", () => {
    const a = build([["s", 6], ["g", 2], ["s", 6], ["g", 2], ["s", 6], ["g", 2], ["s", 6]]);
    const segs = prepareWhisperSegments(a, 12);
    expect(segs.length).toBeGreaterThanOrEqual(2);
    for (const s of segs) {
      expect(s.length).toBeLessThanOrEqual(12 * 16000 + 2 * LEAD_PAD_SAMPLES);
      expect(Math.abs(s[0]!)).toBeLessThan(1e-6); // lead pad
      expect(Math.abs(s[s.length - 1]!)).toBeLessThan(1e-6); // trail pad
    }
  });
});
