import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { create } from "zustand";
import {
  cleanupSession,
  startMicCapture,
  type CaptureHandle,
} from "@/domain/stt/capture";
import { collectBibleEntityNames } from "@/domain/bible/bibleEntityMentions";
import { cleanDictatedText } from "@/domain/stt/dictationClean";
import { undoDictationInsert } from "@/domain/stt/undoInsert";
import { buildRambleContext, postProcessDictation } from "@/domain/voiceAi/postDictation";
import { currentRamblePlan, makeRambleChat } from "@/domain/voiceAi/rambleChat";
import { useDictationReviewStore } from "@/stores/dictationReviewStore";
import { toast } from "@/stores/toastStore";
import { useProjectStore } from "@/stores/projectStore";
import {
  spliceTranscript,
  withDictationTrailingSpace,
} from "@/domain/stt/insertTranscript";
import { transcribeCaptureResult } from "@/domain/stt/sttClient";
import type { InsertAnchor, InsertTarget } from "@/domain/stt/types";
import {
  getActiveEditor,
  getEditorSelectionAnchor,
  insertAtEditorAnchor,
} from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useSettingsStore } from "@/stores/settingsStore";

export type SttStatus =
  | "idle"
  | "listening"
  | "paused"
  | "transcribing"
  | "error";

type SttState = {
  status: SttStatus;
  activeFieldId: string | null;
  partialText: string;
  level: number;
  elapsedMs: number;
  progressCompleted: number;
  progressTotal: number;
  /** Honest one-line status for the optional off-topic check, else null. */
  phaseNote: { label: string; detail: string } | null;
  anchor: InsertAnchor | null;
  error?: string;
  coachSeen: boolean;
  setCoachSeen: () => void;
  startForField: (fieldId: string, target: InsertTarget) => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  stop: () => Promise<void>;
  cancel: () => void;
};

let capture: CaptureHandle | null = null;
let activeTarget: InsertTarget | null = null;
let levelTimer: number | null = null;
let tickTimer: number | null = null;
let activeElapsedMs = 0;
let lastTickAt = 0;
let sessionIdToCleanup: string | null = null;
let abortCtrl: AbortController | null = null;
let limitUnlisten: UnlistenFn | null = null;

function clearTimers() {
  if (levelTimer) {
    window.clearInterval(levelTimer);
    levelTimer = null;
  }
  if (tickTimer) {
    window.clearInterval(tickTimer);
    tickTimer = null;
  }
}

function captureAnchor(target: InsertTarget): InsertAnchor | null {
  if (target.kind === "tiptap") {
    const sel = getEditorSelectionAnchor();
    if (!sel) return { kind: "tiptap", from: 1, to: 1 };
    return { kind: "tiptap", from: sel.from, to: sel.to };
  }
  if (target.kind === "textarea") {
    const el = target.getEl();
    const start = el?.selectionStart ?? target.getValue().length;
    const end = el?.selectionEnd ?? start;
    return { kind: "textarea", start, end };
  }
  const draft = target.getDraft();
  return { kind: "chat", start: draft.length, end: draft.length };
}

function resetSessionFields() {
  return {
    status: "idle" as const,
    activeFieldId: null,
    partialText: "",
    level: 0,
    elapsedMs: 0,
    progressCompleted: 0,
    progressTotal: 0,
    phaseNote: null,
    anchor: null,
  };
}

/**
 * Insert dictated text at the anchor captured when recording started.
 * Returns the exact text inserted (for Undo), or null when nothing was
 * inserted into a field (chat auto-send).
 */
async function insertDictation(
  target: InsertTarget | null,
  anchor: InsertAnchor | null,
  finalText: string,
  sendChat: boolean,
): Promise<string | null> {
  if (target?.kind === "tiptap") {
    const editor = getActiveEditor();
    const from = anchor?.kind === "tiptap" ? anchor.from : 1;
    const to = anchor?.kind === "tiptap" ? anchor.to : from;
    let nextChar: string | null = null;
    if (editor) {
      const size = editor.state.doc.content.size;
      const pos = Math.min(Math.max(to, 0), size);
      if (pos < size) {
        nextChar = editor.state.doc.textBetween(pos, Math.min(pos + 1, size), "");
      }
    }
    const insertText = withDictationTrailingSpace(finalText, nextChar);
    insertAtEditorAnchor(insertText, from, to);
    return insertText;
  }
  if (target?.kind === "textarea") {
    const current = target.getValue();
    const start = anchor?.kind === "textarea" ? anchor.start : current.length;
    const end = anchor?.kind === "textarea" ? anchor.end : start;
    const { next, caret } = spliceTranscript(current, finalText, start, end);
    target.setValue(next);
    queueMicrotask(() => {
      const node = target.getEl();
      if (node) {
        node.focus();
        node.setSelectionRange(caret, caret);
      }
    });
    return finalText;
  }
  if (target?.kind === "chat") {
    const current = target.getDraft();
    const start = anchor?.kind === "chat" ? anchor.start : current.length;
    const end = anchor?.kind === "chat" ? anchor.end : start;
    const { next } = spliceTranscript(current, finalText, start, end);
    if (sendChat && target.send) {
      await target.send(next);
      target.setDraft("");
      return null;
    }
    target.setDraft(next);
    return finalText;
  }
  return null;
}

export const useSttStore = create<SttState>((set, get) => ({
  status: "idle",
  activeFieldId: null,
  partialText: "",
  level: 0,
  elapsedMs: 0,
  progressCompleted: 0,
  progressTotal: 0,
  phaseNote: null,
  anchor: null,
  coachSeen: false,
  setCoachSeen: () => {
    set({ coachSeen: true });
    try {
      localStorage.setItem("dreamcatcher.stt.coachSeen", "1");
    } catch {
      /* ignore */
    }
  },
  startForField: async (fieldId, target) => {
    const cur = get();
    if (
      cur.status === "listening" ||
      cur.status === "paused" ||
      cur.status === "transcribing"
    ) {
      if (cur.activeFieldId === fieldId && cur.status !== "transcribing") {
        await get().stop();
        return;
      }
      if (cur.status === "transcribing") return;
      get().cancel();
    }
    const anchor = captureAnchor(target);
    set({
      status: "listening",
      activeFieldId: fieldId,
      error: undefined,
      partialText: "",
      level: 0,
      elapsedMs: 0,
      progressCompleted: 0,
      progressTotal: 0,
      anchor,
    });
    activeTarget = target;
    activeElapsedMs = 0;
    lastTickAt = Date.now();
    sessionIdToCleanup = null;
    try {
      const deviceId = useSettingsStore.getState().sttDeviceId || undefined;
      capture = await startMicCapture(deviceId);
      try {
        limitUnlisten = await listen("stt://limit", () => {
          void get().stop();
        });
      } catch {
        limitUnlisten = null;
      }
      clearTimers();
      let silentMs = 0;
      let heardSpeech = false;
      levelTimer = window.setInterval(() => {
        if (!capture) return;
        const st = get().status;
        if (st === "paused") {
          set({ level: 0 });
          return;
        }
        if (st !== "listening") return;
        const lvl = capture.getLevel();
        set({ level: lvl });
        const mode = useSettingsStore.getState().sttMode;
        if (mode !== "autostop") return;
        const threshold = 0.02;
        const stopAfter = useSettingsStore.getState().sttAutostopMs;
        if (lvl >= threshold) {
          heardSpeech = true;
          silentMs = 0;
        } else if (heardSpeech) {
          silentMs += 100;
          if (silentMs >= stopAfter) void get().stop();
        }
      }, 100);
      tickTimer = window.setInterval(() => {
        if (get().status !== "listening") return;
        const now = Date.now();
        activeElapsedMs += now - lastTickAt;
        lastTickAt = now;
        set({ elapsedMs: activeElapsedMs });
      }, 200);
    } catch (err) {
      capture = null;
      activeTarget = null;
      set({
        ...resetSessionFields(),
        status: "error",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },
  pause: async () => {
    if (!capture || get().status !== "listening") return;
    const now = Date.now();
    activeElapsedMs += now - lastTickAt;
    lastTickAt = now;
    await capture.pause();
    set({ status: "paused", level: 0, elapsedMs: activeElapsedMs });
  },
  resume: async () => {
    if (!capture || get().status !== "paused") return;
    await capture.resume();
    lastTickAt = Date.now();
    set({ status: "listening" });
  },
  cancel: () => {
    clearTimers();
    void limitUnlisten?.();
    limitUnlisten = null;
    abortCtrl?.abort();
    abortCtrl = null;
    capture?.cancel();
    capture = null;
    activeTarget = null;
    if (sessionIdToCleanup) {
      void cleanupSession(sessionIdToCleanup);
      sessionIdToCleanup = null;
    }
    activeElapsedMs = 0;
    set(resetSessionFields());
  },
  stop: async () => {
    if (!capture) {
      set(resetSessionFields());
      return;
    }
    const st = get().status;
    if (st !== "listening" && st !== "paused") return;

    clearTimers();
    void limitUnlisten?.();
    limitUnlisten = null;

    if (st === "listening") {
      const now = Date.now();
      activeElapsedMs += now - lastTickAt;
    }

    set({
      status: "transcribing",
      level: 0,
      elapsedMs: activeElapsedMs,
      progressCompleted: 0,
      progressTotal: 0,
      partialText: "",
    });

    const handle = capture;
    capture = null;
    const target = activeTarget;
    activeTarget = null;
    const anchor = get().anchor;
    const fieldId = get().activeFieldId;
    abortCtrl = new AbortController();
    const signal = abortCtrl.signal;

    try {
      const result = await handle.stop();
      if (result.kind === "session") {
        sessionIdToCleanup = result.session.sessionId;
      }
      const settings = useSettingsStore.getState();
      const { text } = await transcribeCaptureResult(result, {
        engine: settings.sttEngine,
        whisperModel: settings.sttWhisperModel,
        debugWav: settings.sttDebugWav,
        signal,
        onProgress: (p) => {
          set({
            progressCompleted: p.completed,
            progressTotal: p.total,
            partialText: p.provisionalText,
            activeFieldId: fieldId,
            status: "transcribing",
            anchor,
          });
        },
      });

      // Offline, deterministic cleanup (no AI / no network). "off" = verbatim.
      const finalText = cleanDictatedText(text, {
        level: settings.sttDisfluency,
        keepWords: settings.sttKeepWords,
        removeWords: settings.sttRemoveWords,
        names: collectBibleEntityNames(useBibleStore.getState().data),
      });

      const projectState = useProjectStore.getState();
      if (settings.sttRambleFilter) {
        const plan = currentRamblePlan();
        set({
          phaseNote: {
            label: "Checking for off-topic text…",
            detail: plan.leavesComputer
              ? "Transcript text is being sent to your cloud provider."
              : "Local model — text stays on this computer.",
          },
        });
      }
      const post = await postProcessDictation(finalText, {
        repeats: settings.sttRepeats,
        ramble: settings.sttRambleFilter,
        ctx: buildRambleContext(
          useBibleStore.getState().data,
          projectState.activeProject()?.name ?? "",
          projectState.activeDocumentId,
        ),
        chat: makeRambleChat(signal),
      });
      set({ phaseNote: null });
      if (post.rambleError) {
        toast(
          `Couldn't check for off-topic text (${post.rambleError}). Everything was inserted.`,
          "info",
        );
      }

      if (!post.text.trim() && !post.needsReview) {
        throw new Error(
          "Heard only filler sounds (um/uh) or silence. Nothing was inserted — try again, or switch Settings → Voice → Cleanup to Verbatim.",
        );
      }

      const commit = async (textToInsert: string, withUndo: boolean) => {
        const inserted = await insertDictation(
          target,
          anchor,
          textToInsert,
          settings.sttSendDictatedChat,
        );
        if (post.removedRepeats.length > 0 && inserted !== null) {
          const reviewed = !withUndo;
          useDictationReviewStore.getState().setNote({
            removed: post.removedRepeats,
            // After the off-topic review the inserted text is no longer the
            // whole transcript, so there is nothing to restore in place; the
            // removed repeats stay in Set aside.
            undo:
              reviewed || !target
                ? undefined
                : () => undoDictationInsert(target, inserted, finalText),
          });
        } else {
          useDictationReviewStore.getState().setNote(null);
        }
      };

      if (post.needsReview && post.rambleSegments) {
        useDictationReviewStore.getState().open({
          segments: post.rambleSegments,
          plan: currentRamblePlan(),
          fullText: post.fullText,
          removedRepeats: post.removedRepeats,
          recheck: post.recheck,
          commit: (t) => commit(t, false),
        });
      } else {
        await commit(post.text, true);
      }

      if (sessionIdToCleanup) {
        await cleanupSession(sessionIdToCleanup);
        sessionIdToCleanup = null;
      }

      abortCtrl = null;
      activeElapsedMs = 0;
      set(resetSessionFields());
    } catch (err) {
      abortCtrl = null;
      if (err instanceof DOMException && err.name === "AbortError") {
        if (sessionIdToCleanup) {
          void cleanupSession(sessionIdToCleanup);
          sessionIdToCleanup = null;
        }
        activeElapsedMs = 0;
        set(resetSessionFields());
        return;
      }
      // Keep session file on failure for recovery / debug
      set({
        status: "error",
        error: err instanceof Error ? err.message : String(err),
        activeFieldId: null,
        partialText: "",
        progressCompleted: 0,
        progressTotal: 0,
        phaseNote: null,
        anchor: null,
        level: 0,
      });
    }
  },
}));

try {
  if (localStorage.getItem("dreamcatcher.stt.coachSeen") === "1") {
    useSttStore.setState({ coachSeen: true });
  }
} catch {
  /* ignore */
}
