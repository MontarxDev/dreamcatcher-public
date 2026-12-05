/**
 * Hardware-aware Ollama model recommendations for DreamCatcher writers.
 * Capacity prefers GPU VRAM when known; otherwise system RAM − 4 GB headroom.
 * Sizes are approximate download/RAM guidance, not exact VRAM math.
 */

import type { HardwareProfile } from "@/domain/hardware/probe";
import { bytesToGiB } from "@/domain/hardware/probe";

/** UI / ranking band for writing-focused picks. */
export type ModelBand = "speed" | "balanced" | "quality";

export type ModelRec = {
  id: string;
  label: string;
  /** Approx download size label */
  sizeLabel: string;
  /** Approx download size in bytes (disk gate). */
  approxBytes: number;
  /** Suggested min capacity GB (VRAM or RAM-with-headroom). */
  ramGbMin: number;
  /** Legacy tier (maps to band). */
  tier: "light" | "balanced" | "quality" | "heavy";
  band: ModelBand;
  /** One-line “why for writers”. */
  reason: string;
  goodFor: string;
};

export type RecommendedModel = ModelRec & {
  bandLabel: string;
  /** Set when free disk is tight for this download. */
  diskWarning?: string;
};

export type RecommendResult = {
  /** Effective capacity used for ranking (VRAM or RAM−4). */
  capacityGb: number;
  /** System RAM GB when known (0 if only capacity supplied). */
  ramGb: number;
  /** GPU VRAM GB when that drove capacity; null otherwise. */
  vramGb: number | null;
  recommended: RecommendedModel[];
  others: RecommendedModel[];
  headline: string;
  diskNotes: string[];
  /** True when sizing used browser/deviceMemory estimate, not a desktop probe. */
  fromEstimate: boolean;
};

/** Input for pure recommender (profile preferred; number = RAM GB for tests). */
export type RecommendHardwareInput = {
  ramTotalGb?: number;
  capacityGb?: number;
  diskFreeBytes?: number;
  vramGb?: number | null;
  /** When true, headline uses browser-estimate wording (not "Detected"). */
  estimate?: boolean;
};

export const BAND_LABELS: Record<ModelBand, string> = {
  speed: "Speed",
  balanced: "Balanced writing",
  quality: "Higher quality",
};

/** Soft fit: allow models slightly above capacity. */
const CAPACITY_SOFT_GB = 2;
/** Keep this much free disk after a pull. */
const DISK_MARGIN_BYTES = 2 * 1024 ** 3;

/** Coding-oriented model id patterns — deprioritized for writers. */
const CODING_ID_RE =
  /coder|codellama|codegemma|starcoder|deepseek-coder|qwen2\.5-coder|code[-_]/i;

const GiB = 1024 ** 3;

/** Catalog of models known to work well for fiction on consumer hardware. */
export const OLLAMA_MODEL_CATALOG: ModelRec[] = [
  {
    id: "llama3.2:1b",
    label: "Llama 3.2 1B",
    sizeLabel: "~1.3 GB",
    approxBytes: Math.round(1.3 * GiB),
    ramGbMin: 4,
    tier: "light",
    band: "speed",
    reason: "Fastest brainstorms and short rewrites on weak laptops.",
    goodFor: "Brainstorm, Related Words, quick Describe",
  },
  {
    id: "llama3.2:3b",
    label: "Llama 3.2 3B",
    sizeLabel: "~2 GB",
    approxBytes: 2 * GiB,
    ramGbMin: 6,
    tier: "light",
    band: "speed",
    reason: "Quick prose drafts without waiting — great starter for 8GB machines.",
    goodFor: "Write, Rewrite, Expand day-to-day",
  },
  {
    id: "phi3:mini",
    label: "Phi-3 Mini",
    sizeLabel: "~2.2 GB",
    approxBytes: Math.round(2.2 * GiB),
    ramGbMin: 6,
    tier: "light",
    band: "speed",
    reason: "Snappy instruction-following for guided edits on smaller RAM.",
    goodFor: "Guided Write, Quick Edit, Feedback",
  },
  {
    id: "mistral:7b",
    label: "Mistral 7B",
    sizeLabel: "~4.1 GB",
    approxBytes: Math.round(4.1 * GiB),
    ramGbMin: 10,
    tier: "balanced",
    band: "balanced",
    reason: "Solid day-to-day prose and chapters on mid-range PCs.",
    goodFor: "Full chapters, Rewrite, Continuity",
  },
  {
    id: "llama3.1:8b",
    label: "Llama 3.1 8B",
    sizeLabel: "~4.7 GB",
    approxBytes: Math.round(4.7 * GiB),
    ramGbMin: 12,
    tier: "balanced",
    band: "balanced",
    reason: "Strong general fiction quality for regular chapter work.",
    goodFor: "Write Auto, Analyze, Draft chapters",
  },
  {
    id: "gemma2:9b",
    label: "Gemma 2 9B",
    sizeLabel: "~5.4 GB",
    approxBytes: Math.round(5.4 * GiB),
    ramGbMin: 14,
    tier: "quality",
    band: "quality",
    reason: "Richer creative prose when you have a little headroom.",
    goodFor: "Literary prose, Describe, Expand",
  },
  {
    id: "qwen2.5:14b",
    label: "Qwen 2.5 14B",
    sizeLabel: "~9 GB",
    approxBytes: 9 * GiB,
    ramGbMin: 20,
    tier: "quality",
    band: "quality",
    reason: "Higher-quality long-form when capacity is comfortable.",
    goodFor: "Draft full chapters, deep Rewrite",
  },
  {
    id: "llama3.1:70b",
    label: "Llama 3.1 70B (Q4)",
    sizeLabel: "~40 GB",
    approxBytes: 40 * GiB,
    ramGbMin: 48,
    tier: "heavy",
    band: "quality",
    reason: "Workstation-class long-form — only with lots of RAM/VRAM.",
    goodFor: "Best-in-class local quality",
  },
];

/** True for coding-oriented model tags (writers should not get these first). */
export function isCodingModelId(id: string): boolean {
  return CODING_ID_RE.test(id.trim());
}

/**
 * Normalize an Ollama model name for equality checks.
 * Strips digest suffixes and the `library/` registry prefix; does not collapse tags.
 */
export function normalizeOllamaModelName(name: string): string {
  let n = name.trim();
  if (!n) return "";
  // name@sha256:… → name
  const at = n.indexOf("@");
  if (at >= 0) n = n.slice(0, at);
  // registry/library/model:tag → model:tag (common Ollama listing forms)
  if (n.startsWith("library/")) n = n.slice("library/".length);
  return n;
}

/**
 * True when `wanted` (catalog id) is actually present in the installed list.
 * Exact tag match only — `llama3.2:1b` must not mark `llama3.2:3b` installed.
 */
export function isOllamaModelInstalled(
  installed: readonly string[],
  wanted: string,
): boolean {
  const w = normalizeOllamaModelName(wanted);
  if (!w) return false;
  for (const raw of installed) {
    const n = normalizeOllamaModelName(raw);
    if (!n) continue;
    if (n === w) return true;
    // Catalog without tag ↔ installed `:latest` only (not other sizes)
    if (!w.includes(":") && (n === `${w}:latest` || n === w)) return true;
    if (w.endsWith(":latest") && n === w.slice(0, -":latest".length)) return true;
  }
  return false;
}

/**
 * Effective capacity for model sizing.
 * Prefer max known GPU VRAM; else system RAM minus ~4 GB OS/app headroom.
 */
export function capacityFromHardware(hw: HardwareProfile): number {
  const vrams = hw.gpus
    .map((g) => g.vramBytes)
    .filter((b): b is number => b != null && b > 0);
  if (vrams.length > 0) {
    return Math.max(1, bytesToGiB(Math.max(...vrams)));
  }
  const ramGb = bytesToGiB(hw.ramTotalBytes);
  return Math.max(1, ramGb > 0 ? ramGb - 4 : 4);
}

export function capacityFromRamGb(ramGb: number): number {
  if (!Number.isFinite(ramGb) || ramGb <= 0) return 4;
  return Math.max(1, ramGb - 4);
}

/** Estimate device RAM in GB (browser hint; fallback only when probe fails). */
export function estimateRamGb(): number {
  try {
    const nav = navigator as Navigator & { deviceMemory?: number };
    if (typeof nav.deviceMemory === "number" && nav.deviceMemory > 0) {
      return nav.deviceMemory;
    }
  } catch {
    /* ignore */
  }
  return 8; // conservative default for laptops
}

function normalizeInput(
  input?: HardwareProfile | number | RecommendHardwareInput,
): {
  capacityGb: number;
  ramGb: number;
  vramGb: number | null;
  diskFreeBytes: number | null;
  fromEstimate: boolean;
} {
  if (input == null) {
    const ramGb = estimateRamGb();
    return {
      capacityGb: capacityFromRamGb(ramGb),
      ramGb,
      vramGb: null,
      diskFreeBytes: null,
      fromEstimate: true,
    };
  }

  if (typeof input === "number") {
    const ramGb = input;
    return {
      capacityGb: capacityFromRamGb(ramGb),
      ramGb,
      vramGb: null,
      diskFreeBytes: null,
      // Bare number = browser/test RAM without a desktop probe.
      fromEstimate: true,
    };
  }

  // HardwareProfile has ramTotalBytes
  if ("ramTotalBytes" in input && typeof input.ramTotalBytes === "number") {
    const hw = input as HardwareProfile;
    const ramGb = bytesToGiB(hw.ramTotalBytes);
    const vrams = hw.gpus
      .map((g) => g.vramBytes)
      .filter((b): b is number => b != null && b > 0);
    const vramGb =
      vrams.length > 0 ? bytesToGiB(Math.max(...vrams)) : null;
    return {
      capacityGb: capacityFromHardware(hw),
      ramGb,
      vramGb,
      diskFreeBytes:
        hw.diskHomeFreeBytes > 0 ? hw.diskHomeFreeBytes : null,
      fromEstimate: false,
    };
  }

  const partial = input as RecommendHardwareInput;
  let capacityGb = partial.capacityGb;
  let ramGb = partial.ramTotalGb ?? 0;
  let vramGb =
    partial.vramGb === undefined ? null : partial.vramGb;
  let fromEstimate = Boolean(partial.estimate);
  let fellBackToBrowserEstimate = false;

  if (capacityGb == null || !Number.isFinite(capacityGb)) {
    if (vramGb != null && vramGb > 0) {
      capacityGb = Math.max(1, vramGb);
    } else if (ramGb > 0) {
      capacityGb = capacityFromRamGb(ramGb);
    } else {
      ramGb = estimateRamGb();
      capacityGb = capacityFromRamGb(ramGb);
      fellBackToBrowserEstimate = true;
    }
  }

  return {
    capacityGb: Math.max(1, capacityGb),
    ramGb,
    vramGb,
    diskFreeBytes:
      partial.diskFreeBytes != null && partial.diskFreeBytes > 0
        ? partial.diskFreeBytes
        : null,
    fromEstimate: fromEstimate || fellBackToBrowserEstimate,
  };
}

function bandLabel(band: ModelBand): string {
  return BAND_LABELS[band];
}

function diskWarningFor(
  m: ModelRec,
  diskFreeBytes: number | null,
): string | undefined {
  if (diskFreeBytes == null) return undefined;
  const need = m.approxBytes + DISK_MARGIN_BYTES;
  if (diskFreeBytes < need) {
    const freeGb = bytesToGiB(diskFreeBytes);
    return `Needs more disk (≈${m.sizeLabel} + 2 GB free; ~${freeGb} GB free on home)`;
  }
  return undefined;
}

function fitsCapacity(m: ModelRec, capacityGb: number): boolean {
  return m.ramGbMin <= capacityGb + CAPACITY_SOFT_GB;
}

const GEMMA4_12B = "gemma4:12b";

function installedName(name: string): boolean {
  const n = normalizeOllamaModelName(name);
  return n === GEMMA4_12B || n.startsWith(`${GEMMA4_12B}:`);
}

/** 12 GB-class machines lead with a 7B–14B model, not the 3B speed card. */
function orderBestForCapacity(
  recommended: RecommendedModel[],
  capacityGb: number,
  installed: readonly string[],
  diskFreeBytes: number | null,
): RecommendedModel[] {
  if (capacityGb <= 10 || recommended.length === 0) return recommended;
  const gemmaInstalled = installed.some((name) => installedName(name));
  const mid = recommended.filter(
    (m) => m.ramGbMin >= 10 && m.ramGbMin <= 16 && m.id !== GEMMA4_12B,
  );
  const installedMid = mid.find((m) =>
    installed.some((name) => {
      const n = normalizeOllamaModelName(name);
      return n === m.id || n.startsWith(`${m.id}:`);
    }),
  );
  const best: RecommendedModel | undefined = gemmaInstalled && capacityGb <= 20
    ? enrich(
        {
          id: GEMMA4_12B,
          label: "Gemma 4 12B",
          sizeLabel: "~8 GB",
          approxBytes: 8 * GiB,
          ramGbMin: 12,
          tier: "balanced",
          band: "balanced",
          reason: "Fits a 12 GB GPU for chapter-length prose.",
          goodFor: "Write, Rewrite, Draft chapters",
        },
        diskFreeBytes,
      )
    : installedMid ??
      mid.find((m) => m.band === "balanced") ??
      recommended
        .filter((m) => m.band !== "speed")
        .sort((a, b) => b.ramGbMin - a.ramGbMin)[0];
  if (!best) return recommended;
  return [best, ...recommended.filter((m) => m.id !== best.id)];
}

function enrich(
  m: ModelRec,
  diskFreeBytes: number | null,
): RecommendedModel {
  return {
    ...m,
    bandLabel: bandLabel(m.band),
    diskWarning: diskWarningFor(m, diskFreeBytes),
  };
}

/**
 * Pick writing-first models for this machine.
 * Order: one Speed, one Balanced writing, one Higher quality when capacity allows;
 * coding models deprioritized; disk-tight models warned / pushed to others.
 */
export function recommendModelsForHardware(
  input?: HardwareProfile | number | RecommendHardwareInput,
  installedModels: readonly string[] = [],
): RecommendResult {
  const { capacityGb, ramGb, vramGb, diskFreeBytes, fromEstimate } =
    normalizeInput(input);

  const writingCatalog = OLLAMA_MODEL_CATALOG.filter(
    (m) => !isCodingModelId(m.id),
  );
  // Coding entries (if ever added) are always "others"
  const codingOnly = OLLAMA_MODEL_CATALOG.filter((m) =>
    isCodingModelId(m.id),
  ).map((m) => enrich(m, diskFreeBytes));

  const capacityFit = writingCatalog.filter((m) =>
    fitsCapacity(m, capacityGb),
  );
  const diskOk = (m: ModelRec) => !diskWarningFor(m, diskFreeBytes);

  // Prefer models that fit capacity AND disk for primary cards
  const primaryPool = capacityFit.filter(diskOk);
  const diskBlocked = capacityFit.filter((m) => !diskOk(m));

  const pick: ModelRec[] = [];
  const takeFirst = (band: ModelBand, pool: ModelRec[]) => {
    const hit = pool.find(
      (m) => m.band === band && !pick.some((p) => p.id === m.id),
    );
    if (hit) pick.push(hit);
  };

  // Speed band heuristic: prefer 3B over 1B when capacity ≥ 4; else smallest.
  const speedPool = primaryPool
    .filter((m) => m.band === "speed")
    .slice()
    .sort((a, b) => {
      if (capacityGb >= 4) {
        // Prefer llama3.2:3b, then phi3, then 1b
        const rank = (id: string) =>
          id.startsWith("llama3.2:3")
            ? 0
            : id.startsWith("phi3")
              ? 1
              : id.startsWith("llama3.2:1")
                ? 2
                : 3;
        return rank(a.id) - rank(b.id) || a.ramGbMin - b.ramGbMin;
      }
      return a.ramGbMin - b.ramGbMin;
    });
  if (speedPool[0]) pick.push(speedPool[0]);

  takeFirst("balanced", primaryPool);
  takeFirst("quality", primaryPool);

  // Fill gaps with next-best writing models that fit
  for (const m of primaryPool) {
    if (pick.length >= 3) break;
    if (!pick.some((p) => p.id === m.id)) pick.push(m);
  }

  // Low capacity: may only have speed — still show up to 3 light options
  if (pick.length === 0) {
    const fallback = writingCatalog
      .filter((m) => m.band === "speed")
      .slice(0, 3);
    pick.push(...fallback);
  }

  const recommended = orderBestForCapacity(
    pick.map((m) => enrich(m, diskFreeBytes)),
    capacityGb,
    installedModels,
    diskFreeBytes,
  );
  const recommendedIds = new Set(recommended.map((m) => m.id));

  const othersUnique: RecommendedModel[] = [];
  const pushOther = (m: ModelRec) => {
    if (recommendedIds.has(m.id)) return;
    if (othersUnique.some((o) => o.id === m.id)) return;
    othersUnique.push(enrich(m, diskFreeBytes));
  };
  for (const m of writingCatalog) pushOther(m);
  for (const m of diskBlocked) pushOther(m);
  for (const m of codingOnly) {
    if (!recommendedIds.has(m.id) && !othersUnique.some((o) => o.id === m.id)) {
      othersUnique.push(m);
    }
  }

  // Coding models always after writing others
  othersUnique.sort((a, b) => {
    const ac = isCodingModelId(a.id) ? 1 : 0;
    const bc = isCodingModelId(b.id) ? 1 : 0;
    return ac - bc || a.ramGbMin - b.ramGbMin;
  });

  const diskNotes: string[] = [];
  if (diskFreeBytes != null) {
    const freeGb = bytesToGiB(diskFreeBytes);
    if (freeGb > 0 && freeGb < 8) {
      diskNotes.push(
        `Only ~${freeGb} GB free on home — larger models may not fit.`,
      );
    }
    for (const m of recommended) {
      if (m.diskWarning) diskNotes.push(`${m.label}: ${m.diskWarning}`);
    }
  }

  let headline: string;
  if (vramGb != null && vramGb > 0 && !fromEstimate) {
    headline = `Using ~${vramGb} GB GPU VRAM for sizing`;
    if (ramGb > 0) headline += ` (${ramGb} GB system RAM).`;
    else headline += ".";
  } else if (fromEstimate && ramGb > 0) {
    headline = `Rough browser estimate ~${ramGb} GB RAM · ~${capacityGb} GB usable after headroom — not a desktop probe.`;
  } else if (ramGb > 0) {
    headline = `Detected ~${ramGb} GB RAM · ~${capacityGb} GB usable after headroom.`;
  } else {
    headline = `Using ~${capacityGb} GB capacity for sizing.`;
  }

  if (capacityGb <= 4) {
    headline += " Speed band: 1B–3B models for smooth writing.";
  } else if (capacityGb <= 10) {
    headline += " 3B–8B models are a sweet spot for prose.";
  } else if (capacityGb <= 20) {
    headline += " Balanced 7B–14B writing models should run well.";
  } else {
    headline += " You can try higher-quality models if storage allows.";
  }

  return {
    capacityGb,
    ramGb,
    vramGb,
    recommended,
    others: othersUnique,
    headline,
    diskNotes,
    fromEstimate,
  };
}
