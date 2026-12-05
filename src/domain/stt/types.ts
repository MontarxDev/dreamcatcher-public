export type SttEngineChoice = "auto" | "whisper" | "vosk";
export type SttDictationMode = "toggle" | "hold" | "autostop";
export type WhisperModelId = "tiny.en" | "base.en" | "small.en";

export type SttInputDevice = {
  id: string;
  name: string;
  isDefault: boolean;
};

export type CaptureSessionInfo = {
  sessionId: string;
  sampleRate: number;
  channels: number;
  format: string;
  sampleCount: number;
  durationMs: number;
  bytes: number;
};

export type CaptureResult =
  | { kind: "session"; session: CaptureSessionInfo }
  | { kind: "memory"; audio: Float32Array };

export type InsertAnchor =
  | { kind: "tiptap"; from: number; to: number }
  | { kind: "textarea"; start: number; end: number }
  | { kind: "chat"; start: number; end: number };

export type InsertTarget =
  | {
      kind: "textarea";
      getEl: () => HTMLTextAreaElement | null;
      setValue: (v: string) => void;
      getValue: () => string;
    }
  | { kind: "tiptap" }
  | {
      kind: "chat";
      setDraft: (v: string) => void;
      getDraft: () => string;
      send?: (text: string) => void | Promise<void>;
    };

export type TranscribeProgress = {
  completed: number;
  total: number;
  provisionalText: string;
};
