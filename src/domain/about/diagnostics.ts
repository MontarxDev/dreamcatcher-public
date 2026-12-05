import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/ai/proxyClient";
import { APP_VERSION } from "@/lib/appVersion";
import type { OllamaDetectResult } from "@/domain/ollama/types";

export type LocalAiDetection = "detected" | "not detected" | "unknown";

/** Three lines only: version, OS, and whether local AI is detected. */
export function diagnosticsText(input: {
  version: string;
  os: string;
  localAi: LocalAiDetection;
}): string {
  return `DreamCatcher ${input.version}\nOS: ${input.os}\nLocal AI: ${input.localAi}`;
}

export function browserOsLabel(userAgent: string): string {
  if (userAgent.includes("Linux")) return "Linux";
  if (userAgent.includes("Mac OS") || userAgent.includes("Macintosh")) return "macOS";
  if (userAgent.includes("Windows")) return "Windows";
  return "unknown";
}

export async function collectDiagnostics(): Promise<string> {
  let os = browserOsLabel(typeof navigator === "undefined" ? "" : navigator.userAgent);
  let localAi: LocalAiDetection = "unknown";
  if (isTauri()) {
    try {
      const label = await invoke<string>("host_label");
      if (typeof label === "string" && label.trim()) os = label.trim();
    } catch {
      // Keep the coarse browser label.
    }
    try {
      const detected = await invoke<OllamaDetectResult>("ollama_detect");
      localAi = detected.binaryPath || detected.httpUp ? "detected" : "not detected";
    } catch {
      localAi = "unknown";
    }
  }
  return diagnosticsText({ version: APP_VERSION, os, localAi });
}
