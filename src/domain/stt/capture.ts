import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  CaptureResult,
  CaptureSessionInfo,
  SttInputDevice,
} from "@/domain/stt/types";

const WEB_MAX_SAMPLES = 10 * 60 * 16000; // 10 minutes browser preview cap

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Decode Rust session chunk (base64 float32 LE) into a real Float32Array. */
export function base64ToFloat32(b64: string): Float32Array {
  if (!b64) return new Float32Array(0);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (bytes.byteLength % 4 !== 0) {
    throw new Error("Invalid float32 PCM payload from capture.");
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Float32Array(copy.buffer);
}

/**
 * List host input devices. Returns [] when the audio service works but no mic
 * is plugged in. Throws when enumeration itself fails (service missing).
 */
export async function listMicDevices(): Promise<SttInputDevice[]> {
  if (isTauri()) {
    return invoke<SttInputDevice[]>("stt_list_input_devices");
  }
  if (!navigator.mediaDevices?.enumerateDevices) {
    throw new Error("Microphone APIs unavailable in this environment.");
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Cannot access microphone: ${msg}. Check PipeWire/PulseAudio and permissions.`,
    );
  }
  const all = await navigator.mediaDevices.enumerateDevices();
  const inputs = all.filter((d) => d.kind === "audioinput");
  return inputs.map((d, i) => ({
    id: d.deviceId || `mic-${i}`,
    name: d.label || `Microphone ${i + 1}`,
    isDefault: i === 0,
  }));
}

export type CaptureHandle = {
  stop: () => Promise<CaptureResult>;
  cancel: () => void;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  getLevel: () => number;
  isPaused: () => boolean;
};

/** Record mono PCM at 16 kHz via host audio (Tauri) or WebView (browser). */
export async function startMicCapture(deviceId?: string): Promise<CaptureHandle> {
  if (isTauri()) {
    return startNativeCapture(deviceId);
  }
  return startWebCapture(deviceId);
}

async function startNativeCapture(deviceId?: string): Promise<CaptureHandle> {
  let level = 0;
  let paused = false;
  let unlistenLevel: UnlistenFn | null = null;

  try {
    unlistenLevel = await listen<{ level: number }>("stt://level", (ev) => {
      if (!paused) level = ev.payload?.level ?? 0;
    });
  } catch {
    /* level events optional */
  }

  await invoke("stt_capture_start", {
    args: { deviceId: deviceId || null },
  });

  const cleanupListen = () => {
    void unlistenLevel?.();
    unlistenLevel = null;
  };

  return {
    getLevel: () => level,
    isPaused: () => paused,
    pause: async () => {
      await invoke("stt_capture_pause");
      paused = true;
      level = 0;
    },
    resume: async () => {
      await invoke("stt_capture_resume");
      paused = false;
    },
    cancel: () => {
      void invoke("stt_capture_cancel");
      cleanupListen();
    },
    stop: async () => {
      try {
        const session = await invoke<CaptureSessionInfo>("stt_capture_stop");
        return { kind: "session", session };
      } finally {
        cleanupListen();
      }
    },
  };
}

async function startWebCapture(deviceId?: string): Promise<CaptureHandle> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone capture is not supported here.");
  }
  const constraints: MediaStreamConstraints = {
    audio: deviceId ? { deviceId: { exact: deviceId } } : true,
  };
  const stream = await navigator.mediaDevices.getUserMedia(constraints);
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);

  const bufferSize = 4096;
  const processor = ctx.createScriptProcessor(bufferSize, 1, 1);
  const chunks: Float32Array[] = [];
  let level = 0;
  let cancelled = false;
  let paused = false;
  let sampleCount = 0;
  let hitLimit = false;

  processor.onaudioprocess = (ev) => {
    if (cancelled || paused || hitLimit) return;
    const input = ev.inputBuffer.getChannelData(0);
    if (sampleCount + input.length > WEB_MAX_SAMPLES) {
      hitLimit = true;
      return;
    }
    chunks.push(new Float32Array(input));
    sampleCount += input.length;
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i]! * input[i]!;
    level = Math.sqrt(sum / input.length);
  };

  source.connect(processor);
  processor.connect(ctx.destination);

  const tearDown = async () => {
    cancelled = true;
    processor.disconnect();
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    const sampleRate = ctx.sampleRate;
    await ctx.close();
    return sampleRate;
  };

  return {
    getLevel: () => (paused ? 0 : level),
    isPaused: () => paused,
    pause: async () => {
      paused = true;
      level = 0;
    },
    resume: async () => {
      if (hitLimit) {
        throw new Error(
          "Browser preview recordings are limited to 10 minutes. Use the desktop app for longer dictation.",
        );
      }
      paused = false;
    },
    cancel: () => {
      cancelled = true;
      processor.disconnect();
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
    stop: async () => {
      const sampleRate = await tearDown();
      const merged = mergeFloat32(chunks);
      const audio = resampleTo16k(merged, sampleRate);
      if (audio.length < 1600) {
        throw new Error("Recording too short. Hold the mic a bit longer.");
      }
      return { kind: "memory", audio };
    },
  };
}

export async function readSessionChunk(
  sessionId: string,
  offsetSamples: number,
  lengthSamples: number,
): Promise<Float32Array> {
  const res = await invoke<{ f32Base64: string }>("stt_session_read_chunk", {
    args: {
      sessionId,
      offsetSamples,
      lengthSamples,
    },
  });
  return base64ToFloat32(res.f32Base64);
}

export async function cleanupSession(sessionId: string): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke("stt_session_cleanup", { sessionId });
  } catch {
    /* ignore */
  }
}

export async function saveSessionDebugWav(sessionId: string): Promise<string> {
  return invoke<string>("stt_session_save_debug_wav", { sessionId });
}

function mergeFloat32(chunks: Float32Array[]): Float32Array {
  const len = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Float32Array(len);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

export function resampleTo16k(input: Float32Array, sampleRate: number): Float32Array {
  if (sampleRate === 16000) return input;
  const outLen = Math.max(1, Math.floor((input.length * 16000) / sampleRate));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const src = (i * (input.length - 1)) / Math.max(1, outLen - 1);
    const i0 = Math.floor(src);
    const i1 = Math.min(input.length - 1, i0 + 1);
    const t = src - i0;
    out[i] = input[i0]! * (1 - t) + input[i1]! * t;
  }
  return out;
}

export function float32ToI16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]!));
    out[i] = (v * 32767) | 0;
  }
  return out;
}

export function i16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function f32ToBase64(samples: Float32Array): string {
  const bytes = new Uint8Array(
    samples.buffer,
    samples.byteOffset,
    samples.byteLength,
  );
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
