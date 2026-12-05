import { measureProse } from "@/domain/style/measure";
import {
  MAX_STYLE_SAMPLES,
  profileFromMetrics,
  type ClosenessReport,
  type StyleProfile,
  type StyleSample,
} from "@/domain/style/profile";

/** Measure samples into a profile. Loaded only when Match My Style runs. */
export function buildProfileFromSamples(
  samples: StyleSample[],
  previous?: StyleProfile | null,
): StyleProfile {
  const text = samples.map((s) => s.text.trim()).filter(Boolean).join("\n\n");
  return profileFromMetrics(measureProse(text), samples, previous);
}

export function emptyStyleProfile(): StyleProfile {
  return profileFromMetrics(measureProse(""), [], null);
}

export function addStyleSample(
  profile: StyleProfile | null,
  sample: StyleSample,
): { profile: StyleProfile; error?: string } {
  const base = profile ?? emptyStyleProfile();
  if (!sample.text.trim()) {
    return { profile: base, error: "That sample is empty." };
  }
  if (base.samples.length >= MAX_STYLE_SAMPLES) {
    return { profile: base, error: `A profile holds ${MAX_STYLE_SAMPLES} samples.` };
  }
  const samples = [...base.samples, sample];
  return { profile: buildProfileFromSamples(samples, base) };
}

export function removeStyleSample(profile: StyleProfile, id: string): StyleProfile {
  return buildProfileFromSamples(
    profile.samples.filter((s) => s.id !== id),
    profile,
  );
}

/** Score a passage with the same measurements. The report holds those numbers. */
export function scorePassage(passage: string, profile: StyleProfile): ClosenessReport {
  return {
    passage: measureProse(passage),
    target: {
      pov: profile.pov,
      tense: profile.tense,
      avgSentenceWords: profile.avgSentenceWords,
      sentenceLengthSd: profile.sentenceLengthSd,
      dialogueRatio: profile.dialogueRatio,
      avgParagraphWords: profile.avgParagraphWords,
      readingGrade: profile.readingGrade,
      signatureWords: profile.signatureWords,
      avoidWords: profile.avoidWords,
    },
  };
}
