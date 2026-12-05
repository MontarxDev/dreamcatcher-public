import { invoke } from "@tauri-apps/api/core";
import {
  cleanupSession,
  f32ToBase64,
  float32ToI16,
  i16ToBase64,
  saveSessionDebugWav,
} from "@/domain/stt/capture";
import {
  transcribeWhisper,
  transcribeWhisperSession,
} from "@/domain/stt/whisperClient";
import type {
  CaptureResult,
  SttEngineChoice,
  TranscribeProgress,
  WhisperModelId,
} from "@/domain/stt/types";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export type SttModelInfo = {
  id: string;
  label: string;
  engine: string;
  bytes: number;
  present: boolean;
  path: string;
};

export type SttModelStatus = {
  models: SttModelInfo[];
  voskLibPresent: boolean;
  voskReady: boolean;
};

export async function sttStatus(): Promise<{
  voskReady: boolean;
  models: SttModelStatus;
}> {
  if (!isTauri()) {
    return {
      voskReady: false,
      models: { models: [], voskLibPresent: false, voskReady: false },
    };
  }
  return invoke("stt_status");
}

export async function sttListModels(): Promise<SttModelStatus> {
  if (!isTauri()) {
    return { models: [], voskLibPresent: false, voskReady: false };
  }
  return invoke("stt_list_models");
}

export async function sttDownloadModel(modelId: string): Promise<SttModelInfo> {
  return invoke("stt_download_model", { modelId });
}

export async function sttResolveEngine(
  engine: SttEngineChoice,
): Promise<"whisper" | "vosk"> {
  if (!isTauri()) return "whisper";
  const res = await invoke<{ engine: string }>("stt_resolve_engine", {
    engine,
  });
  return res.engine === "vosk" ? "vosk" : "whisper";
}

export async function transcribePcm(
  audio16k: Float32Array,
  opts: {
    engine: SttEngineChoice;
    whisperModel: WhisperModelId;
    debugWav?: boolean;
  },
): Promise<{ text: string; engine: string }> {
  if (opts.debugWav && isTauri()) {
    try {
      await invoke("stt_save_debug_wav", {
        args: { f32Base64: f32ToBase64(audio16k) },
      });
    } catch {
      /* ignore debug failures */
    }
  }

  if (opts.engine === "vosk") {
    if (!isTauri()) {
      throw new Error("Vosk requires the desktop app.");
    }
    const pcm = float32ToI16(audio16k);
    const text = await invoke<string>("stt_transcribe_vosk", {
      args: { pcmBase64: i16ToBase64(pcm) },
    });
    return { text, engine: "vosk" };
  }

  const text = await transcribeWhisper(audio16k, opts.whisperModel);
  return { text, engine: "whisper" };
}

export async function transcribeCaptureResult(
  result: CaptureResult,
  opts: {
    engine: SttEngineChoice;
    whisperModel: WhisperModelId;
    debugWav?: boolean;
    onProgress?: (p: TranscribeProgress) => void;
    signal?: AbortSignal;
  },
): Promise<{ text: string; engine: string }> {
  if (result.kind === "memory") {
    return transcribePcm(result.audio, opts);
  }

  const { session } = result;
  try {
    if (opts.debugWav && isTauri()) {
      try {
        await saveSessionDebugWav(session.sessionId);
      } catch {
        /* ignore */
      }
    }

    if (opts.engine === "vosk") {
      if (!isTauri()) {
        throw new Error("Vosk requires the desktop app.");
      }
      const text = await invoke<string>("stt_session_transcribe_vosk", {
        sessionId: session.sessionId,
      });
      return { text, engine: "vosk" };
    }

    const text = await transcribeWhisperSession(
      session.sessionId,
      session.sampleCount,
      opts.whisperModel,
      { onProgress: opts.onProgress, signal: opts.signal },
    );
    return { text, engine: "whisper" };
  } finally {
    // Keep session on failure so the user can retry; store calls cleanup after success.
  }
}

export { cleanupSession };
