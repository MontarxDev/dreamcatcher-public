import type { WhisperModelInfo } from "@/domain/stt/whisperModelStore";

export const VOICE_PRIVACY_LINE =
  "Voice runs fully on this computer — no audio leaves it.";

export function formatBytes(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)} GB`;
  return `${Math.round(n / 1_000_000)} MB`;
}

export type ModelDescription = {
  ready: boolean;
  headline: string;
  detail: string;
};

/** Honest install text for a Whisper model row (null = status unavailable). */
export function describeWhisperModel(
  info: Pick<WhisperModelInfo, "present" | "path" | "approxBytes"> | null,
): ModelDescription {
  if (!info) {
    return {
      ready: false,
      headline: "Status unavailable",
      detail: "Model status is only available in the desktop app.",
    };
  }
  if (info.present) {
    return {
      ready: true,
      headline: "Installed — works offline",
      detail: `Stored at ${info.path}. Dictation needs no internet.`,
    };
  }
  return {
    ready: false,
    headline: "Not installed",
    detail:
      `Download once (${formatBytes(info.approxBytes)}, needs internet one time), then it works offline forever. ` +
      `No internet? Copy the model folder into ${info.path} on this computer.`,
  };
}
