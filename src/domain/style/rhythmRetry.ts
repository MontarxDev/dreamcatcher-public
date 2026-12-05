import { useHistoryStore } from "@/stores/historyStore";
import {
  rhythmFromText,
  rhythmGuidance,
  RHYTHM_KNOBS,
  type SentenceRhythm,
} from "@/domain/style/rhythm";

/**
 * True when the draft's sentence-length spread is far from the sample.
 * Short or empty drafts are left alone: there is nothing stable to score.
 */
export function rhythmNeedsRetry(sample: SentenceRhythm, output: SentenceRhythm): boolean {
  if (sample.lengths.length < 2 || output.lengths.length < 2) return false;
  return Math.abs(output.variation - sample.variation) > RHYTHM_KNOBS.cvRetryGap;
}

/** Extra line appended after the original prompt. It is not a user-facing error. */
export function strongerRhythmGuidance(sample: SentenceRhythm): string {
  return (
    `${rhythmGuidance(sample)} ` +
    "The last draft's sentence-length spread missed the sample. " +
    "Match the sample's spread more closely on this pass. Keep the same story."
  );
}

function cvDistance(sample: SentenceRhythm, output: SentenceRhythm): number | null {
  if (output.lengths.length < 2) return null;
  return Math.abs(output.variation - sample.variation);
}

/**
 * One write, then at most one retry. The retry reuses the same History card
 * and appends stronger guidance at the end of the prompt. The card keeps
 * whichever draft's spread is closer to the sample. A failed retry keeps
 * the first draft.
 */
export async function withOneRhythmRetry(options: {
  enabled: boolean;
  sampleText: string;
  userPrompt: string;
  write: (prompt: string, intoCardId?: string) => Promise<string>;
}): Promise<string> {
  const id = await options.write(options.userPrompt);
  if (!options.enabled) return id;
  const sample = rhythmFromText(options.sampleText);
  const first = useHistoryStore.getState().cards.find((card) => card.id === id);
  const output = rhythmFromText(first?.content ?? "");
  if (!rhythmNeedsRetry(sample, output)) return id;
  const snap = first;
  const firstDistance = cvDistance(sample, output);
  const next = `${options.userPrompt}\n\n${strongerRhythmGuidance(sample)}`;
  try {
    await options.write(next, id);
  } catch {
    if (snap) {
      useHistoryStore.getState().updateCard(id, {
        content: snap.content,
        status: snap.status,
        error: snap.error,
      });
    }
    return id;
  }
  const second = useHistoryStore.getState().cards.find((card) => card.id === id);
  const secondDistance = cvDistance(sample, rhythmFromText(second?.content ?? ""));
  const retryIsCloser =
    firstDistance != null && secondDistance != null && secondDistance < firstDistance;
  if (!retryIsCloser && snap) {
    useHistoryStore.getState().updateCard(id, {
      content: snap.content,
      status: snap.status,
      error: snap.error,
    });
  }
  return id;
}
