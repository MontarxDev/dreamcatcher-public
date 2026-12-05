import { bytesToGiB, type HardwareProfile } from "@/domain/hardware/probe";

export type LocalAiVerdict = "ready" | "capable" | "weak";

/** Smallest local model we recommend. Never suggest anything smaller (quality). */
export const RECOMMENDED_SMALL_MODEL = "llama3.2:3b";
export const MIN_RAM_GIB_FOR_LOCAL = 8;

export type LocalAiAssessment = {
  verdict: LocalAiVerdict;
  /** Honest one-liner for the tutorial. */
  headline: string;
  /** Model we would suggest pulling (only when capable). */
  suggestModel?: string;
  ramGiB: number;
  vramGiB: number;
};

/**
 * Pure: can this computer run a local model? `ready` = a model is installed;
 * `capable` = none installed but ≥8 GB RAM (or ≥6 GB VRAM); `weak` = below that
 * or unknown hardware. A heuristic, shown as "we think".
 */
export function assessLocalAi(
  hw: HardwareProfile | null,
  installedModels: readonly string[],
): LocalAiAssessment {
  const ramGiB = hw ? bytesToGiB(hw.ramTotalBytes) : 0;
  const vramGiB = hw
    ? Math.max(0, ...hw.gpus.map((g) => (g.vramBytes ? bytesToGiB(g.vramBytes) : 0)))
    : 0;
  if (installedModels.length > 0) {
    return {
      verdict: "ready",
      headline: `A local model is installed (${installedModels[0]}). Your writing can stay on this computer.`,
      ramGiB,
      vramGiB,
    };
  }
  if (ramGiB >= MIN_RAM_GIB_FOR_LOCAL || vramGiB >= 6) {
    return {
      verdict: "capable",
      headline: `No local model yet. We think this computer (${ramGiB} GB RAM${vramGiB ? `, ${vramGiB} GB VRAM` : ""}) can run ${RECOMMENDED_SMALL_MODEL} — install it later in Settings → AI, or add an API key now.`,
      suggestModel: RECOMMENDED_SMALL_MODEL,
      ramGiB,
      vramGiB,
    };
  }
  return {
    verdict: "weak",
    headline: hw
      ? `No local model, and we think this computer (${ramGiB} GB RAM) is too small to run one well. An API key gives you chapters, Story Bible fill and Match My Style.`
      : "We couldn't read this computer's hardware and found no local model. An API key gives you chapters, Story Bible fill and Match My Style.",
    ramGiB,
    vramGiB,
  };
}
