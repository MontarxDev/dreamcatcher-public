import { describe, expect, it } from "vitest";
import {
  canCancelInstallPhase,
  formatApproxBytes,
  OLLAMA_DOWNLOAD_URL,
  OLLAMA_LINUX_INSTALL_HINT,
} from "./installOllama";

describe("installOllama helpers", () => {
  it("formatApproxBytes for tarball scale", () => {
    expect(formatApproxBytes(1_600_000_000)).toMatch(/GB/);
    expect(formatApproxBytes(50_000_000)).toMatch(/MB/);
    expect(formatApproxBytes(0)).toBe("");
  });

  it("cancel only during download/preparing", () => {
    expect(canCancelInstallPhase("preparing")).toBe(true);
    expect(canCancelInstallPhase("downloading")).toBe(true);
    expect(canCancelInstallPhase("installing")).toBe(false);
    expect(canCancelInstallPhase("complete")).toBe(false);
  });

  it("manual curl path is secondary constant only (not primary API)", () => {
    expect(OLLAMA_LINUX_INSTALL_HINT).toContain("install.sh");
    expect(OLLAMA_DOWNLOAD_URL).toContain("ollama.com");
  });
});
