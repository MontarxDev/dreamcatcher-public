/**
 * Pure prompt builders for Tone Shift dual modes (Q4=C).
 * (1) Continue in tone — Write from cursor with tone tags
 * (2) Restyle selection — rewrite highlight → History Replace
 */

export type ToneContinuePromptOpts = {
  recentText: string;
  tones: string[];
  targetWords: number;
  creativity: number;
  proseModeInstruction: string;
  keyDetails?: string;
  continuityBlock?: string;
  variantIndex: number;
  variantCount: number;
};

export type ToneRestylePromptOpts = {
  original: string;
  truncated: boolean;
  tones: string[];
  variantIndex: number;
  variantCount: number;
};

/** Resolve display list; empty → subtle default for prompts. */
export function toneListLabel(tones: string[]): string {
  return tones.length > 0 ? tones.join(", ") : "subtle tonal shift";
}

/**
 * Continue-in-tone (Write path): new prose from the end of recent lookback.
 * Never rewrites existing manuscript text.
 */
export function buildToneContinuePrompt(opts: ToneContinuePromptOpts): string {
  const parts: string[] = [];
  parts.push(opts.proseModeInstruction);
  parts.push(`Creativity: ${opts.creativity.toFixed(2)} (0=least, 1=most)`);
  parts.push(`Target length: about ${opts.targetWords} words`);
  if (opts.keyDetails) {
    parts.push(`Key details: ${opts.keyDetails}`);
  }
  if (opts.variantCount > 1) {
    parts.push(
      `This is variant ${opts.variantIndex + 1} of ${opts.variantCount}. Make it meaningfully different from other variants.`,
    );
  }

  const toneList = toneListLabel(opts.tones);
  parts.push(
    `Mode: Tone Shift · Continue in tone — continue the story from the end of the recent prose, shifting into this tone: ${toneList}. Do not rewrite earlier text. Output only the new continuation, no preamble.`,
  );

  if (opts.continuityBlock?.trim()) {
    parts.push(opts.continuityBlock.trim());
  }

  if (opts.recentText.trim()) {
    parts.push(
      `Recent prose (continue from the end):\n"""\n${opts.recentText}\n"""`,
    );
  } else {
    parts.push(
      "The document is empty — write a strong opening passage for a novel scene in the requested tone.",
    );
  }

  return parts.join("\n\n");
}

/**
 * Restyle selection (Rewrite-like path): transform highlighted prose only.
 * History cards carry source range for Replace.
 */
export function buildToneRestylePrompt(opts: ToneRestylePromptOpts): string {
  const parts: string[] = [];
  const toneList = toneListLabel(opts.tones);
  parts.push("Task: Tone Shift · Restyle selection");
  parts.push(
    `Rewrite the selected passage so it fully adopts this tone: ${toneList}. Preserve plot facts, who is present, and continuity. Change voice, diction, pacing, and atmosphere to match the tone.`,
  );
  parts.push("Keep roughly the same length as the original.");
  if (opts.variantCount > 1) {
    parts.push(
      `This is variant ${opts.variantIndex + 1} of ${opts.variantCount}. Make it meaningfully different from other variants.`,
    );
  }
  parts.push("Output only the restyled passage. No preamble or explanation.");
  if (opts.truncated) {
    parts.push(
      "(Selection was truncated for length — restyle the provided excerpt only.)",
    );
  }
  parts.push(`Original:\n"""\n${opts.original}\n"""`);
  return parts.join("\n\n");
}

export const TONE_SHIFT_LABELS = {
  continue: "Write • Tone Shift · Continue",
  restyle: "Tone Shift • Restyle",
} as const;
