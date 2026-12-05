import { prepareWhisperAudio, prepareWhisperSegments } from "@/domain/stt/audioPrep";

const SR = 16000;

function speechWords(text: string): string[] {
  return (
    text
      .replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, " ")
      .toLowerCase()
      .match(/[a-z']+/g) ?? []
  );
}

/**
 * True when a Whisper result is almost certainly a failure rather than speech:
 * nothing but a non-speech tag ("[Music]"), far too few words for the clip
 * length, or a degenerate loop ("the the the …"). Deterministic and offline.
 */
export function isSuspiciousTranscript(text: string, seconds: number): boolean {
  const w = speechWords(text);
  if (w.length === 0) return true;
  if (seconds > 5 && w.length / seconds < 0.7) return true;
  if (w.length >= 12 && new Set(w).size / w.length < 0.3) return true;
  return false;
}

/** Piece length (seconds) for each retry, shortest last. */
const RETRY_SEGMENT_SECONDS = [6, 4];

/**
 * Run the engine once; if the result looks like a failure, re-run on shorter
 * pause-split pieces (Whisper is far more reliable on ~5 s pieces than on a
 * 10–30 s window of disfluent speech). Measured on the TTS corpus
 * (docs/qa/voice-offline-audit-2026-10-01.md).
 */
export async function transcribeWithRetry(
  samples: Float32Array,
  run: (prepared: Float32Array) => Promise<string>,
): Promise<string> {
  const seconds = samples.length / SR;
  const first = (await run(prepareWhisperAudio(samples))).trim();
  if (!isSuspiciousTranscript(first, seconds)) return first;

  let best = first;
  let bestWords = speechWords(first).length;
  for (const maxSec of RETRY_SEGMENT_SECONDS) {
    const parts: string[] = [];
    for (const seg of prepareWhisperSegments(samples, maxSec)) {
      parts.push((await run(seg)).trim());
    }
    const text = parts.filter(Boolean).join(" ").trim();
    if (!isSuspiciousTranscript(text, seconds)) return text;
    const n = speechWords(text).length;
    if (n > bestWords) {
      best = text;
      bestWords = n;
    }
  }
  return best;
}
