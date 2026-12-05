import { describe, expect, it } from "vitest";
import {
  bytesToGiB,
  formatHardwareSummary,
  type HardwareProfile,
} from "./probe";

const base: HardwareProfile = {
  ramTotalBytes: 16 * 1024 ** 3,
  ramAvailableBytes: 8 * 1024 ** 3,
  cpuCores: 8,
  cpuModel: "Test CPU",
  gpus: [
    {
      name: "NVIDIA GeForce RTX 3080",
      vendor: "nvidia",
      vramBytes: 10 * 1024 ** 3,
    },
  ],
  diskHomeFreeBytes: 200 * 1024 ** 3,
  diskHomeTotalBytes: 500 * 1024 ** 3,
  arch: "amd64",
  notes: [],
};

describe("bytesToGiB", () => {
  it("rounds whole GiB", () => {
    expect(bytesToGiB(16 * 1024 ** 3)).toBe(16);
    expect(bytesToGiB(0)).toBe(0);
    expect(bytesToGiB(-1)).toBe(0);
  });
});

describe("formatHardwareSummary", () => {
  it("includes RAM, GPU VRAM, arch", () => {
    const s = formatHardwareSummary(base);
    expect(s).toContain("16 GB RAM");
    expect(s).toContain("8 GB available");
    expect(s).toContain("NVIDIA GeForce RTX 3080");
    expect(s).toContain("10 GB VRAM");
    expect(s).toContain("amd64");
    expect(s).toContain("200 GB free");
  });

  it("handles missing GPU and RAM", () => {
    const s = formatHardwareSummary({
      ...base,
      ramTotalBytes: 0,
      gpus: [],
      cpuModel: null,
    });
    expect(s).toContain("RAM unknown");
    expect(s).toContain("GPU unknown");
    expect(s).toContain("CPU unknown");
  });
});
