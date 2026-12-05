import { ThinkingLabel } from "@/components/ui/ThinkingLabel";

/** Default History pending verb. */
export const LOADING_TYPEWRITER_DEFAULT_LABEL = "Writing…";

/** Dot cycle length: label, label., label.., label... */
export const LOADING_TYPEWRITER_DOT_STEPS = 4;

/**
 * Build one typewriter frame. Pure — unit-tested.
 * Uses ASCII dots (not unicode …) so the cycle can grow/shrink frame-by-frame.
 */
export function typewriterFrame(label: string, step: number): string {
  const n = LOADING_TYPEWRITER_DOT_STEPS;
  const i = ((step % n) + n) % n;
  return `${label}${ ".".repeat(i) }`;
}

/**
 * Pending indicator for History cards. One shimmer verb ("Writing…") plus
 * one spinner. Callers may pass a more specific verb ("Imagining").
 */
export function LoadingTypewriter({
  label = LOADING_TYPEWRITER_DEFAULT_LABEL,
}: {
  label?: string;
}) {
  const text = label.endsWith("…") ? label : `${label}…`;
  return <ThinkingLabel label={text} />;
}
