import { invoke } from "@tauri-apps/api/core";

export type GpuVendor = "nvidia" | "amd" | "intel" | "other";

export type GpuInfo = {
  name: string;
  vendor: GpuVendor;
  /** Bytes when known; null if unknown. */
  vramBytes: number | null;
};

export type HardwareArch = "amd64" | "arm64" | "other";

/**
 * Host hardware from Rust `hardware_probe` (`/proc`, GPU tools, home disk).
 * Never invents numbers — zeros/empty + notes when a source is missing.
 */
export type HardwareProfile = {
  ramTotalBytes: number;
  ramAvailableBytes: number;
  cpuCores: number;
  cpuModel: string | null;
  gpus: GpuInfo[];
  diskHomeFreeBytes: number;
  diskHomeTotalBytes: number | null;
  arch: HardwareArch;
  notes: string[];
};

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Invoke host hardware probe. Throws outside Tauri or on IPC failure. */
export async function probeHardware(): Promise<HardwareProfile> {
  if (!isTauri()) {
    throw new Error("Hardware probe requires the desktop app");
  }
  return invoke<HardwareProfile>("hardware_probe");
}

/** Format bytes as whole GiB for UI headlines (e.g. 16). */
export function bytesToGiB(bytes: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  return Math.round(bytes / (1024 * 1024 * 1024));
}

/** One-line human summary for the hardware card (pure; testable). */
export function formatHardwareSummary(p: HardwareProfile): string {
  const ramGb = bytesToGiB(p.ramTotalBytes);
  const availGb = bytesToGiB(p.ramAvailableBytes);
  const freeDiskGb = bytesToGiB(p.diskHomeFreeBytes);
  const cpu = p.cpuModel?.trim() || "CPU unknown";
  const gpuPart =
    p.gpus.length === 0
      ? "GPU unknown"
      : p.gpus
          .map((g) => {
            const vram =
              g.vramBytes != null && g.vramBytes > 0
                ? ` · ${bytesToGiB(g.vramBytes)} GB VRAM`
                : "";
            return `${g.name}${vram}`;
          })
          .join("; ");

  const ramPart =
    ramGb > 0
      ? `${ramGb} GB RAM (${availGb} GB available)`
      : "RAM unknown";

  return `${ramPart} · ${p.cpuCores} cores · ${cpu} · ${gpuPart} · ${freeDiskGb} GB free on home · ${p.arch}`;
}
