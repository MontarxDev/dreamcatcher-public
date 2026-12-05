/**
 * Deterministic, offline audio preparation for Whisper (16 kHz mono float).
 *
 * Measured on the local TTS disfluency corpus (docs/qa/voice-offline-audit):
 *  - Whisper loops ("the the the …") or hallucinates ("[Music]", "You") when
 *    speech starts at sample 0, ends abruptly, or contains multi-second
 *    pauses; short lead/trail silence + shortening long pauses fixes most of it.
 *  - Capping new tokens by clip length and forbidding repeated 4-grams stops
 *    the runaway repetition loops that disfluent speech triggers.
 */

const SR = 16000;
const FRAME = 320; // 20 ms
/** Silence longer than this is shortened. */
const MAX_SILENCE_FRAMES = 50; // 1.0 s
/** …down to this much. */
const KEEP_SILENCE_FRAMES = 30; // 0.6 s
const KEEP_HEAD_FRAMES = 15;
/** Lead/trail padding added before inference (0.4 s). */
export const LEAD_PAD_SAMPLES = Math.round(0.4 * SR);

function frameRms(samples: Float32Array): Float32Array {
  const n = Math.floor(samples.length / FRAME);
  const out = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let s = 0;
    const o = f * FRAME;
    for (let i = 0; i < FRAME; i++) {
      const v = samples[o + i]!;
      s += v * v;
    }
    out[f] = Math.sqrt(s / FRAME);
  }
  return out;
}

function percentile(sorted: Float32Array, p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))));
  return sorted[idx]!;
}

/**
 * Shorten silences longer than 1 s to 0.6 s (and long leading/trailing
 * silence likewise). Speech frames are copied untouched.
 */
export function trimLongSilences(samples: Float32Array): Float32Array {
  const rms = frameRms(samples);
  const nFrames = rms.length;
  if (nFrames === 0) return samples;
  const sorted = Float32Array.from(rms).sort();
  const floor = percentile(sorted, 0.1);
  const peak = percentile(sorted, 0.95);
  const thr = Math.min(Math.max(floor * 3, 0.006), Math.max(0.006, peak * 0.25));
  const isSilent = (f: number) => rms[f]! < thr;

  const keepRanges: Array<[number, number]> = []; // sample ranges to copy
  let f = 0;
  let allSilent = true;
  for (let k = 0; k < nFrames; k++) {
    if (!isSilent(k)) {
      allSilent = false;
      break;
    }
  }
  if (allSilent) {
    const keep = Math.min(samples.length, KEEP_SILENCE_FRAMES * FRAME);
    return samples.slice(0, keep);
  }
  while (f < nFrames) {
    if (!isSilent(f)) {
      let e = f;
      while (e < nFrames && !isSilent(e)) e++;
      keepRanges.push([f * FRAME, e * FRAME]);
      f = e;
      continue;
    }
    let e = f;
    while (e < nFrames && isSilent(e)) e++;
    const len = e - f;
    const atStart = f === 0;
    const atEnd = e === nFrames;
    if (len <= MAX_SILENCE_FRAMES) {
      keepRanges.push([f * FRAME, e * FRAME]);
    } else if (atStart) {
      keepRanges.push([(e - KEEP_HEAD_FRAMES) * FRAME, e * FRAME]);
    } else if (atEnd) {
      keepRanges.push([f * FRAME, (f + KEEP_HEAD_FRAMES) * FRAME]);
    } else {
      const tail = KEEP_SILENCE_FRAMES - KEEP_HEAD_FRAMES;
      keepRanges.push([f * FRAME, (f + KEEP_HEAD_FRAMES) * FRAME]);
      keepRanges.push([(e - tail) * FRAME, e * FRAME]);
    }
    f = e;
  }
  // include the sub-frame remainder after the last full frame
  const tailStart = nFrames * FRAME;
  if (tailStart < samples.length) keepRanges.push([tailStart, samples.length]);

  let total = 0;
  for (const [a, b] of keepRanges) total += b - a;
  if (total === samples.length) return samples;
  const out = new Float32Array(total);
  let o = 0;
  for (const [a, b] of keepRanges) {
    out.set(samples.subarray(a, b), o);
    o += b - a;
  }
  return out;
}

/** Shorten long pauses, then add lead/trail silence. Always a fresh array. */
export function prepareWhisperAudio(samples: Float32Array): Float32Array {
  const body = trimLongSilences(samples);
  const out = new Float32Array(body.length + 2 * LEAD_PAD_SAMPLES);
  out.set(body, LEAD_PAD_SAMPLES);
  return out;
}

export type WhisperDecodeOptions = {
  max_new_tokens: number;
  no_repeat_ngram_size: number;
};

/** Per-clip decoder limits (samples at 16 kHz). Whisper's hard limit is 448. */
export function whisperDecodeOptions(sampleCount: number): WhisperDecodeOptions {
  const sec = Math.max(1, sampleCount / SR);
  const tokens = Math.ceil(sec * 8) + 16;
  return {
    max_new_tokens: Math.min(440, Math.max(24, tokens)),
    no_repeat_ngram_size: 4,
  };
}

const MIN_SPLIT_GAP_FRAMES = 15; // 0.3 s: a real pause, not a stutter's micro-dip

/**
 * Split long audio into segments of at most `maxSec` seconds, cutting in the
 * middle of pauses (never inside speech when a pause exists). Whisper decodes
 * ~10 s pieces far more reliably than 30 s ones on disfluent / pause-heavy
 * speech, and its repeated-n-gram guard then only applies within a segment,
 * so a sentence the speaker really says twice is not suppressed. Lossless:
 * concatenating the segments gives back the input.
 */
export function splitAtPauses(samples: Float32Array, maxSec = 12): Float32Array[] {
  const max = Math.round(maxSec * SR);
  if (samples.length <= max) return [samples];
  const rms = frameRms(samples);
  const sorted = Float32Array.from(rms).sort();
  const floor = percentile(sorted, 0.1);
  const peak = percentile(sorted, 0.95);
  const thr = Math.min(Math.max(floor * 3, 0.006), Math.max(0.006, peak * 0.25));

  // interior pauses: [centreSample, lengthFrames]
  const gaps: Array<[number, number]> = [];
  let f = 0;
  while (f < rms.length) {
    if (rms[f]! >= thr) {
      f++;
      continue;
    }
    let e = f;
    while (e < rms.length && rms[e]! < thr) e++;
    if (f > 0 && e < rms.length && e - f >= MIN_SPLIT_GAP_FRAMES) {
      gaps.push([Math.round(((f + e) / 2) * FRAME), e - f]);
    }
    f = e;
  }

  const segs: Float32Array[] = [];
  let start = 0;
  while (samples.length - start > max) {
    const lo = start + Math.round(0.4 * max);
    const hi = start + max;
    let cut = -1;
    let best = 0;
    for (const [c, len] of gaps) {
      if (c >= lo && c <= hi && len >= best) {
        best = len;
        cut = c;
      }
    }
    if (cut < 0) {
      for (const [c, len] of gaps) {
        if (c > start + 2 * SR && c <= hi && len >= best) {
          best = len;
          cut = c;
        }
      }
    }
    if (cut < 0) {
      // no pause at all: cut at the quietest frame in the last 40 % of the window
      let minV = Infinity;
      const f0 = Math.floor((start + Math.round(0.6 * max)) / FRAME);
      const f1 = Math.min(rms.length - 1, Math.floor(hi / FRAME));
      for (let k = f0; k <= f1; k++) {
        if (rms[k]! <= minV) {
          minV = rms[k]!;
          cut = k * FRAME;
        }
      }
      if (cut <= start) cut = hi;
    }
    segs.push(samples.subarray(start, cut));
    start = cut;
  }
  segs.push(samples.subarray(start));
  return segs;
}

/** Trim long pauses, split at pauses into <= maxSec pieces, pad each piece. */
export function prepareWhisperSegments(samples: Float32Array, maxSec = 12): Float32Array[] {
  const body = trimLongSilences(samples);
  return splitAtPauses(body, maxSec).map((seg) => {
    const out = new Float32Array(seg.length + 2 * LEAD_PAD_SAMPLES);
    out.set(seg, LEAD_PAD_SAMPLES);
    return out;
  });
}
