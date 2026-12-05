import type { ImportManuscriptStage } from "@/domain/import/importManuscript";

/**
 * Overall import progress (0–1) from an import stage and its detail text, for
 * the import toast's progress bar. The Story Bible fill is the long part, so
 * it gets most of the bar and moves per chapter ("Pass A 3/9"). Null while
 * the import waits for the writer (cloud AI question): no bar that pretends.
 */
export function importProgressFraction(
  stage: ImportManuscriptStage,
  detail?: string,
): number | null {
  const step = (detail ?? "").match(/(\d+)\s*(?:\/|of)\s*(\d+)/i);
  const frac = step && Number(step[2]) > 0 ? Math.min(1, Number(step[1]) / Number(step[2])) : null;
  switch (stage) {
    case "reading":
      return 0.03;
    case "ocr":
      return 0.03 + 0.12 * (frac ?? 0);
    case "asking":
      return null;
    case "detecting":
      return 0.15;
    case "ai-split":
      return 0.2;
    case "creating":
      return 0.3;
    case "analyzing": {
      if (/pass b/i.test(detail ?? "")) return 0.9;
      if (/pass c/i.test(detail ?? "")) return 0.93;
      // Pass A i/n: chunk i is running, so it counts half.
      if (step && frac != null) return 0.35 + 0.53 * Math.max(0, (Number(step[1]) - 0.5) / Number(step[2]));
      return 0.33;
    }
    case "applying-bible":
      return 0.96;
    case "done":
      return 1;
  }
}
