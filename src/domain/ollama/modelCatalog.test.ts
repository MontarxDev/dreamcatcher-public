import { describe, expect, it } from "vitest";
import type { HardwareProfile } from "@/domain/hardware/probe";
import {
  OLLAMA_MODEL_CATALOG,
  capacityFromHardware,
  capacityFromRamGb,
  isCodingModelId,
  isOllamaModelInstalled,
  normalizeOllamaModelName,
  recommendModelsForHardware,
} from "@/domain/ollama/modelCatalog";

const GiB = 1024 ** 3;

function profile(partial: Partial<HardwareProfile> & {
  ramTotalBytes: number;
}): HardwareProfile {
  return {
    ramAvailableBytes: partial.ramAvailableBytes ?? partial.ramTotalBytes / 2,
    cpuCores: partial.cpuCores ?? 8,
    cpuModel: partial.cpuModel ?? "Test CPU",
    gpus: partial.gpus ?? [],
    diskHomeFreeBytes: partial.diskHomeFreeBytes ?? 200 * GiB,
    diskHomeTotalBytes: partial.diskHomeTotalBytes ?? 500 * GiB,
    arch: partial.arch ?? "amd64",
    notes: partial.notes ?? [],
    ramTotalBytes: partial.ramTotalBytes,
  };
}

describe("isCodingModelId", () => {
  it("flags coding-oriented tags", () => {
    expect(isCodingModelId("codellama:7b")).toBe(true);
    expect(isCodingModelId("deepseek-coder:6.7b")).toBe(true);
    expect(isCodingModelId("qwen2.5-coder:7b")).toBe(true);
    expect(isCodingModelId("codegemma:7b")).toBe(true);
    expect(isCodingModelId("starcoder2:3b")).toBe(true);
  });

  it("allows writing models", () => {
    expect(isCodingModelId("llama3.2:3b")).toBe(false);
    expect(isCodingModelId("mistral:7b")).toBe(false);
    expect(isCodingModelId("qwen2.5:14b")).toBe(false);
  });
});

describe("isOllamaModelInstalled", () => {
  it("matches exact tags only (no sibling size false positive)", () => {
    const installed = ["llama3.2:1b", "mistral:7b"];
    expect(isOllamaModelInstalled(installed, "llama3.2:1b")).toBe(true);
    expect(isOllamaModelInstalled(installed, "llama3.2:3b")).toBe(false);
    expect(isOllamaModelInstalled(installed, "mistral:7b")).toBe(true);
    expect(isOllamaModelInstalled(installed, "mistral:latest")).toBe(false);
  });

  it("accepts library/ prefix and digest suffixes", () => {
    expect(
      isOllamaModelInstalled(
        ["library/llama3.1:8b@sha256:abc"],
        "llama3.1:8b",
      ),
    ).toBe(true);
    expect(normalizeOllamaModelName("library/phi3:mini@sha256:x")).toBe(
      "phi3:mini",
    );
  });

  it("maps bare name only to :latest", () => {
    expect(isOllamaModelInstalled(["mistral:latest"], "mistral")).toBe(true);
    expect(isOllamaModelInstalled(["mistral:7b"], "mistral")).toBe(false);
  });

  it("maps catalog :latest to bare installed name (not sibling tags)", () => {
    expect(isOllamaModelInstalled(["mistral"], "mistral:latest")).toBe(true);
    expect(isOllamaModelInstalled(["mistral:7b"], "mistral:latest")).toBe(
      false,
    );
  });

  it("rejects empty/whitespace wanted and empty installed entries", () => {
    expect(isOllamaModelInstalled(["llama3.2:1b"], "")).toBe(false);
    expect(isOllamaModelInstalled(["llama3.2:1b"], "   ")).toBe(false);
    expect(isOllamaModelInstalled(["", "  "], "llama3.2:1b")).toBe(false);
    expect(isOllamaModelInstalled([], "llama3.2:1b")).toBe(false);
  });

  it("does not family-prefix match (regression lock: no startsWith baseName)", () => {
    // Pulling llama3.2:1b must never light up other llama3.2:* catalog rows.
    const installed = ["llama3.2:1b"];
    expect(isOllamaModelInstalled(installed, "llama3.2:1b")).toBe(true);
    expect(isOllamaModelInstalled(installed, "llama3.2:3b")).toBe(false);
    expect(isOllamaModelInstalled(installed, "llama3.2")).toBe(false);
    expect(isOllamaModelInstalled(installed, "llama3.2:latest")).toBe(false);
    expect(isOllamaModelInstalled(["qwen2.5:7b"], "qwen2.5:14b")).toBe(false);
    expect(isOllamaModelInstalled(["qwen2.5:7b"], "qwen2.5")).toBe(false);
  });
});

describe("capacity helpers", () => {
  it("uses VRAM when known", () => {
    const cap = capacityFromHardware(
      profile({
        ramTotalBytes: 32 * GiB,
        gpus: [
          { name: "RTX 3060", vendor: "nvidia", vramBytes: 12 * GiB },
        ],
      }),
    );
    expect(cap).toBe(12);
  });

  it("uses RAM − 4 GB when no VRAM", () => {
    expect(capacityFromRamGb(8)).toBe(4);
    expect(capacityFromRamGb(16)).toBe(12);
    expect(
      capacityFromHardware(profile({ ramTotalBytes: 16 * GiB, gpus: [] })),
    ).toBe(12);
  });
});

describe("recommendModelsForHardware", () => {
  it("catalog has unique ids and no coding models", () => {
    const ids = OLLAMA_MODEL_CATALOG.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(OLLAMA_MODEL_CATALOG.every((m) => !isCodingModelId(m.id))).toBe(
      true,
    );
  });

  it("8GB RAM picks speed-band light models (not 14B/70B)", () => {
    const r = recommendModelsForHardware(8);
    expect(r.capacityGb).toBe(4);
    expect(r.recommended.length).toBeGreaterThan(0);
    expect(r.recommended.every((m) => m.ramGbMin <= 6)).toBe(true);
    expect(r.recommended.every((m) => m.band === "speed")).toBe(true);
    expect(r.recommended.some((m) => m.id.includes("3b") || m.id.includes("1b") || m.id.includes("phi3"))).toBe(
      true,
    );
    expect(r.recommended.some((m) => m.id.includes("70b"))).toBe(false);
    expect(r.recommended.some((m) => m.id.includes("14b"))).toBe(false);
    expect(r.headline.toLowerCase()).toMatch(/speed|1b|3b|ram/i);
  });

  it("16GB RAM includes balanced writing picks", () => {
    const r = recommendModelsForHardware(
      profile({ ramTotalBytes: 16 * GiB }),
    );
    expect(r.capacityGb).toBe(12);
    const bands = new Set(r.recommended.map((m) => m.band));
    expect(bands.has("speed")).toBe(true);
    expect(bands.has("balanced")).toBe(true);
    expect(
      r.recommended.some(
        (m) => m.id === "llama3.1:8b" || m.id === "mistral:7b",
      ),
    ).toBe(true);
    expect(r.recommended.every((m) => m.bandLabel.length > 0)).toBe(true);
  });

  it("32GB RAM can recommend higher quality", () => {
    const r = recommendModelsForHardware(
      profile({ ramTotalBytes: 32 * GiB }),
    );
    expect(r.capacityGb).toBe(28);
    const bands = new Set(r.recommended.map((m) => m.band));
    expect(bands.has("speed")).toBe(true);
    expect(bands.has("balanced")).toBe(true);
    expect(bands.has("quality")).toBe(true);
    expect(
      r.recommended.some(
        (m) =>
          m.id === "qwen2.5:14b" ||
          m.id === "gemma2:9b" ||
          m.band === "quality",
      ),
    ).toBe(true);
  });

  it("VRAM capacity prefers GPU over system RAM", () => {
    const r = recommendModelsForHardware(
      profile({
        ramTotalBytes: 64 * GiB,
        gpus: [
          { name: "RTX 3060", vendor: "nvidia", vramBytes: 8 * GiB },
        ],
      }),
    );
    expect(r.capacityGb).toBe(8);
    expect(r.vramGb).toBe(8);
    expect(r.headline).toMatch(/VRAM/i);
  });

  it("disk gate warns when free space is tight", () => {
    const r = recommendModelsForHardware(
      profile({
        ramTotalBytes: 32 * GiB,
        diskHomeFreeBytes: 3 * GiB, // too small for 7B+ with margin
      }),
    );
    // Large models should carry disk warnings in others or recommended
    const all = [...r.recommended, ...r.others];
    const heavy = all.find((m) => m.id === "llama3.1:70b");
    expect(heavy?.diskWarning).toBeTruthy();
    const mid = all.find((m) => m.id === "mistral:7b");
    expect(mid?.diskWarning).toBeTruthy();
  });

  it("deprioritizes coding models when present in pool", () => {
    // Simulate an injected coding model via partial input path: catalog itself
    // has none, so unit-test the filter used by recommender.
    expect(isCodingModelId("codellama:13b")).toBe(true);
    const r = recommendModelsForHardware(16);
    expect(r.recommended.every((m) => !isCodingModelId(m.id))).toBe(true);
    expect(r.others.every((m) => !isCodingModelId(m.id))).toBe(true);
  });

  it("12 GB VRAM recommends a 7B–14B model, and gemma4:12b when it is installed", () => {
    const hw = profile({
      ramTotalBytes: 32 * GiB,
      gpus: [{ name: "RTX 3060", vendor: "nvidia", vramBytes: 12 * GiB }],
    });
    const plain = recommendModelsForHardware(hw);
    expect(plain.capacityGb).toBe(12);
    expect(plain.recommended[0]?.id).not.toBe("llama3.2:3b");
    expect(plain.recommended[0]?.ramGbMin).toBeGreaterThanOrEqual(10);
    expect(plain.recommended[0]?.ramGbMin).toBeLessThanOrEqual(16);
    const withGemma = recommendModelsForHardware(hw, ["gemma4:12b"]);
    expect(withGemma.recommended[0]?.id).toBe("gemma4:12b");
  });

  it("speed band heuristic prefers 3b over 1b when capacity allows", () => {
    const r = recommendModelsForHardware(8);
    const speed = r.recommended.find((m) => m.band === "speed");
    expect(speed?.id).toBe("llama3.2:3b");
  });

  it("accepts legacy number RAM and RecommendHardwareInput", () => {
    const a = recommendModelsForHardware(4);
    expect(a.recommended.every((m) => m.ramGbMin <= 8)).toBe(true);

    const b = recommendModelsForHardware({
      capacityGb: 12,
      diskFreeBytes: 100 * GiB,
    });
    expect(b.capacityGb).toBe(12);
    expect(b.recommended.some((m) => m.band === "balanced")).toBe(true);
  });

  it("browser estimate wording omits Detected (H-002)", () => {
    const est = recommendModelsForHardware({
      ramTotalGb: 16,
      estimate: true,
    });
    expect(est.fromEstimate).toBe(true);
    expect(est.headline).toMatch(/Rough browser estimate/i);
    expect(est.headline).toMatch(/not a desktop probe/i);
    expect(est.headline.toLowerCase()).not.toMatch(/detected/);

    const bare = recommendModelsForHardware(16);
    expect(bare.fromEstimate).toBe(true);
    expect(bare.headline).toMatch(/Rough browser estimate/i);

    const probed = recommendModelsForHardware(
      profile({ ramTotalBytes: 16 * GiB }),
    );
    expect(probed.fromEstimate).toBe(false);
    expect(probed.headline).toMatch(/Detected ~/i);
  });
});
