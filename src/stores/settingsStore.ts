import { create } from "zustand";
import { normalizeDictionary, normalizeManuscriptLanguage } from "@/domain/editor/spellLanguage";
import { normalizeDisfluencyLevel } from "@/domain/stt/dictationClean";
import type { DisfluencyLevel } from "@/domain/stt/disfluency";
import { persist } from "zustand/middleware";
import { noteCloudProvider } from "@/stores/cloudKeyStatusStore";
import { setAiSettings } from "@/ai/router";
import { LMSTUDIO_DEFAULT_BASE_URL, type LocalEngine } from "@/ai/types";
import {
  DEFAULT_HYBRID_TOOL_SOURCE,
  type AiProviderId,
  type AiProviderMode,
  type HybridToolSource,
} from "@/ai/types";
import {
  cloudBaseUrlRejection,
  isAllowedCloudBaseUrl,
  isAllowedOllamaBaseUrl,
  isBlockedCloudHostname,
  isLoopbackHostname,
  sanitizeTrustedHosts,
  type DroppedTrustedHost,
} from "@/domain/security/urlAllowlist";
import type {
  SttDictationMode,
  SttEngineChoice,
  WhisperModelId,
} from "@/domain/stt/types";
import { normalizeStyleProfile, type StyleProfile } from "@/domain/style/profile";
import { applyThemeToDocument, type ThemeId } from "@/lib/themes";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";

export type SettingsTab =
  | "account"
  | "appearance"
  | "ai"
  | "voice"
  | "shortcuts"
  | "data"
  | "app"
  | "backups"
  | "about";

type SettingsState = {
  open: boolean;
  tab: SettingsTab;
  themeId: ThemeId;
  fontSize: number;
  /** Manuscript typeface: Source Sans 3 (default) or Literata, a bundled book serif. */
  editorFont: EditorFont;
  /** Quiet underline for repeated words/phrases (off by default). */
  repetitionCheck: boolean;
  setRepetitionCheck: (v: boolean) => void;
  /** Comma-separated words the writer wants flagged. */
  repetitionWatch: string;
  setRepetitionWatch: (v: string) => void;
  /** Typewriter scrolling: keep the line being written in the middle of the page. */
  typewriterMode: boolean;
  setTypewriterMode: (v: boolean) => void;
  lineSpacing: 1 | 1.5 | 2;
  showWordCount: boolean;
  /** Slow theme-colored backdrop on the project picker. Default off. */
  homeAmbient: boolean;
  /** Large-text mode for older eyes: ~120% UI text, thicker focus rings, no thin type. */
  largeText: boolean;
  setLargeText: (v: boolean) => void;
  /** Second canon check on the local Ollama model after each suggestion. Off by default. */
  localCanonCheck: boolean;
  setLocalCanonCheck: (v: boolean) => void;
  indentParagraphs: boolean;
  profileName: string;
  defaultTemperature: number;
  defaultMaxTokens: number;
  ollamaBaseUrl: string;
  ollamaModel: string;
  /** Which local app runs "Local" AI: Ollama (default) or LM Studio. */
  localEngine: LocalEngine;
  /** LM Studio's local server (OpenAI-compatible), loopback only. */
  lmstudioBaseUrl: string;
  lmstudioModel: string;
  setLocalEngine: (e: LocalEngine) => void;
  setLmstudioBaseUrl: (v: string) => void;
  setLmstudioModel: (v: string) => void;
  /** Writer-chosen models folders ("" = look in the usual places). */
  lmstudioModelsDir: string;
  ollamaModelsDir: string;
  setLmstudioModelsDir: (v: string) => void;
  setOllamaModelsDir: (v: string) => void;
  /**
   * DreamCatcher's own Ollama (installed from Settings): start it when the app
   * opens. It always stops when DreamCatcher closes. On by default.
   */
  localAiOnlyWhileOpen: boolean;
  setLocalAiOnlyWhileOpen: (v: boolean) => void;
  /** Private address of DreamCatcher's own Ollama while it runs (never persisted). */
  managedOllamaUrl: string | null;
  setManagedOllamaUrl: (v: string | null) => void;
  aiMode: AiProviderMode;
  /** See AiRuntimeSettings.allowCloudFallback (explicit opt-in only). */
  allowCloudFallback: boolean;
  setAllowCloudFallback: (v: boolean) => void;
  cloudProvider: AiProviderId;
  grokModel: string;
  grokImageModel: string;
  openaiModel: string;
  openaiImageModel: string;
  anthropicModel: string;
  geminiModel: string;
  customBaseUrl: string;
  /** Exact hostnames trusted for Custom provider (distinct from base URL). */
  customBaseUrlAllowlist: string[];
  /**
   * Entries the last save / load dropped from `customBaseUrlAllowlist`, with
   * reasons, so Settings can show an inline note. UI-only; never persisted.
   */
  customBaseUrlAllowlistDropped: DroppedTrustedHost[];
  /**
   * Last Custom Base URL that was refused or cleared, with the reason, so
   * Settings can say so instead of silently ignoring it. UI-only; never
   * persisted. `null` once a Base URL is accepted.
   */
  customBaseUrlRefused: { value: string; reason: string; cleared?: boolean } | null;
  customModel: string;
  hybridToolSource: Record<string, HybridToolSource>;
  sttEngine: SttEngineChoice;
  sttWhisperModel: WhisperModelId;
  sttDeviceId: string;
  sttMode: SttDictationMode;
  sttSendDictatedChat: boolean;
  /** Offline disfluency cleanup: off = verbatim, light = fillers+stutters, full = + false starts. */
  sttDisfluency: DisfluencyLevel;
  /** Comma/newline separated words dictation cleanup must never remove. */
  sttKeepWords: string;
  /** Extra words/phrases dictation cleanup always removes. */
  sttRemoveWords: string;
  /** Offline collapse of repeated sentences / loops (on = default, off = verbatim). */
  sttRepeats: "on" | "off";
  /** After-recording off-topic filter (needs an AI model; default OFF). */
  sttRambleFilter: boolean;
  sttDebugWav: boolean;
  sttAutostopMs: number;
  /** Analyze Story chunk size override (words); 0 = depth default */
  analyzeChunkWords: number;
  analyzeDefaultDepth: "quick" | "deep";
  /** First-run illustrated tutorial completed (persisted). */
  tutorialCompleted: boolean;
  /** First-run logo + dedication intro already played (shown once). */
  tutorialIntroSeen: boolean;
  markTutorialIntroSeen: () => void;
  /** Tutorial content version; bump to re-show after major tutorial changes. */
  tutorialVersion: number;
  /** Changelog version already dismissed. Empty until What's new is closed. */
  whatsNewSeenVersion: string;
  /** Weekly GitHub release check. Off until the user turns it on. */
  updateCheckWeekly: boolean;
  /** When the last update check finished. Does not by itself start a check. */
  updateCheckLastAt: number | null;
  completeTutorial: () => void;
  setWhatsNewSeenVersion: (version: string) => void;
  setUpdateCheckWeekly: (value: boolean) => void;
  setUpdateCheckLastAt: (value: number | null) => void;
  /** Quiet chapter-scoped Bible sync after idle editing (default on). */
  quietBibleUpdates: boolean;
  /** Model for quiet Bible sync: "auto" (cheap default), "same", or a model id. */
  bibleBackgroundModel: string;
  /** Background whole-project Bible sync: off / local names only / local + AI when unclear. */
  backgroundBibleScan: BackgroundBibleScanMode;
  /** First-time AI check of existing chapter parts. */
  backgroundBibleBackfill: BackgroundBibleBackfill;
  /** Background AI checks per project per local day (engine only). */
  backgroundBibleDailyCalls: number;
  /** Ollama pacing for background AI checks. */
  backgroundBibleOllamaPace: BackgroundBibleOllamaPace;
  /** Pause the AI tier at this many pending review items (project). */
  backgroundBibleQueuePause: number;
  /** Background auto-creates per project per day; more go to review. */
  backgroundBibleDailyAutoCreates: number;
  /** Minutes between automatic backups while the manuscript is changing. */
  backupIntervalMin: number;
  /** Newest snapshots kept for each project, on top of the daily set. */
  backupKeepRecent: number;
  /** One snapshot per calendar day, kept this many days. */
  backupKeepDailyDays: number;
  /** Optional extra folder (USB, synced directory). Empty means app data only. */
  backupExtraDir: string;
  /** Optional style profile copied into a project that does not have one yet. */
  styleProfileDefault: StyleProfile | null;
  /** BCP-47 language for live spell-check. English uses the bundled dictionary. */
  manuscriptLanguage: string;
  /** Words the writer added. Stored on this computer only. */
  customDictionary: string[];
  setManuscriptLanguage: (v: string) => void;
  addCustomDictionaryWord: (word: string) => void;
  setOpen: (open: boolean) => void;
  setTab: (tab: SettingsTab) => void;
  openTo: (tab?: SettingsTab) => void;
  setThemeId: (id: ThemeId) => void;
  setFontSize: (n: number) => void;
  setEditorFont: (f: EditorFont) => void;
  setLineSpacing: (n: 1 | 1.5 | 2) => void;
  setShowWordCount: (v: boolean) => void;
  setHomeAmbient: (v: boolean) => void;
  setIndentParagraphs: (v: boolean) => void;
  setProfileName: (v: string) => void;
  setDefaultTemperature: (n: number) => void;
  setDefaultMaxTokens: (n: number) => void;
  setOllamaBaseUrl: (v: string) => void;
  setOllamaModel: (v: string) => void;
  setAiMode: (m: AiProviderMode) => void;
  setCloudProvider: (p: AiProviderId) => void;
  setGrokModel: (v: string) => void;
  setGrokImageModel: (v: string) => void;
  setOpenaiModel: (v: string) => void;
  setOpenaiImageModel: (v: string) => void;
  setAnthropicModel: (v: string) => void;
  setGeminiModel: (v: string) => void;
  setCustomBaseUrl: (v: string) => void;
  setCustomBaseUrlAllowlist: (hosts: string[]) => void;
  setCustomModel: (v: string) => void;
  setHybridToolSource: (tool: string, source: HybridToolSource) => void;
  setSttEngine: (v: SttEngineChoice) => void;
  setSttWhisperModel: (v: WhisperModelId) => void;
  setSttDeviceId: (v: string) => void;
  setSttMode: (v: SttDictationMode) => void;
  setSttSendDictatedChat: (v: boolean) => void;
  setSttDisfluency: (v: DisfluencyLevel) => void;
  setSttKeepWords: (v: string) => void;
  setSttRemoveWords: (v: string) => void;
  setSttRepeats: (v: "on" | "off") => void;
  setSttRambleFilter: (v: boolean) => void;
  setSttDebugWav: (v: boolean) => void;
  setSttAutostopMs: (v: number) => void;
  setAnalyzeChunkWords: (v: number) => void;
  setAnalyzeDefaultDepth: (v: "quick" | "deep") => void;
  setQuietBibleUpdates: (v: boolean) => void;
  setBibleBackgroundModel: (v: string) => void;
  setBackgroundBibleScan: (v: BackgroundBibleScanMode) => void;
  setBackgroundBibleBackfill: (v: BackgroundBibleBackfill) => void;
  setBackgroundBibleDailyCalls: (v: number) => void;
  setBackgroundBibleOllamaPace: (v: BackgroundBibleOllamaPace) => void;
  setBackgroundBibleQueuePause: (v: number) => void;
  setBackgroundBibleDailyAutoCreates: (v: number) => void;
  setBackupIntervalMin: (n: number) => void;
  setBackupKeepRecent: (n: number) => void;
  setBackupKeepDailyDays: (n: number) => void;
  setBackupExtraDir: (v: string) => void;
  setStyleProfileDefault: (profile: StyleProfile | null) => void;
  applyAiRuntime: () => void;
  applyDocumentCss: () => void;
};

export type BackgroundBibleScanMode = "off" | "local" | "gated";
export type BackgroundBibleBackfill = "none" | "newNames" | "all";
export type BackgroundBibleOllamaPace = "same" | "slow" | "off";

/** User-approved defaults (proposal §10: Q1 c, Q2 b, Q3 b, Q4 b, Q7 b, Q8 b). */
export const BACKGROUND_BIBLE_DEFAULTS = {
  backgroundBibleScan: "gated" as BackgroundBibleScanMode,
  backgroundBibleBackfill: "newNames" as BackgroundBibleBackfill,
  backgroundBibleDailyCalls: 30,
  backgroundBibleOllamaPace: "slow" as BackgroundBibleOllamaPace,
  backgroundBibleQueuePause: 50,
  backgroundBibleDailyAutoCreates: 20,
};

const BG_SCAN_MODES: readonly BackgroundBibleScanMode[] = ["off", "local", "gated"];
const BG_BACKFILLS: readonly BackgroundBibleBackfill[] = ["none", "newNames", "all"];
const BG_OLLAMA_PACES: readonly BackgroundBibleOllamaPace[] = ["same", "slow", "off"];

const BG_LIMITS = {
  dailyCalls: [1, 500],
  queuePause: [10, 100],
  autoCreates: [0, 200],
} as const;

function clampInt(v: unknown, [min, max]: readonly [number, number], fallback: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.round(v)));
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

export type EditorFont = "sans" | "serif";
export const EDITOR_FONTS: readonly EditorFont[] = ["sans", "serif"];

/** Compact (1) still meets the 1.5 body floor; comfortable 1.75; loose 2. */
export function lineHeightForSpacing(n: number): string {
  if (n === 2) return "2";
  if (n === 1.5) return "1.75";
  return "1.5";
}

function syncDocumentCss(state: {
  largeText?: boolean;
  themeId: ThemeId;
  fontSize: number;
  editorFont: EditorFont;
  lineSpacing: number;
  indentParagraphs: boolean;
}) {
  applyThemeToDocument(state.themeId);
  document.documentElement.style.setProperty(
    "--dc-font-size",
    `${state.fontSize}rem`,
  );
  document.documentElement.dataset.editorFont =
    state.editorFont === "serif" ? "serif" : "sans";
  document.documentElement.style.setProperty(
    "--dc-line-height",
    lineHeightForSpacing(state.lineSpacing),
  );
  document.documentElement.classList.toggle(
    "dc-indent-paragraphs",
    state.indentParagraphs,
  );
  document.documentElement.classList.toggle("dc-large-text", state.largeText === true);
}

/** True when a Custom base URL points at a host shape SEC-001 always blocks. */
function hasBlockedCloudHost(raw: string): boolean {
  let host: string;
  try {
    host = new URL(raw.trim()).hostname;
  } catch {
    return false;
  }
  return !isLoopbackHostname(host) && isBlockedCloudHostname(host);
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      open: false,
      tab: "appearance",
      themeId: "blossom",
      fontSize: 1.05,
      editorFont: "sans",
      repetitionCheck: false,
      setRepetitionCheck: (v) => set({ repetitionCheck: v }),
      repetitionWatch: "",
      setRepetitionWatch: (v) => set({ repetitionWatch: v }),
      typewriterMode: false,
      setTypewriterMode: (v) => set({ typewriterMode: v }),
      lineSpacing: 1.5,
      showWordCount: true,
      homeAmbient: false,
      largeText: false,
      localCanonCheck: false,
      setLocalCanonCheck: (v) => set({ localCanonCheck: v === true }),
      setLargeText: (v) => {
        set({ largeText: v === true });
        get().applyDocumentCss();
      },
      indentParagraphs: false,
      profileName: "Local Writer",
      defaultTemperature: 0.7,
      defaultMaxTokens: 800,
      ollamaBaseUrl: "http://127.0.0.1:11434",
      ollamaModel: "llama3.1",
      localEngine: "ollama",
      lmstudioBaseUrl: LMSTUDIO_DEFAULT_BASE_URL,
      lmstudioModel: "",
      lmstudioModelsDir: "",
      ollamaModelsDir: "",
      setLmstudioModelsDir: (v) => set({ lmstudioModelsDir: v.trim().slice(0, 4096) }),
      setOllamaModelsDir: (v) => set({ ollamaModelsDir: v.trim().slice(0, 4096) }),
      localAiOnlyWhileOpen: true,
      setLocalAiOnlyWhileOpen: (v) => set({ localAiOnlyWhileOpen: v === true }),
      managedOllamaUrl: null,
      setManagedOllamaUrl: (v) => {
        const next = v && isAllowedOllamaBaseUrl(v) ? v : null;
        set({ managedOllamaUrl: next });
        get().applyAiRuntime();
      },
      setLocalEngine: (e) => {
        set({ localEngine: e === "lmstudio" ? "lmstudio" : "ollama" });
        get().applyAiRuntime();
      },
      setLmstudioBaseUrl: (v) => {
        const next = v.trim() || LMSTUDIO_DEFAULT_BASE_URL;
        if (!isAllowedOllamaBaseUrl(next)) return; // loopback only, same rule as Ollama
        set({ lmstudioBaseUrl: next });
        get().applyAiRuntime();
      },
      setLmstudioModel: (v) => {
        set({ lmstudioModel: v.trim() });
        get().applyAiRuntime();
      },
      aiMode: "local",
      allowCloudFallback: false,
      setAllowCloudFallback: (v) => {
        set({ allowCloudFallback: v });
        get().applyAiRuntime();
      },
      cloudProvider: "grok",
      grokModel: "grok-3-mini",
      grokImageModel: "grok-imagine-image-quality",
      openaiModel: "gpt-4o-mini",
      openaiImageModel: "dall-e-3",
      anthropicModel: "claude-haiku-4-5-20251001",
      geminiModel: "gemini-2.0-flash",
      customBaseUrl: "https://api.openai.com/v1",
      customBaseUrlAllowlist: [],
      customBaseUrlAllowlistDropped: [],
      customBaseUrlRefused: null,
      customModel: "gpt-4o-mini",
      hybridToolSource: { ...DEFAULT_HYBRID_TOOL_SOURCE },
      sttEngine: "auto",
      sttWhisperModel: "base.en",
      sttDeviceId: "",
      sttMode: "toggle",
      sttSendDictatedChat: false,
      sttDisfluency: "light",
      sttKeepWords: "",
      sttRemoveWords: "",
      sttRepeats: "on",
      sttRambleFilter: false,
      sttDebugWav: false,
      sttAutostopMs: 1200,
      analyzeChunkWords: 0,
      analyzeDefaultDepth: "quick",
      tutorialCompleted: false,
      tutorialIntroSeen: false,
      markTutorialIntroSeen: () => set({ tutorialIntroSeen: true }),
      tutorialVersion: 1,
      whatsNewSeenVersion: "",
      updateCheckWeekly: false,
      updateCheckLastAt: null,
      completeTutorial: () => set({ tutorialCompleted: true }),
      setWhatsNewSeenVersion: (version) => set({ whatsNewSeenVersion: version }),
      setUpdateCheckWeekly: (value) => set({ updateCheckWeekly: value }),
      setUpdateCheckLastAt: (value) => set({ updateCheckLastAt: value }),
      quietBibleUpdates: true,
      bibleBackgroundModel: "auto",
      ...BACKGROUND_BIBLE_DEFAULTS,
      backupIntervalMin: 10,
      backupKeepRecent: 20,
      backupKeepDailyDays: 14,
      backupExtraDir: "",
      styleProfileDefault: null,
      manuscriptLanguage: "en",
      customDictionary: [],
      setManuscriptLanguage: (v) => set({ manuscriptLanguage: normalizeManuscriptLanguage(v) }),
      addCustomDictionaryWord: (word) =>
        set((s) => ({
          customDictionary: normalizeDictionary([...s.customDictionary, word]),
        })),
      setOpen: (open) => {
        if (open) closePeerOverlays("settings");
        set({ open });
      },
      setTab: (tab) => set({ tab }),
      openTo: (tab) => {
        closePeerOverlays("settings");
        set({ open: true, tab: tab ?? get().tab });
      },
      setThemeId: (id) => {
        set({ themeId: id });
        get().applyDocumentCss();
      },
      setFontSize: (n) => {
        set({ fontSize: Math.min(1.6, Math.max(0.85, n)) });
        get().applyDocumentCss();
      },
      setEditorFont: (f) => {
        set({ editorFont: f === "serif" ? "serif" : "sans" });
        get().applyDocumentCss();
      },
      setLineSpacing: (n) => {
        set({ lineSpacing: n });
        get().applyDocumentCss();
      },
      setShowWordCount: (v) => set({ showWordCount: v }),
      setHomeAmbient: (v) => set({ homeAmbient: v }),
      setIndentParagraphs: (v) => {
        set({ indentParagraphs: v });
        get().applyDocumentCss();
      },
      setProfileName: (v) => set({ profileName: v }),
      setDefaultTemperature: (n) =>
        set({ defaultTemperature: Math.min(1.5, Math.max(0, n)) }),
      setDefaultMaxTokens: (n) =>
        set({ defaultMaxTokens: Math.min(4096, Math.max(64, n)) }),
      setOllamaBaseUrl: (v) => {
        const next = v.trim() || "http://127.0.0.1:11434";
        // Reject non-loopback URLs (SSRF / key-adjacent footgun).
        if (!isAllowedOllamaBaseUrl(next)) return;
        set({ ollamaBaseUrl: next });
        get().applyAiRuntime();
      },
      setOllamaModel: (v) => {
        set({ ollamaModel: v.trim() });
        get().applyAiRuntime();
      },
      setAiMode: (m) => {
        set({ aiMode: m });
        get().applyAiRuntime();
        noteCloudProvider(get().cloudProvider);
      },
      setCloudProvider: (p) => {
        set({ cloudProvider: p });
        get().applyAiRuntime();
        noteCloudProvider(p);
      },
      setGrokModel: (v) => {
        set({ grokModel: v.trim() || "grok-3-mini" });
        get().applyAiRuntime();
      },
      setGrokImageModel: (v) => {
        set({ grokImageModel: v.trim() || "grok-imagine-image-quality" });
        get().applyAiRuntime();
      },
      setOpenaiModel: (v) => {
        set({ openaiModel: v.trim() });
        get().applyAiRuntime();
      },
      setOpenaiImageModel: (v) => {
        set({ openaiImageModel: v.trim() || "dall-e-3" });
        get().applyAiRuntime();
      },
      setAnthropicModel: (v) => {
        set({ anthropicModel: v.trim() || "claude-haiku-4-5-20251001" });
        get().applyAiRuntime();
      },
      setGeminiModel: (v) => {
        set({ geminiModel: v.trim() || "gemini-2.0-flash" });
        get().applyAiRuntime();
      },
      setCustomBaseUrl: (v) => {
        const next = v.trim();
        // Empty clears; non-empty must pass SEC-001 allowlist (builtin / trusted / loopback).
        if (next) {
          const reason = cloudBaseUrlRejection(next, get().customBaseUrlAllowlist);
          if (reason) {
            set({ customBaseUrlRefused: { value: next, reason } });
            return;
          }
        }
        set({ customBaseUrl: next, customBaseUrlRefused: null });
        get().applyAiRuntime();
      },
      setCustomBaseUrlAllowlist: (hosts) => {
        // SEC-001: exact canonical hostnames only. IP literals, .local,
        // metadata, URLs/ports/wildcards and loopback (always allowed) are
        // dropped and reported so Settings can say why.
        const { hosts: cleaned, dropped } = sanitizeTrustedHosts(hosts);
        set({ customBaseUrlAllowlist: cleaned, customBaseUrlAllowlistDropped: dropped });
        // Re-validate base URL against the new list; clear if it no longer qualifies.
        const base = get().customBaseUrl.trim();
        if (base && !isAllowedCloudBaseUrl(base, cleaned)) {
          set({
            customBaseUrl: "",
            customBaseUrlRefused: {
              value: base,
              reason: cloudBaseUrlRejection(base, cleaned) ?? "no longer allowed",
              cleared: true,
            },
          });
        }
        get().applyAiRuntime();
      },
      setCustomModel: (v) => {
        set({ customModel: v.trim() });
        get().applyAiRuntime();
      },
      setHybridToolSource: (tool, source) => {
        set((s) => ({
          hybridToolSource: { ...s.hybridToolSource, [tool]: source },
        }));
        get().applyAiRuntime();
      },
      setSttEngine: (v) => set({ sttEngine: v }),
      setSttWhisperModel: (v) => set({ sttWhisperModel: v }),
      setSttDeviceId: (v) => set({ sttDeviceId: v }),
      setSttMode: (v) => set({ sttMode: v }),
      setSttSendDictatedChat: (v) => set({ sttSendDictatedChat: v }),
      setSttDisfluency: (v) => set({ sttDisfluency: normalizeDisfluencyLevel(v) }),
      setSttKeepWords: (v) => set({ sttKeepWords: v.slice(0, 2000) }),
      setSttRemoveWords: (v) => set({ sttRemoveWords: v.slice(0, 2000) }),
      setSttRepeats: (v) => set({ sttRepeats: v === "off" ? "off" : "on" }),
      setSttRambleFilter: (v) => set({ sttRambleFilter: v === true }),
      setSttDebugWav: (v) => set({ sttDebugWav: v }),
      setSttAutostopMs: (v) =>
        set({ sttAutostopMs: Math.min(5000, Math.max(400, v)) }),
      setAnalyzeChunkWords: (v) =>
        set({
          analyzeChunkWords: v <= 0 ? 0 : Math.min(4000, Math.max(200, Math.round(v))),
        }),
      setAnalyzeDefaultDepth: (v) => set({ analyzeDefaultDepth: v }),
      setQuietBibleUpdates: (v) => set({ quietBibleUpdates: v }),
      setBibleBackgroundModel: (v) => {
        set({ bibleBackgroundModel: v.trim() || "auto" });
        get().applyAiRuntime();
      },
      setBackgroundBibleScan: (v) =>
        set({ backgroundBibleScan: pick(v, BG_SCAN_MODES, "gated") }),
      setBackgroundBibleBackfill: (v) =>
        set({ backgroundBibleBackfill: pick(v, BG_BACKFILLS, "newNames") }),
      setBackgroundBibleDailyCalls: (v) =>
        set({ backgroundBibleDailyCalls: clampInt(v, BG_LIMITS.dailyCalls, 30) }),
      setBackgroundBibleOllamaPace: (v) =>
        set({ backgroundBibleOllamaPace: pick(v, BG_OLLAMA_PACES, "slow") }),
      setBackgroundBibleQueuePause: (v) =>
        set({ backgroundBibleQueuePause: clampInt(v, BG_LIMITS.queuePause, 50) }),
      setBackgroundBibleDailyAutoCreates: (v) =>
        set({ backgroundBibleDailyAutoCreates: clampInt(v, BG_LIMITS.autoCreates, 20) }),
      setBackupIntervalMin: (n) =>
        set({ backupIntervalMin: clampInt(n, [1, 24 * 60], 10) }),
      setBackupKeepRecent: (n) => set({ backupKeepRecent: clampInt(n, [1, 100], 20) }),
      setBackupKeepDailyDays: (n) =>
        set({ backupKeepDailyDays: clampInt(n, [0, 90], 14) }),
      setBackupExtraDir: (v) => set({ backupExtraDir: v.trim().slice(0, 4096) }),
      setStyleProfileDefault: (profile) =>
        set({ styleProfileDefault: profile ? normalizeStyleProfile(profile) : null }),
      applyAiRuntime: () => {
        const s = get();
        setAiSettings({
          mode: s.aiMode,
          ollamaBaseUrl: effectiveOllamaBaseUrl(s),
          ollamaModel: s.ollamaModel,
          localEngine: s.localEngine,
          lmstudioBaseUrl: s.lmstudioBaseUrl,
          lmstudioModel: s.lmstudioModel,
          cloudProvider: s.cloudProvider,
          hybridToolSource: {
            ...DEFAULT_HYBRID_TOOL_SOURCE,
            ...s.hybridToolSource,
          },
          grokModel: s.grokModel,
          grokImageModel: s.grokImageModel,
          openaiModel: s.openaiModel,
          openaiImageModel: s.openaiImageModel || "dall-e-3",
          anthropicModel: s.anthropicModel || "claude-haiku-4-5-20251001",
          geminiModel: s.geminiModel || "gemini-2.0-flash",
          customBaseUrl: s.customBaseUrl,
          customBaseUrlAllowlist: s.customBaseUrlAllowlist,
          customModel: s.customModel,
          bibleBackgroundModel: s.bibleBackgroundModel || "auto",
          allowCloudFallback: s.allowCloudFallback === true,
        });
      },
      applyDocumentCss: () => {
        const s = get();
        syncDocumentCss(s);
      },
    }),
    {
      name: "dreamcatcher.settings",
      partialize: (s) => ({
        themeId: s.themeId,
        fontSize: s.fontSize,
        editorFont: s.editorFont,
        typewriterMode: s.typewriterMode,
        repetitionCheck: s.repetitionCheck,
        repetitionWatch: s.repetitionWatch,
        lineSpacing: s.lineSpacing,
        showWordCount: s.showWordCount,
        homeAmbient: s.homeAmbient,
        largeText: s.largeText,
        localCanonCheck: s.localCanonCheck,
        indentParagraphs: s.indentParagraphs,
        profileName: s.profileName,
        defaultTemperature: s.defaultTemperature,
        defaultMaxTokens: s.defaultMaxTokens,
        ollamaBaseUrl: s.ollamaBaseUrl,
        ollamaModel: s.ollamaModel,
        localEngine: s.localEngine,
        lmstudioBaseUrl: s.lmstudioBaseUrl,
        lmstudioModel: s.lmstudioModel,
        lmstudioModelsDir: s.lmstudioModelsDir,
        ollamaModelsDir: s.ollamaModelsDir,
        localAiOnlyWhileOpen: s.localAiOnlyWhileOpen,
        // Never persist API keys — only provider prefs
        aiMode: s.aiMode,
        cloudProvider: s.cloudProvider,
        grokModel: s.grokModel,
        grokImageModel: s.grokImageModel,
        openaiModel: s.openaiModel,
        openaiImageModel: s.openaiImageModel,
        anthropicModel: s.anthropicModel,
        geminiModel: s.geminiModel,
        customBaseUrl: s.customBaseUrl,
        customBaseUrlAllowlist: s.customBaseUrlAllowlist,
        customModel: s.customModel,
        hybridToolSource: s.hybridToolSource,
        sttEngine: s.sttEngine,
        sttWhisperModel: s.sttWhisperModel,
        sttDeviceId: s.sttDeviceId,
        sttMode: s.sttMode,
        sttSendDictatedChat: s.sttSendDictatedChat,
        sttDisfluency: s.sttDisfluency,
        sttKeepWords: s.sttKeepWords,
        sttRemoveWords: s.sttRemoveWords,
        sttRepeats: s.sttRepeats,
        sttRambleFilter: s.sttRambleFilter,
        sttDebugWav: s.sttDebugWav,
        sttAutostopMs: s.sttAutostopMs,
        analyzeChunkWords: s.analyzeChunkWords,
        analyzeDefaultDepth: s.analyzeDefaultDepth,
        tutorialCompleted: s.tutorialCompleted,
        tutorialIntroSeen: s.tutorialIntroSeen,
        tutorialVersion: s.tutorialVersion,
        whatsNewSeenVersion: s.whatsNewSeenVersion,
        updateCheckWeekly: s.updateCheckWeekly,
        updateCheckLastAt: s.updateCheckLastAt,
        quietBibleUpdates: s.quietBibleUpdates,
        bibleBackgroundModel: s.bibleBackgroundModel,
        backgroundBibleScan: s.backgroundBibleScan,
        backgroundBibleBackfill: s.backgroundBibleBackfill,
        backgroundBibleDailyCalls: s.backgroundBibleDailyCalls,
        backgroundBibleOllamaPace: s.backgroundBibleOllamaPace,
        backgroundBibleQueuePause: s.backgroundBibleQueuePause,
        backgroundBibleDailyAutoCreates: s.backgroundBibleDailyAutoCreates,
        backupIntervalMin: s.backupIntervalMin,
        backupKeepRecent: s.backupKeepRecent,
        backupKeepDailyDays: s.backupKeepDailyDays,
        backupExtraDir: s.backupExtraDir,
        styleProfileDefault: s.styleProfileDefault,
        allowCloudFallback: s.allowCloudFallback,
        manuscriptLanguage: s.manuscriptLanguage,
        customDictionary: s.customDictionary,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SettingsState>;
        // SEC-001 migration: older builds stored IPs / .local verbatim.
        const allow = sanitizeTrustedHosts(
          Array.isArray(p.customBaseUrlAllowlist)
            ? p.customBaseUrlAllowlist
            : current.customBaseUrlAllowlist,
        );
        const persistedBase =
          typeof p.customBaseUrl === "string" ? p.customBaseUrl : current.customBaseUrl;
        return {
          ...current,
          ...p,
          editorFont: p.editorFont === "serif" ? "serif" : "sans",
          sttDisfluency: normalizeDisfluencyLevel(p.sttDisfluency),
          sttKeepWords: typeof p.sttKeepWords === "string" ? p.sttKeepWords : "",
          sttRemoveWords: typeof p.sttRemoveWords === "string" ? p.sttRemoveWords : "",
          sttRepeats: p.sttRepeats === "off" ? "off" : "on",
          sttRambleFilter: p.sttRambleFilter === true,
          quietBibleUpdates:
            typeof p.quietBibleUpdates === "boolean"
              ? p.quietBibleUpdates
              : current.quietBibleUpdates,
          bibleBackgroundModel:
            typeof p.bibleBackgroundModel === "string" && p.bibleBackgroundModel.trim()
              ? p.bibleBackgroundModel.trim()
              : "auto",
          backgroundBibleScan: pick(p.backgroundBibleScan, BG_SCAN_MODES, "gated"),
          backgroundBibleBackfill: pick(p.backgroundBibleBackfill, BG_BACKFILLS, "newNames"),
          backgroundBibleDailyCalls: clampInt(p.backgroundBibleDailyCalls, BG_LIMITS.dailyCalls, 30),
          backgroundBibleOllamaPace: pick(p.backgroundBibleOllamaPace, BG_OLLAMA_PACES, "slow"),
          backgroundBibleQueuePause: clampInt(p.backgroundBibleQueuePause, BG_LIMITS.queuePause, 50),
          backgroundBibleDailyAutoCreates: clampInt(
            p.backgroundBibleDailyAutoCreates,
            BG_LIMITS.autoCreates,
            20,
          ),
          backupIntervalMin: clampInt(p.backupIntervalMin, [1, 24 * 60], 10),
          backupKeepRecent: clampInt(p.backupKeepRecent, [1, 100], 20),
          backupKeepDailyDays: clampInt(p.backupKeepDailyDays, [0, 90], 14),
          backupExtraDir:
            typeof p.backupExtraDir === "string" ? p.backupExtraDir.trim().slice(0, 4096) : "",
          styleProfileDefault: normalizeStyleProfile(p.styleProfileDefault),
          manuscriptLanguage: normalizeManuscriptLanguage(p.manuscriptLanguage),
          customDictionary: normalizeDictionary(p.customDictionary),
          customBaseUrlAllowlist: allow.hosts,
          customBaseUrlAllowlistDropped: allow.dropped,
          // A base on an IP / .local / metadata host can never be allowed —
          // clear it. Other untrusted hosts are kept so the user can see them
          // and add the host to Trusted custom hosts.
          customBaseUrl: hasBlockedCloudHost(persistedBase) ? "" : persistedBase,
          customBaseUrlRefused: hasBlockedCloudHost(persistedBase)
            ? {
                value: persistedBase.trim(),
                reason: cloudBaseUrlRejection(persistedBase, allow.hosts) ?? "not allowed",
                cleared: true,
              }
            : null,
          hybridToolSource: {
            ...DEFAULT_HYBRID_TOOL_SOURCE,
            ...(p.hybridToolSource ?? {}),
          },
          tutorialCompleted: Boolean(
            (persisted as { tutorialCompleted?: unknown } | null)?.tutorialCompleted,
          ),
          tutorialVersion:
            typeof (persisted as { tutorialVersion?: unknown } | null)
              ?.tutorialVersion === "number"
              ? (persisted as { tutorialVersion: number }).tutorialVersion
              : 1,
          homeAmbient: p.homeAmbient === true,
          largeText: (p as { largeText?: unknown }).largeText === true,
          localCanonCheck: (p as { localCanonCheck?: unknown }).localCanonCheck === true,
          localEngine:
            (p as { localEngine?: unknown }).localEngine === "lmstudio" ? "lmstudio" : "ollama",
          lmstudioBaseUrl: (() => {
            const v = (p as { lmstudioBaseUrl?: unknown }).lmstudioBaseUrl;
            return typeof v === "string" && isAllowedOllamaBaseUrl(v) ? v : LMSTUDIO_DEFAULT_BASE_URL;
          })(),
          lmstudioModel: (() => {
            const v = (p as { lmstudioModel?: unknown }).lmstudioModel;
            return typeof v === "string" ? v.trim().slice(0, 300) : "";
          })(),
          lmstudioModelsDir: (() => {
            const v = (p as { lmstudioModelsDir?: unknown }).lmstudioModelsDir;
            return typeof v === "string" ? v.trim().slice(0, 4096) : "";
          })(),
          ollamaModelsDir: (() => {
            const v = (p as { ollamaModelsDir?: unknown }).ollamaModelsDir;
            return typeof v === "string" ? v.trim().slice(0, 4096) : "";
          })(),
          localAiOnlyWhileOpen:
            (p as { localAiOnlyWhileOpen?: unknown }).localAiOnlyWhileOpen !== false,
          whatsNewSeenVersion:
            typeof p.whatsNewSeenVersion === "string" ? p.whatsNewSeenVersion : "",
          updateCheckWeekly: p.updateCheckWeekly === true,
          updateCheckLastAt:
            typeof p.updateCheckLastAt === "number" && Number.isFinite(p.updateCheckLastAt)
              ? p.updateCheckLastAt
              : null,
        };
      },
      onRehydrateStorage: () => (state) => {
        state?.applyDocumentCss();
        state?.applyAiRuntime();
        // Persist rehydrate does not go through setAiMode, so cloud key
        // presence must be refreshed here — otherwise a Grok key in
        // secrets.json still looks "Ollama offline" / AI-disabled until the
        // user re-toggles mode or re-saves the key (even when aiMode is local).
        // Dynamic import avoids create()-time cycles between this store and
        // cloudKeyStatusStore (noteCloudProvider → refresh → getState).
        if (state) {
          const provider = state.cloudProvider;
          void import("@/stores/cloudKeyStatusStore").then((m) => {
            m.noteCloudProvider(provider);
          });
        }
      },
    },
  ),
);

/**
 * Ollama address the app should talk to: DreamCatcher's own private server
 * while it runs, otherwise the address in Settings.
 */
export function effectiveOllamaBaseUrl(
  s: Pick<SettingsState, "ollamaBaseUrl" | "managedOllamaUrl">,
): string {
  return s.managedOllamaUrl ?? s.ollamaBaseUrl;
}

registerOverlayCloser("settings", () =>
  useSettingsStore.getState().setOpen(false),
);
