import { BackgroundBibleSyncSettings } from "@/components/settings/BackgroundBibleSyncSettings";
import { DbAtRestNote } from "@/components/settings/DbAtRestNote";
import { SecretsStorageNote } from "@/components/settings/SecretsStorageNote";
import { BibleBackgroundModelField } from "@/components/settings/BibleBackgroundModelField";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { MicDevicePicker } from "@/components/voice/MicDevicePicker";
import { startMicCapture } from "@/domain/stt/capture";
import { sttDownloadModel, sttListModels, type SttModelStatus } from "@/domain/stt/sttClient";
import type { DisfluencyLevel } from "@/domain/stt/disfluency";
import type {
  SttDictationMode,
  SttEngineChoice,
  WhisperModelId,
} from "@/domain/stt/types";
import { transcribeWhisper } from "@/domain/stt/whisperClient";
import {
  getAnthropicApiKey,
  listAnthropicModels,
  testAnthropicConnection,
} from "@/ai/anthropic";
import {
  DEFAULT_GEMINI_CHAT_MODELS,
  getGeminiApiKey,
  listGeminiModels,
  testGeminiConnection,
} from "@/ai/gemini";
import { cloudProviderLabel } from "@/ai/connectionStatus";
import { GROK_CHAT_BASE, testGrokConnection } from "@/ai/grok";
import { checkOllamaHealth } from "@/ai/ollama";
import { LocalAiHub } from "@/components/settings/LocalAiHub";
import { csvImportSummary, importBibleCsv } from "@/domain/import/importBibleCsv";
import { IMPORT_FILE_ACCEPT } from "@/domain/import/accept";
import {
  listOpenAiCompatModels,
  openaiCompatTestConnection,
  type OpenAiCompatProxyProvider,
} from "@/ai/openaiCompat";
import { partitionModels } from "@/ai/partitionModels";
import { isTauri } from "@/ai/proxyClient";
import { clearAllSecrets, getSecretKey, hasSecretKey, setSecretKey } from "@/ai/secrets";
import type { AiProviderId, HybridToolSource } from "@/ai/types";
import { HYBRID_ROUTABLE_TOOLS, hybridToolLabel } from "@/ai/types";
import { THEMES } from "@/lib/themes";
import { cn } from "@/lib/utils";
import {
  useCloudKeyStatusStore,
  useSelectedCloudKeyPresent,
} from "@/stores/cloudKeyStatusStore";
import { useDepsStore } from "@/stores/depsStore";
import { useFindReplaceStore } from "@/stores/findReplaceStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import {
  effectiveOllamaBaseUrl,
  useSettingsStore,
  type SettingsTab,
} from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";
import {
  VOICE_PRIVACY_LINE,
  describeWhisperModel,
  formatBytes,
} from "@/domain/stt/voiceOfflineStatus";
import {
  downloadWhisperModel,
  whisperStatus,
  type WhisperModelInfo,
} from "@/domain/stt/whisperModelStore";
import { planRambleProvider } from "@/domain/stt/rambleFilter";
import { useDictationSetAsideStore } from "@/stores/dictationSetAsideStore";
import { OverlayDialog, useOverlayPresence } from "@/components/ui/OverlayDialog";
import { SwapFade, useKeyedDirection } from "@/components/ui/SwapFade";
import { MeterBar } from "@/components/ui/MeterBar";
import { X } from "lucide-react";
import { TrustedHostsField } from "@/components/settings/TrustedHostsField";
import { BaseUrlField } from "@/components/settings/BaseUrlField";
import { AboutPanel } from "@/components/about/AboutPanel";
import { AppSettingsPanel } from "@/components/settings/AppSettingsPanel";
const BackupsTab = lazy(() =>
  import("@/components/settings/BackupsTab").then((m) => ({ default: m.BackupsTab })),
);

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: "appearance", label: "Appearance" },
  { id: "ai", label: "AI & Models" },
  { id: "voice", label: "Voice" },
  { id: "shortcuts", label: "Shortcuts" },
  { id: "data", label: "Data" },
  { id: "app", label: "App" },
  { id: "backups", label: "Backups" },
  { id: "about", label: "About" },
  { id: "account", label: "Account" },
];

const SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: "Ctrl/Cmd + K", action: "Command palette — search every action" },
  { keys: "Ctrl/Cmd + N", action: "New project" },
  { keys: "Ctrl/Cmd + Shift + N", action: "New chapter (in the open project)" },
  { keys: "Ctrl/Cmd + F", action: "Find in project — opens Find & Replace (uses a selected word)" },
  { keys: "Ctrl/Cmd + H", action: "Replace in project — focuses the Replace field" },
  { keys: "Ctrl/Cmd + Shift + H", action: "Back to Home" },
  { keys: "Ctrl/Cmd + B", action: "Bold in the manuscript" },
  { keys: "Ctrl/Cmd + Shift + B", action: "Open Story Bible (anywhere, including the draft)" },
  { keys: "Alt + B", action: "Story Bible card for the name at the cursor" },
  { keys: "Ctrl/Cmd + Z", action: "Undo" },
  { keys: "Ctrl/Cmd + Shift + Z", action: "Redo" },
  { keys: "F11", action: "Toggle focus mode" },
  { keys: "Ctrl/Cmd + Shift + T", action: "Toggle typewriter scrolling (keeps your line centred)" },
  { keys: "/beat then Enter", action: "Write one moment from a short beat note (the note is never exported)" },
  { keys: "Ctrl/Cmd + Shift + Space", action: "Toggle dictation (active field or editor)" },
  { keys: "Ctrl/Cmd + Enter", action: "Send a Chat message" },
  { keys: "Ctrl/Cmd + S", action: "Save now (autosave is on)" },
  { keys: "Ctrl/Cmd + Q", action: "Quit (saves first)" },
  { keys: "Esc", action: "Close menus and dialogs; clear a rewrite preview" },
  { keys: "Right-click text", action: "Selection tools: Rewrite, Expand, and more" },
  { keys: "Shift + F10", action: "Open the selection menu from the keyboard" },
];

export function SettingsModal() {
  const open = useSettingsStore((s) => s.open);
  const setOpen = useSettingsStore((s) => s.setOpen);
  const tab = useSettingsStore((s) => s.tab);
  const setTab = useSettingsStore((s) => s.setTab);
  const presence = useOverlayPresence(open);
  const tabDir = useKeyedDirection(
    tab,
    TABS.map((t) => t.id),
  );

  if (!presence.mounted) return null;

  return (
    <OverlayDialog
      open={open}
      onClose={() => setOpen(false)}
      onExited={presence.onExited}
      titleId="dc-settings-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex h-[min(92vh,44rem)] w-full max-w-3xl overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] shadow-2xl"
    >
        <nav className="w-44 shrink-0 border-r border-[var(--dc-border)] bg-[var(--dc-tool-bar)] p-3">
          <p className="mb-3 px-2 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
            Settings
          </p>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "mb-0.5 w-full rounded-lg px-2.5 py-2 text-left text-sm",
                tab === t.id
                  ? "bg-[var(--dc-panel-solid)] font-medium text-[var(--dc-ink)] shadow-sm ring-1 ring-[var(--dc-border)]"
                  : "text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]",
              )}
              aria-current={tab === t.id ? "page" : undefined}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          <div data-dialog-header="" className="flex items-center justify-between border-b border-[var(--dc-border)] px-5 py-3">
            <h2 id="dc-settings-title" className="dc-serif text-xl">
              {TABS.find((t) => t.id === tab)?.label}
            </h2>
            <button
              type="button"
              className="rounded-full p-2 hover:bg-[var(--dc-hover-fill)]"
              aria-label="Close settings"
              onClick={() => setOpen(false)}
            >
              <X className="size-5" />
            </button>
          </div>
          <div
            // Keyboard users must be able to scroll tabs with no focusable content (axe scrollable-region-focusable, QA r3).
            tabIndex={0}
            role="region"
            aria-label="Settings content"
            className="min-h-0 flex-1 overflow-auto px-5 py-4 pb-6 text-[var(--dc-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--dc-accent)]"
          >
            <SwapFade viewKey={tab} direction={tabDir}>
            {tab === "account" && <AccountTab />}
            {tab === "appearance" && <AppearanceTab />}
            {tab === "ai" && <AiTab />}
            {tab === "voice" && <VoiceTab />}
            {tab === "shortcuts" && <ShortcutsTab />}
            {tab === "data" && <DataTab />}
            {tab === "app" && <AppSettingsPanel />}
            {tab === "backups" && (
              <Suspense fallback={null}>
                <BackupsTab />
              </Suspense>
            )}
            {tab === "about" && <AboutTab />}
            </SwapFade>
          </div>
        </div>
    </OverlayDialog>
  );
}

function LocalCanonCheckSetting() {
  const on = useSettingsStore((s) => s.localCanonCheck);
  const setOn = useSettingsStore((s) => s.setLocalCanonCheck);
  return (
    <div className="space-y-1 rounded-lg border border-[var(--dc-border)] p-3" data-testid="local-canon-setting">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
        Second canon check with the local AI (free)
      </label>
      <p className="text-xs text-[var(--dc-ink-muted)]">
        After each suggestion, your local Ollama model compares it with the Story Bible facts it was given and flags
        subtler contradictions on the card. Uses only this computer, never the cloud. Slower; off by default.
      </p>
    </div>
  );
}

function LargeTextToggle() {
  const largeText = useSettingsStore((s) => s.largeText);
  const setLargeText = useSettingsStore((s) => s.setLargeText);
  return (
    <div data-tooltip="Makes every menu, button and panel about 20% bigger, with thicker focus outlines and no thin letters. Works with any theme.">
      <ToggleRow label="Large text (easier on the eyes)" checked={largeText} onChange={setLargeText} />
    </div>
  );
}

function HomeAmbientToggle() {
  const homeAmbient = useSettingsStore((s) => s.homeAmbient);
  const setHomeAmbient = useSettingsStore((s) => s.setHomeAmbient);
  return (
    <ToggleRow
      label="Animated home background"
      checked={homeAmbient}
      onChange={setHomeAmbient}
    />
  );
}

function AccountTab() {
  const profileName = useSettingsStore((s) => s.profileName);
  const setProfileName = useSettingsStore((s) => s.setProfileName);
  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--dc-ink-muted)]">
        Local profile only — no cloud account required.
      </p>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Display name</span>
        <input
          className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
          value={profileName}
          onChange={(e) => setProfileName(e.target.value)}
        />
      </label>
    </div>
  );
}

function AppearanceTab() {
  const themeId = useSettingsStore((s) => s.themeId);
  const setThemeId = useSettingsStore((s) => s.setThemeId);
  const fontSize = useSettingsStore((s) => s.fontSize);
  const setFontSize = useSettingsStore((s) => s.setFontSize);
  const editorFont = useSettingsStore((s) => s.editorFont);
  const setEditorFont = useSettingsStore((s) => s.setEditorFont);
  const lineSpacing = useSettingsStore((s) => s.lineSpacing);
  const setLineSpacing = useSettingsStore((s) => s.setLineSpacing);
  const showWordCount = useSettingsStore((s) => s.showWordCount);
  const setShowWordCount = useSettingsStore((s) => s.setShowWordCount);
  const indentParagraphs = useSettingsStore((s) => s.indentParagraphs);
  const setIndentParagraphs = useSettingsStore((s) => s.setIndentParagraphs);
  const focusMode = useShellStore((s) => s.focusMode);
  const setFocusMode = useShellStore((s) => s.setFocusMode);
  const manuscriptLanguage = useSettingsStore((s) => s.manuscriptLanguage);
  const setManuscriptLanguage = useSettingsStore((s) => s.setManuscriptLanguage);

  const pastel = THEMES.filter((t) => t.group === "pastel");
  const dark = THEMES.filter((t) => t.group === "dark");

  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 text-sm font-medium">Pastel themes</h3>
        <div className="grid grid-cols-4 gap-2">
          {pastel.map((t) => (
            <ThemeSwatch
              key={t.id}
              label={t.label}
              color={t.swatch}
              active={themeId === t.id}
              onClick={() => setThemeId(t.id)}
            />
          ))}
        </div>
      </section>
      <section>
        <h3 className="mb-2 text-sm font-medium">Dark themes</h3>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
          {dark.map((t) => (
            <ThemeSwatch
              key={t.id}
              label={t.label}
              color={t.swatch}
              active={themeId === t.id}
              onClick={() => setThemeId(t.id)}
            />
          ))}
        </div>
      </section>
      <label className="block text-sm">
        <span className="mb-1 flex justify-between font-medium">
          <span>Font size</span>
          <span className="text-[var(--dc-ink-muted)]">
            {fontSize.toFixed(2)}rem
          </span>
        </span>
        <input
          type="range"
          min={85}
          max={160}
          value={Math.round(fontSize * 100)}
          onChange={(e) => setFontSize(Number(e.target.value) / 100)}
          className="w-full"
        />
      </label>
      <div role="group" aria-labelledby="dc-editor-font-label">
        <span id="dc-editor-font-label" className="mb-1 block text-sm font-medium">
          Editor font
        </span>
        <div className="flex gap-2">
          {(
            [
              { id: "sans", label: "Sans", detail: "Source Sans 3", family: "var(--dc-sans)" },
              { id: "serif", label: "Serif", detail: "Literata", family: "var(--dc-serif)" },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={editorFont === option.id}
              onClick={() => setEditorFont(option.id)}
              style={{ fontFamily: option.family }}
              className={cn(
                "rounded-full px-3 py-1 text-sm",
                editorFont === option.id
                  ? "bg-[var(--dc-accent)] text-[var(--dc-on-accent)]"
                  : "bg-[var(--dc-tool-bar)] text-[var(--dc-ink)]",
              )}
            >
              {option.label}
              <span className="ml-1 font-normal">{option.detail}</span>
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
          Applies to your manuscript text. Both fonts are bundled, so they work offline.
        </p>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Manuscript language</span>
        <select
          aria-label="Manuscript language"
          className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
          value={manuscriptLanguage.startsWith("en") ? "en" : manuscriptLanguage}
          onChange={(e) => setManuscriptLanguage(e.target.value)}
        >
          <option value="en">English</option>
          <option value="fr">French</option>
          <option value="es">Spanish</option>
          <option value="de">German</option>
        </select>
        <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
          Live spell-check underlines English, French, Spanish, and German. The word list loads the first time you write in that language. Scanned PDFs use the same choice for Tesseract.
        </p>
      </label>
      <RepetitionSettings />
      <div>
        <span className="mb-1 block text-sm font-medium">Line spacing</span>
        <div className="flex gap-2">
          {(
            [
              { n: 1, label: "Compact", detail: "1.5" },
              { n: 1.5, label: "Book", detail: "1.75" },
              { n: 2, label: "Loose", detail: "2" },
            ] as const
          ).map((option) => (
            <button
              key={option.n}
              type="button"
              onClick={() => setLineSpacing(option.n)}
              className={cn(
                "rounded-full px-3 py-1 text-sm",
                lineSpacing === option.n
                  ? "bg-[var(--dc-accent)] text-[var(--dc-on-accent)]"
                  : "bg-[var(--dc-tool-bar)] text-[var(--dc-ink)]",
              )}
            >
              {option.label}
              <span className="ml-1 font-normal">{option.detail}</span>
            </button>
          ))}
        </div>
      </div>
      <ToggleRow
        label="Show word count"
        checked={showWordCount}
        onChange={setShowWordCount}
      />
      <ToggleRow
        label="Indent paragraphs"
        checked={indentParagraphs}
        onChange={setIndentParagraphs}
      />
      <ToggleRow
        label="Focus mode (hide sidebars)"
        checked={focusMode}
        onChange={setFocusMode}
      />
      <HomeAmbientToggle />
      <LargeTextToggle />
    </div>
  );
}

function AiTab() {
  const aiMode = useSettingsStore((s) => s.aiMode);
  const setAiMode = useSettingsStore((s) => s.setAiMode);
  const cloudProvider = useSettingsStore((s) => s.cloudProvider);
  const setCloudProvider = useSettingsStore((s) => s.setCloudProvider);
  const ollamaBaseUrl = useSettingsStore((s) => s.ollamaBaseUrl);
  const activeOllamaUrl = useSettingsStore(effectiveOllamaBaseUrl);
  const setOllamaBaseUrl = useSettingsStore((s) => s.setOllamaBaseUrl);
  const ollamaModel = useSettingsStore((s) => s.ollamaModel);
  const setOllamaModel = useSettingsStore((s) => s.setOllamaModel);
  const grokModel = useSettingsStore((s) => s.grokModel);
  const setGrokModel = useSettingsStore((s) => s.setGrokModel);
  const grokImageModel = useSettingsStore((s) => s.grokImageModel);
  const setGrokImageModel = useSettingsStore((s) => s.setGrokImageModel);
  const openaiModel = useSettingsStore((s) => s.openaiModel);
  const setOpenaiModel = useSettingsStore((s) => s.setOpenaiModel);
  const openaiImageModel = useSettingsStore((s) => s.openaiImageModel);
  const setOpenaiImageModel = useSettingsStore((s) => s.setOpenaiImageModel);
  const anthropicModel = useSettingsStore((s) => s.anthropicModel);
  const setAnthropicModel = useSettingsStore((s) => s.setAnthropicModel);
  const geminiModel = useSettingsStore((s) => s.geminiModel);
  const setGeminiModel = useSettingsStore((s) => s.setGeminiModel);
  const customBaseUrl = useSettingsStore((s) => s.customBaseUrl);
  const customBaseUrlAllowlist = useSettingsStore((s) => s.customBaseUrlAllowlist);
  const customModel = useSettingsStore((s) => s.customModel);
  const setCustomModel = useSettingsStore((s) => s.setCustomModel);
  const hybridToolSource = useSettingsStore((s) => s.hybridToolSource);
  const setHybridToolSource = useSettingsStore((s) => s.setHybridToolSource);
  const defaultTemperature = useSettingsStore((s) => s.defaultTemperature);
  const setDefaultTemperature = useSettingsStore((s) => s.setDefaultTemperature);
  const defaultMaxTokens = useSettingsStore((s) => s.defaultMaxTokens);
  const setDefaultMaxTokens = useSettingsStore((s) => s.setDefaultMaxTokens);
  const analyzeChunkWords = useSettingsStore((s) => s.analyzeChunkWords);
  const setAnalyzeChunkWords = useSettingsStore((s) => s.setAnalyzeChunkWords);
  const analyzeDefaultDepth = useSettingsStore((s) => s.analyzeDefaultDepth);
  const setAnalyzeDefaultDepth = useSettingsStore(
    (s) => s.setAnalyzeDefaultDepth,
  );
  const quietBibleUpdates = useSettingsStore((s) => s.quietBibleUpdates);
  const backgroundBibleScan = useSettingsStore((s) => s.backgroundBibleScan);
  const setQuietBibleUpdates = useSettingsStore((s) => s.setQuietBibleUpdates);
  const refresh = useOllamaStatusStore((s) => s.refresh);
  const models = useOllamaStatusStore((s) => s.models);
  const ollamaConnected = useOllamaStatusStore((s) => s.connected);
  const cloudKeyPresent = useSelectedCloudKeyPresent();

  const showLocal = aiMode === "local" || aiMode === "hybrid";
  const showCloud = aiMode === "cloud" || aiMode === "hybrid";
  const showHybridRouting = aiMode === "hybrid";
  const showLocalTuning = aiMode === "local" || aiMode === "hybrid";

  const [detectNote, setDetectNote] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [keyDraft, setKeyDraft] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [chatModels, setChatModels] = useState<string[]>([]);
  const [imageModels, setImageModels] = useState<string[]>([]);
  const [modelsNote, setModelsNote] = useState<string | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [testNote, setTestNote] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [keyNote, setKeyNote] = useState<string | null>(null);

  const providerKeyId =
    cloudProvider === "custom"
      ? "custom"
      : cloudProvider === "openai"
        ? "openai"
        : cloudProvider === "anthropic"
          ? "anthropic"
          : cloudProvider === "gemini"
            ? "gemini"
            : "grok";

  const loadCloudModels = async () => {
    setLoadingModels(true);
    setModelsNote(null);
    setChatModels([]);
    setImageModels([]);
    try {
      // Re-check presence directly (not the `hasKey` state, which may still
      // hold a stale value from before the caller's most recent setHasKey).
      const keyPresent = await hasSecretKey(providerKeyId);
      if (!keyPresent) {
        setModelsNote("Save an API key to load models.");
        return;
      }

      if (cloudProvider === "anthropic") {
        const key = isTauri() ? null : await getAnthropicApiKey();
        const ids = await listAnthropicModels(key);
        setChatModels(ids);
        setImageModels([]);
        if (ids.length && !ids.includes(anthropicModel)) {
          setAnthropicModel(ids[0]);
        }
        setModelsNote(`Loaded ${ids.length} chat model(s).`);
        return;
      }

      if (cloudProvider === "gemini") {
        const key = isTauri() ? null : await getGeminiApiKey();
        let ids: string[] = [];
        let usedDefaults = false;
        try {
          ids = await listGeminiModels(key);
        } catch {
          usedDefaults = true;
        }
        if (!ids.length) {
          ids = [...DEFAULT_GEMINI_CHAT_MODELS];
          usedDefaults = true;
        }
        setChatModels(ids);
        setImageModels([]);
        if (ids.length && !ids.includes(geminiModel)) {
          setGeminiModel(ids[0]);
        }
        setModelsNote(
          usedDefaults
            ? `Using default Gemini models (${ids.length}). Visualize stays Grok/OpenAI only.`
            : `Loaded ${ids.length} chat model(s). Visualize stays Grok/OpenAI only.`,
        );
        return;
      }

      const proxyProvider: OpenAiCompatProxyProvider =
        cloudProvider === "grok"
          ? "grok"
          : cloudProvider === "openai"
            ? "openai"
            : "custom";
      const baseUrl =
        cloudProvider === "grok"
          ? GROK_CHAT_BASE
          : cloudProvider === "openai"
            ? "https://api.openai.com/v1"
            : customBaseUrl;
      const apiKey = isTauri()
        ? ""
        : ((await getSecretKey(proxyProvider)) ?? "");
      if (!isTauri() && !apiKey) {
        setModelsNote("Save an API key to load models.");
        return;
      }
      const ids = await listOpenAiCompatModels({
        baseUrl,
        apiKey,
        provider: proxyProvider,
        allowedExtraHosts:
          cloudProvider === "custom" ? customBaseUrlAllowlist : undefined,
      });
      const { chat, image } = partitionModels(ids);
      setChatModels(chat);
      setImageModels(image);

      if (cloudProvider === "grok") {
        if (chat.length && !chat.includes(grokModel)) setGrokModel(chat[0]);
        if (image.length && !image.includes(grokImageModel)) {
          setGrokImageModel(image[0]);
        }
      } else if (cloudProvider === "openai") {
        if (chat.length && !chat.includes(openaiModel)) setOpenaiModel(chat[0]);
        if (image.length && !image.includes(openaiImageModel)) {
          setOpenaiImageModel(image[0]);
        }
      } else if (chat.length && !chat.includes(customModel)) {
        setCustomModel(chat[0]);
      }
      setModelsNote(
        image.length
          ? `Loaded ${chat.length} chat · ${image.length} image model(s).`
          : `Loaded ${chat.length} chat model(s).`,
      );
    } catch (err) {
      setModelsNote(err instanceof Error ? err.message : "Failed to load models");
    } finally {
      setLoadingModels(false);
    }
  };

  useEffect(() => {
    if (!showCloud) return;
    let cancelled = false;
    void (async () => {
      const present = await hasSecretKey(providerKeyId);
      if (cancelled) return;
      setHasKey(present);
      setKeyDraft("");
      setKeyNote(null);
      setTestNote(null);
      if (present) await loadCloudModels();
      else {
        setChatModels([]);
        setImageModels([]);
        setModelsNote("Save an API key to load models.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh when provider/mode/url change
  }, [showCloud, cloudProvider, customBaseUrl, providerKeyId]);

  const autoDetect = async () => {
    setDetecting(true);
    setDetectNote(null);
    try {
      const health = await checkOllamaHealth(activeOllamaUrl);
      await refresh();
      if (!health.ok) {
        setDetectNote(health.error ?? "Ollama not reachable");
        return;
      }
      if (health.models[0]) {
        setOllamaModel(health.models[0]);
        setDetectNote(
          `Found ${health.models.length} model(s). Using ${health.models[0]}.`,
        );
      } else {
        setDetectNote("Connected, but no models pulled yet.");
      }
    } catch (err) {
      setDetectNote(err instanceof Error ? err.message : "Detect failed");
    } finally {
      setDetecting(false);
    }
  };

  const saveProviderKey = async () => {
    setKeyNote(null);
    const draft = keyDraft;
    try {
      await setSecretKey(providerKeyId, draft);
      setKeyDraft("");
      const present = await hasSecretKey(providerKeyId);
      setHasKey(present);
      // Immediate present so canUseAi / StatusBadge never lag behind clear/save.
      useCloudKeyStatusStore.getState().setPresent(present);
      void useCloudKeyStatusStore.getState().refresh();
      setKeyNote(
        draft.trim()
          ? "Key saved to secure storage (not SQLite)."
          : "Key cleared.",
      );
      if (present) await loadCloudModels();
      else {
        setChatModels([]);
        setImageModels([]);
        setModelsNote("Save an API key to load models.");
      }
    } catch (err) {
      setKeyNote(err instanceof Error ? err.message : "Save failed");
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setTestNote(null);
    try {
      if (aiMode === "local") {
        const health = await checkOllamaHealth(activeOllamaUrl);
        setTestNote(
          health.ok
            ? `Ollama OK · ${health.models.length} model(s)`
            : (health.error ?? "Ollama unreachable"),
        );
        return;
      }
      if (cloudProvider === "grok") {
        const result = await testGrokConnection(grokModel);
        setTestNote(result.ok ? "Grok connection OK" : (result.error ?? "Failed"));
        if (result.ok) await loadCloudModels();
        return;
      }
      if (cloudProvider === "anthropic") {
        const result = await testAnthropicConnection();
        setTestNote(
          result.ok ? "Anthropic connection OK" : (result.error ?? "Failed"),
        );
        if (result.ok) await loadCloudModels();
        return;
      }
      if (cloudProvider === "gemini") {
        const result = await testGeminiConnection();
        setTestNote(
          result.ok ? "Gemini connection OK" : (result.error ?? "Failed"),
        );
        if (result.ok) await loadCloudModels();
        return;
      }
      const proxyProvider: OpenAiCompatProxyProvider =
        cloudProvider === "custom" ? "custom" : "openai";
      const keyPresent = await hasSecretKey(proxyProvider);
      if (!keyPresent) {
        setTestNote("No API key saved");
        return;
      }
      const apiKey = isTauri() ? "" : ((await getSecretKey(proxyProvider)) ?? "");
      const result = await openaiCompatTestConnection({
        baseUrl:
          cloudProvider === "custom"
            ? customBaseUrl
            : "https://api.openai.com/v1",
        apiKey,
        model: cloudProvider === "custom" ? customModel : openaiModel,
        provider: proxyProvider,
        allowedExtraHosts:
          cloudProvider === "custom" ? customBaseUrlAllowlist : undefined,
      });
      setTestNote(
        result.ok
          ? `${cloudProvider === "custom" ? "Custom" : "OpenAI"} connection OK`
          : (result.error ?? "Failed"),
      );
      if (result.ok) await loadCloudModels();
    } catch (err) {
      setTestNote(err instanceof Error ? err.message : "Test failed");
    } finally {
      setTesting(false);
    }
  };

  const clearKeys = async () => {
    await clearAllSecrets();
    setHasKey(false);
    // Immediate present=false so canUseAi / StatusBadge drop cloud readiness now (not stale).
    useCloudKeyStatusStore.getState().markAbsent();
    // Reconfirm from secure store (must stay false after clearAllSecrets).
    void useCloudKeyStatusStore.getState().refresh();
    setChatModels([]);
    setImageModels([]);
    setKeyNote("All API keys cleared from secure storage.");
    setModelsNote("Save an API key to load models.");
  };

  const providerLabel =
    cloudProvider === "grok"
      ? "Grok (xAI)"
      : cloudProvider === "openai"
        ? "OpenAI"
        : cloudProvider === "anthropic"
          ? "Anthropic"
          : cloudProvider === "gemini"
            ? "Gemini (Google)"
            : "Custom";

  const cloudShort =
    cloudProvider === "grok"
      ? "Grok"
      : cloudProvider === "openai"
        ? "OpenAI"
        : cloudProvider === "anthropic"
          ? "Anthropic"
          : cloudProvider === "gemini"
            ? "Gemini"
            : "Custom";

  const keyPlaceholder =
    cloudProvider === "grok"
      ? "xai-…"
      : cloudProvider === "openai"
        ? "sk-…"
        : cloudProvider === "anthropic"
          ? "sk-ant-…"
          : cloudProvider === "gemini"
            ? "AIza…"
            : "API key…";

  const selectCloudProvider = (value: string) => {
    setCloudProvider(value as AiProviderId);
  };

  return (
    <div className="space-y-4">
      <SecretsStorageNote />
      <LocalAiHub />
      <p className="text-sm text-[var(--dc-ink-muted)]">
        API keys are never stored in SQLite or backups.
      </p>

      <div>
        <span className="mb-1 block text-sm font-medium">Mode</span>
        <div className="inline-flex rounded-lg border border-[var(--dc-border)] p-0.5">
          {(["local", "cloud", "hybrid"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setAiMode(m)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs capitalize",
                aiMode === m
                  ? "bg-[var(--dc-accent)] text-[var(--dc-on-accent)]"
                  : "hover:bg-[var(--dc-hover-fill)]",
              )}
            >
              {m}
            </button>
          ))}
        </div>
        {aiMode === "hybrid" && (
          <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
            Hybrid uses local Ollama by default and falls back to your cloud
            provider for selected tools / failures.
          </p>
        )}
      </div>

      {showCloud && (
        <div className="space-y-3 rounded-lg border border-[var(--dc-border)] p-3">
          <p className="text-sm font-medium">Cloud</p>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Provider</span>
            <select
              className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
              value={cloudProvider === "ollama" ? "grok" : cloudProvider}
              onChange={(e) => selectCloudProvider(e.target.value)}
            >
              <option value="grok">Grok (xAI)</option>
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="gemini">Gemini (Google)</option>
              <option value="custom">Custom OpenAI-compatible</option>
            </select>
          </label>
          <p
            className="text-xs text-[var(--dc-ink-muted)]"
            data-testid="cloud-connection-status"
          >
            {cloudProviderLabel(cloudProvider === "ollama" ? "grok" : cloudProvider)}{" "}
            {cloudKeyPresent ? "key on file" : "no key"}
            {aiMode === "hybrid" && ollamaConnected
              ? " · writing stays on Ollama while it is up"
              : ""}
          </p>

          {cloudProvider === "custom" && (
            <>
              <BaseUrlField />
              <TrustedHostsField />
            </>
          )}

          <div className="space-y-2">
            <label htmlFor="dc-api-key" className="text-sm font-medium">
              {providerLabel} API key
            </label>
            <p className="text-xs text-[var(--dc-ink-muted)]">
              {hasKey ? "Key on file (masked)." : "No key saved yet."}
            </p>
            <input
              id="dc-api-key"
              type="password"
              autoComplete="off"
              aria-invalid={Boolean(keyNote && /fail|error/i.test(keyNote))}
              aria-describedby={
                keyNote || testNote ? "dc-api-key-status" : undefined
              }
              className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 font-mono text-xs"
              placeholder={hasKey ? "•••••••• (enter to replace)" : keyPlaceholder}
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => void saveProviderKey()}>
                Save key
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={testing}
                onClick={() => void testConnection()}
              >
                {testing ? "Testing…" : "Test Connection"}
              </Button>
              {hasKey && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={loadingModels}
                  onClick={() => void loadCloudModels()}
                >
                  {loadingModels ? "Loading…" : "Refresh models"}
                </Button>
              )}
            </div>
            {(keyNote || testNote) && (
              <p
                id="dc-api-key-status"
                role={
                  [keyNote, testNote].some((n) => n && /fail|error|unreachable/i.test(n))
                    ? "alert"
                    : "status"
                }
                className="text-xs text-[var(--dc-ink-muted)]"
              >
                {[keyNote, testNote].filter(Boolean).join(" · ")}
              </p>
            )}
            {modelsNote && (
              <p className="text-xs text-[var(--dc-ink-muted)]">{modelsNote}</p>
            )}
          </div>

          {hasKey && (
            <>
              {cloudProvider === "grok" && (
                <>
                  <ModelSelect
                    label="Chat model"
                    value={grokModel}
                    options={chatModels}
                    onChange={setGrokModel}
                  />
                  <ModelSelect
                    label="Image model (Visualize)"
                    value={grokImageModel}
                    options={imageModels}
                    onChange={setGrokImageModel}
                    emptyHint="No image models returned for this key."
                  />
                </>
              )}
              {cloudProvider === "openai" && (
                <>
                  <ModelSelect
                    label="Chat model"
                    value={openaiModel}
                    options={chatModels}
                    onChange={setOpenaiModel}
                  />
                  <ModelSelect
                    label="Image model (Visualize)"
                    value={openaiImageModel}
                    options={imageModels}
                    onChange={setOpenaiImageModel}
                    emptyHint="No image models returned for this key."
                  />
                </>
              )}
              {cloudProvider === "anthropic" && (
                <>
                  <ModelSelect
                    label="Chat model"
                    value={anthropicModel}
                    options={chatModels}
                    onChange={setAnthropicModel}
                  />
                  <p className="text-xs text-[var(--dc-ink-muted)]">
                    Visualize needs Grok or OpenAI. In Hybrid, set Visualize →
                    Cloud with one of those providers.
                  </p>
                </>
              )}
              {cloudProvider === "gemini" && (
                <>
                  <ModelSelect
                    label="Chat model"
                    value={geminiModel}
                    options={
                      chatModels.length
                        ? chatModels
                        : [...DEFAULT_GEMINI_CHAT_MODELS]
                    }
                    onChange={setGeminiModel}
                  />
                  <p className="text-xs text-[var(--dc-ink-muted)]">
                    Defaults: gemini-2.0-flash / 2.5-flash / 2.5-pro. Visualize
                    stays Grok or OpenAI only (Q9).
                  </p>
                </>
              )}
              {cloudProvider === "custom" && (
                <ModelSelect
                  label="Chat model"
                  value={customModel}
                  options={chatModels.length ? chatModels : []}
                  onChange={setCustomModel}
                  allowFreeText
                />
              )}
            </>
          )}
        </div>
      )}

      {showLocal && (
        <>
          <div className="space-y-3 border-t border-[var(--dc-border)] pt-4">
            <p className="text-sm font-medium">Local (Ollama) connection</p>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Ollama base URL</span>
              <input
                className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 font-mono text-xs"
                value={ollamaBaseUrl}
                onChange={(e) => setOllamaBaseUrl(e.target.value)}
                placeholder="http://127.0.0.1:11434"
              />
            </label>
            {activeOllamaUrl !== ollamaBaseUrl && (
              <p className="text-sm text-[var(--dc-ink)]" data-testid="managed-ollama-note">
                DreamCatcher&apos;s own local AI is running at{" "}
                <code className="font-mono text-xs">{activeOllamaUrl}</code> and is used
                instead while DreamCatcher is open.
              </p>
            )}
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Default Ollama model</span>
              <input
                className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                list="ollama-models"
              />
              <datalist id="ollama-models">
                {models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={detecting}
                onClick={() => void autoDetect()}
              >
                {detecting ? "Detecting…" : "Auto-detect local models"}
              </Button>
              {aiMode === "local" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={testing}
                  onClick={() => void testConnection()}
                >
                  {testing ? "Testing…" : "Test Connection"}
                </Button>
              )}
            </div>
            {detectNote && (
              <p className="text-xs text-[var(--dc-ink-muted)]">{detectNote}</p>
            )}
            {aiMode === "local" && testNote && (
              <p className="text-xs text-[var(--dc-ink-muted)]">{testNote}</p>
            )}
          </div>
        </>
      )}

      {showHybridRouting && (
        <div className="space-y-3 rounded-lg border border-[var(--dc-border)] p-3">
          <p className="text-sm font-medium">Tool routing</p>
          <p className="text-xs text-[var(--dc-ink-muted)]">
            Pick Local (Ollama) or Cloud ({cloudShort}) per tool.
          </p>
          <div className="space-y-2">
            {HYBRID_ROUTABLE_TOOLS.map((tool) => {
              const source: HybridToolSource =
                hybridToolSource[tool] ?? "local";
              return (
                <div
                  key={tool}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span className="capitalize">{hybridToolLabel(tool)}</span>
                  <div className="inline-flex rounded-lg border border-[var(--dc-border)] p-0.5">
                    {(["local", "cloud"] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setHybridToolSource(tool, opt)}
                        className={cn(
                          "rounded-md px-2.5 py-1 text-xs capitalize",
                          source === opt
                            ? "bg-[var(--dc-ink)] text-[var(--dc-panel-solid,#fff)]"
                            : "hover:bg-[var(--dc-hover-fill)]",
                        )}
                      >
                        {opt === "cloud" ? cloudShort : "Local"}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showLocalTuning && (
        <div className="space-y-3 rounded-lg border border-[var(--dc-border)] p-3">
          <p className="text-sm font-medium">Local model tuning</p>
          <p className="text-xs text-[var(--dc-ink-muted)]">
            Applies only to Ollama. Cloud calls use the provider’s defaults.
          </p>
          <label className="block text-sm">
            <span className="mb-1 flex justify-between font-medium">
              <span>Default temperature</span>
              <span>{defaultTemperature.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={150}
              value={Math.round(defaultTemperature * 100)}
              onChange={(e) =>
                setDefaultTemperature(Number(e.target.value) / 100)
              }
              className="w-full"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Default max tokens</span>
            <input
              type="number"
              className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
              value={defaultMaxTokens}
              onChange={(e) => setDefaultMaxTokens(Number(e.target.value))}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">
              Analyze Story default depth
            </span>
            <select
              className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
              value={analyzeDefaultDepth}
              onChange={(e) =>
                setAnalyzeDefaultDepth(e.target.value as "quick" | "deep")
              }
            >
              <option value="quick">Quick</option>
              <option value="deep">Deep</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">
              Analyze chunk size (words, 0 = depth default)
            </span>
            <input
              type="number"
              className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
              value={analyzeChunkWords}
              onChange={(e) => setAnalyzeChunkWords(Number(e.target.value))}
            />
          </label>
        </div>
      )}

      <div className="space-y-1 rounded-lg border border-[var(--dc-border)] p-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={quietBibleUpdates}
            onChange={(e) => setQuietBibleUpdates(e.target.checked)}
          />
          Quiet Bible updates while writing
        </label>
        <p className="text-xs text-[var(--dc-ink-muted)]">
          After you pause writing, quietly add new names from the current
          chapter to the Story Bible. Only runs when the chapter changed, at
          most once every 10 minutes per chapter. Skipped for a project whose
          Story Bible is switched off.
        </p>
        {showCloud && (quietBibleUpdates || backgroundBibleScan === "gated") && (
          <BibleBackgroundModelField />
        )}
      </div>

      <LocalCanonCheckSetting />

      <BackgroundBibleSyncSettings showOllama={aiMode !== "cloud"} />

      {showCloud && (
        <Button type="button" variant="outline" onClick={() => void clearKeys()}>
          Clear all keys
        </Button>
      )}
    </div>
  );
}

function ModelSelect({
  label,
  value,
  options,
  onChange,
  emptyHint,
  allowFreeText,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
  emptyHint?: string;
  allowFreeText?: boolean;
}) {
  if (allowFreeText && options.length === 0) {
    return (
      <label className="block text-sm">
        <span className="mb-1 block font-medium">{label}</span>
        <input
          className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    );
  }
  if (options.length === 0) {
    return (
      <p className="text-xs text-[var(--dc-ink-muted)]">
        {emptyHint ?? `No ${label.toLowerCase()} options yet.`}
      </p>
    );
  }
  const opts = options.includes(value) ? options : [value, ...options];
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <select
        className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {opts.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </label>
  );
}

function SetAsideList() {
  const items = useDictationSetAsideStore((s) => s.items);
  const remove = useDictationSetAsideStore((s) => s.remove);
  const clear = useDictationSetAsideStore((s) => s.clear);
  const REASON = {
    "off-topic": "Off-topic",
    unsure: "Unsure",
    repeat: "Repeat",
    cancelled: "Cancelled review",
    "insert-failed": "Couldn't insert",
  } as const;
  return (
    <div className="space-y-1" data-testid="stt-set-aside">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[var(--dc-ink-muted)]">
          Set aside ({items.length})
        </span>
        {items.length > 0 && (
          <Button type="button" variant="ghost" size="sm" onClick={clear}>
            Clear all
          </Button>
        )}
      </div>
      <p className="text-xs text-[var(--dc-ink-muted)]">
        Text the voice tools held back is kept here, on this computer only, so
        nothing you said is lost. Copy it back whenever you like.
      </p>
      {items.length > 0 && (
        <ul className="max-h-40 space-y-1.5 overflow-auto">
          {items.map((i) => (
            <li
              key={i.id}
              className="flex items-start gap-2 rounded-md bg-[var(--dc-well)] p-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <span className="font-medium">{REASON[i.reason]}: </span>
                <span className="break-words text-[var(--dc-ink-muted)]">{i.text}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(i.text)
                    .then(() => toast("Copied", "success"))
                    .catch(() => toast("Couldn't copy", "error"));
                }}
              >
                Copy
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => remove(i.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function VoiceTab() {
  const sttEngine = useSettingsStore((s) => s.sttEngine);
  const setSttEngine = useSettingsStore((s) => s.setSttEngine);
  const sttWhisperModel = useSettingsStore((s) => s.sttWhisperModel);
  const setSttWhisperModel = useSettingsStore((s) => s.setSttWhisperModel);
  const sttDeviceId = useSettingsStore((s) => s.sttDeviceId);
  const sttMode = useSettingsStore((s) => s.sttMode);
  const setSttMode = useSettingsStore((s) => s.setSttMode);
  const sttSendDictatedChat = useSettingsStore((s) => s.sttSendDictatedChat);
  const setSttSendDictatedChat = useSettingsStore((s) => s.setSttSendDictatedChat);
  const sttDisfluency = useSettingsStore((s) => s.sttDisfluency);
  const setSttDisfluency = useSettingsStore((s) => s.setSttDisfluency);
  const sttKeepWords = useSettingsStore((s) => s.sttKeepWords);
  const setSttKeepWords = useSettingsStore((s) => s.setSttKeepWords);
  const sttRemoveWords = useSettingsStore((s) => s.sttRemoveWords);
  const setSttRemoveWords = useSettingsStore((s) => s.setSttRemoveWords);
  const sttRepeats = useSettingsStore((s) => s.sttRepeats);
  const setSttRepeats = useSettingsStore((s) => s.setSttRepeats);
  const sttRambleFilter = useSettingsStore((s) => s.sttRambleFilter);
  const setSttRambleFilter = useSettingsStore((s) => s.setSttRambleFilter);
  const rambleMode = useSettingsStore((s) => s.aiMode);
  const rambleCloud = useSettingsStore((s) => s.cloudProvider);
  const rambleOllama = useSettingsStore((s) => s.ollamaModel);
  const sttDebugWav = useSettingsStore((s) => s.sttDebugWav);
  const setSttDebugWav = useSettingsStore((s) => s.setSttDebugWav);
  const [hasMic, setHasMic] = useState(false);
  const [models, setModels] = useState<SttModelStatus | null>(null);
  const [level, setLevel] = useState(0);
  const [testNote, setTestNote] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [whisperInfo, setWhisperInfo] = useState<WhisperModelInfo[]>([]);
  const [preloading, setPreloading] = useState(false);
  const selectedInfo = whisperInfo.find((m) => m.id === sttWhisperModel) ?? null;
  const whisperReady = Boolean(selectedInfo?.present);

  const refreshModels = async () => {
    try {
      setModels(await sttListModels());
    } catch {
      setModels(null);
    }
    try {
      setWhisperInfo(await whisperStatus());
    } catch {
      setWhisperInfo([]);
    }
  };

  useEffect(() => {
    void refreshModels();
  }, [sttWhisperModel]);

  const onDownload = async (id: string) => {
    setDownloading(id);
    try {
      await sttDownloadModel(id);
      await refreshModels();
      toast("Model downloaded", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Download failed", "error");
    } finally {
      setDownloading(null);
    }
  };

  const onDownloadWhisper = async (id: string) => {
    setPreloading(true);
    try {
      await downloadWhisperModel(id);
      toast("Speech model installed — dictation now works offline", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Download failed", "error");
    } finally {
      setPreloading(false);
      await refreshModels();
    }
  };

  const onTest = async () => {
    setTesting(true);
    setTestNote("Listening 3 seconds…");
    try {
      const handle = await startMicCapture(sttDeviceId || undefined);
      const timer = window.setInterval(() => setLevel(handle.getLevel()), 100);
      await new Promise((r) => setTimeout(r, 3000));
      window.clearInterval(timer);
      const result = await handle.stop();
      setTestNote(
        "Transcribing on this computer with Whisper…",
      );
      let text: string;
      if (result.kind === "memory") {
        text = await transcribeWhisper(result.audio, sttWhisperModel);
      } else {
        const { transcribeCaptureResult } = await import(
          "@/domain/stt/sttClient"
        );
        const out = await transcribeCaptureResult(result, {
          engine: "whisper",
          whisperModel: sttWhisperModel,
        });
        text = out.text;
        const { cleanupSession } = await import("@/domain/stt/capture");
        await cleanupSession(result.session.sessionId);
      }
      setTestNote(`Heard: “${text}”`);
      toast("Transcription OK", "success");
    } catch (err) {
      setTestNote(err instanceof Error ? err.message : String(err));
      toast("Transcription test failed", "error");
    } finally {
      setTesting(false);
      setLevel(0);
    }
  };

  const voskReady = Boolean(models?.voskReady);
  const usesWhisper =
    sttEngine === "auto" || sttEngine === "whisper" || sttEngine !== "vosk";
  const whisperDesc = describeWhisperModel(selectedInfo);
  const offlineStatus =
    sttEngine === "vosk"
      ? voskReady
        ? "Offline ready (Vosk)"
        : "Needs a one-time download for offline use (Vosk model/lib)"
      : whisperReady
        ? "Offline ready — speech model installed"
        : "Speech model not installed yet";

  return (
    <div className="space-y-5 text-sm">
      <p className="font-medium" data-testid="voice-privacy-line">
        {VOICE_PRIVACY_LINE}
      </p>
      <p className="text-[var(--dc-ink-muted)]">
        Dictation never sends audio or text anywhere and never downloads
        anything by itself. The speech model is a file on this computer: install
        it once (needs internet one time) or copy it in by hand, then it works
        offline forever. Vosk is an optional low-RAM native fallback.
      </p>

      <div
        className={`rounded-lg px-3 py-2 text-xs ${
          offlineStatus.startsWith("Offline ready")
            ? "bg-[var(--dc-success-bg)] text-[var(--dc-success-fg)]"
            : "dc-banner-warn"
        }`}
        role="status"
        data-testid="voice-status"
      >
        <span className="font-medium">Status: </span>
        {offlineStatus}
        {usesWhisper && !whisperReady && (
          <span className="mt-1 block text-xs opacity-90">
            {whisperDesc.detail}
          </span>
        )}
      </div>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-[var(--dc-ink-muted)]">
          Engine
        </span>
        <select
          className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
          value={sttEngine === "auto" ? "auto" : sttEngine}
          onChange={(e) => setSttEngine(e.target.value as SttEngineChoice)}
        >
          {/* "auto" historically always meant Whisper — label honestly (P2-16). */}
          <option value="auto">Whisper (default)</option>
          <option value="whisper">Whisper</option>
          <option value="vosk">Vosk (native fallback)</option>
        </select>
        <p className="text-xs text-[var(--dc-ink-muted)]">
          Default is Whisper. Choose Vosk explicitly when its assets are
          installed for a low-RAM offline path.
        </p>
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-[var(--dc-ink-muted)]">
          Whisper model
        </span>
        <select
          className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
          value={sttWhisperModel}
          onChange={(e) => setSttWhisperModel(e.target.value as WhisperModelId)}
        >
          <option value="tiny.en">tiny.en — fastest / low RAM</option>
          <option value="base.en">base.en — recommended</option>
          <option value="small.en">small.en — higher accuracy</option>
        </select>
      </label>

      <div className="space-y-2">
        <MicDevicePicker
          variant="full"
          onAvailabilityChange={setHasMic}
        />
        <div className="h-2 overflow-hidden rounded-full bg-[var(--dc-well)]">
          <MeterBar
            fraction={Math.min(1, level * 4)}
            className="bg-[var(--dc-accent)]"
            label="Microphone level"
          />
        </div>
      </div>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-[var(--dc-ink-muted)]">
          Dictation mode
        </span>
        <select
          className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
          value={sttMode}
          onChange={(e) => setSttMode(e.target.value as SttDictationMode)}
        >
          <option value="toggle">Toggle (click start / stop)</option>
          <option value="hold">Hold to talk</option>
          <option value="autostop">Auto-stop on silence</option>
        </select>
      </label>

      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={sttSendDictatedChat}
          onChange={(e) => setSttSendDictatedChat(e.target.checked)}
        />
        Send dictated Chat messages automatically
      </label>
      <div className="space-y-2 rounded-xl border border-[var(--dc-border)] p-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--dc-ink-muted)]">
            Cleanup of um / uh / stutters
          </span>
          <select
            className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
            value={sttDisfluency}
            onChange={(e) => setSttDisfluency(e.target.value as DisfluencyLevel)}
            data-testid="stt-disfluency"
          >
            <option value="light">
              Clean up fillers and stutters (recommended)
            </option>
            <option value="full">
              Also drop false starts and self-corrections
            </option>
            <option value="off">Verbatim — keep exactly what was heard</option>
          </select>
          <p className="text-xs text-[var(--dc-ink-muted)]">
            Runs on this computer with fixed rules — no AI and no network.
            Real repeats like “very very” or “had had” are kept. “Like” and
            “you know” are only removed when set off by commas.
          </p>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--dc-ink-muted)]">
            Always keep these words (comma separated)
          </span>
          <input
            className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
            value={sttKeepWords}
            onChange={(e) => setSttKeepWords(e.target.value)}
            placeholder="e.g. hmm, like"
            data-testid="stt-keep-words"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--dc-ink-muted)]">
            Always remove these words (comma separated)
          </span>
          <input
            className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
            value={sttRemoveWords}
            onChange={(e) => setSttRemoveWords(e.target.value)}
            placeholder="e.g. basically, you see"
            data-testid="stt-remove-words"
          />
        </label>
      </div>
      <div className="space-y-2 rounded-xl border border-[var(--dc-border)] p-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--dc-ink-muted)]">
            Repeated sentences and loops
          </span>
          <select
            className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
            value={sttRepeats}
            onChange={(e) => setSttRepeats(e.target.value as "on" | "off")}
            data-testid="stt-repeats"
          >
            <option value="on">Collapse repeats (recommended)</option>
            <option value="off">Verbatim — keep every repeat</option>
          </select>
          <p className="text-xs text-[var(--dc-ink-muted)]">
            When you say the same sentence twice, or the recognizer gets stuck
            in a loop (“and then and then and then…”), only the best version is
            inserted. Runs on this computer with fixed rules — no AI, no network.
            Quoted speech and short emphatic repeats are kept. A note after each
            dictation shows what was removed, with Undo.
          </p>
        </label>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={sttRambleFilter}
            onChange={(e) => setSttRambleFilter(e.target.checked)}
            data-testid="stt-ramble"
          />
          <span>
            Hold back off-topic rambling after I stop recording
            <span className="mt-1 block text-xs text-[var(--dc-ink-muted)]">
              Off by default. Needs an AI model: the transcript (never audio) is
              sent in small pieces with only your title, genre, character and
              place names and the chapter summary. Text clearly about your story
              is not sent at all. You review what was held back; nothing is
              deleted.
            </span>
            <span
              className={`mt-1 block rounded-md px-2 py-1 text-xs ${
                rambleMode === "cloud"
                  ? "dc-banner-warn"
                  : "bg-[var(--dc-well)] text-[var(--dc-ink-muted)]"
              }`}
              data-testid="stt-ramble-plan"
            >
              {planRambleProvider({ mode: rambleMode, cloudProvider: rambleCloud, ollamaModel: rambleOllama }).label}
            </span>
          </span>
        </label>
        <SetAsideList />
      </div>
      <p className="text-xs text-[var(--dc-ink-muted)]">
        Spaces before punctuation are cleaned automatically. Long recordings
        (up to 4 hours) are saved to disk and transcribed in chunks after you
        stop — pause/resume is available from the mic tray.
      </p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={sttDebugWav}
          onChange={(e) => setSttDebugWav(e.target.checked)}
        />
        Save last recording to cache (debug WAV)
      </label>

      <div className="space-y-2 rounded-xl border border-[var(--dc-border)] p-3">
        <p className="text-xs font-medium text-[var(--dc-ink-muted)]">
          Whisper speech models (stored on this computer)
        </p>
        {whisperInfo.length === 0 && (
          <p className="text-xs text-[var(--dc-ink-muted)]">
            Model status is only available in the desktop app.
          </p>
        )}
        {whisperInfo.map((m) => {
          const d = describeWhisperModel(m);
          return (
            <div key={m.id} className="space-y-1 text-xs" data-testid={`whisper-model-${m.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span>
                  {m.label} · <span className="font-medium">{d.headline}</span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={preloading || m.present}
                  onClick={() => void onDownloadWhisper(m.id)}
                >
                  {preloading ? "…" : m.present ? "Installed" : `Download once (${formatBytes(m.approxBytes)})`}
                </Button>
              </div>
              <p className="break-words text-[var(--dc-ink-muted)]">{d.detail}</p>
            </div>
          );
        })}
      </div>

      <div className="space-y-2 rounded-xl border border-[var(--dc-border)] p-3">
        <p className="text-xs font-medium text-[var(--dc-ink-muted)]">
          Vosk assets (optional)
        </p>
        {models?.models.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
            <span>
              {m.label}{" "}
              {m.present ? "· ready offline" : "· needs download for offline"}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!!downloading || m.present}
              onClick={() => void onDownload(m.id)}
            >
              {downloading === m.id
                ? "…"
                : m.present
                  ? "Ready"
                  : "Download"}
            </Button>
          </div>
        ))}
        <p className="text-xs text-[var(--dc-ink-muted)]">
          Troubleshooting: ensure PipeWire/PulseAudio is running. Prefer a headset
          mic in noisy rooms. AppImage uses the system audio stack.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={testing || !hasMic}
          onClick={() => void onTest()}
        >
          {testing ? "Testing…" : "Test transcription"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            useSettingsStore.getState().setOpen(false);
            void useDepsStore.getState().openAndRefresh();
          }}
        >
          Check dependencies
        </Button>
      </div>
      {testNote && <p className="text-xs text-[var(--dc-ink-muted)]">{testNote}</p>}
    </div>
  );
}

function ShortcutsTab() {
  return (
    <div className="space-y-2">
      <p className="mb-3 text-sm text-[var(--dc-ink-muted)]">
        Keyboard shortcuts. The keyboard icon in the header opens this list.
      </p>
      <table className="w-full text-sm">
        <tbody>
          {SHORTCUTS.map((row) => (
            <tr key={row.keys} className="border-b border-[var(--dc-border)]">
              <th scope="row" className="w-[15rem] py-2 pr-3 text-left align-top font-normal">
                <kbd className="rounded-md border border-[var(--dc-border)] bg-[var(--dc-surface)] px-1.5 py-0.5 font-sans text-xs font-semibold">
                  {row.keys}
                </kbd>
              </th>
              <td className="py-2">{row.action}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DataTab() {
  const clearHistory = useHistoryStore((s) => s.clearHistory);
  // Select stable store slices — never call listSeries() inside a Zustand
  // selector (it allocates a new array every snapshot → React #185 /
  // "Maximum update depth exceeded" via useSyncExternalStore).
  const seriesById = useSeriesStore((s) => s.seriesById);
  const projectToSeriesId = useSeriesStore((s) => s.projectToSeriesId);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const seriesList = useMemo(
    () =>
      Object.values(seriesById).sort((a, b) => a.name.localeCompare(b.name)),
    [seriesById],
  );
  const seriesForActive = useMemo(() => {
    if (!activeProjectId) return null;
    const sid = projectToSeriesId[activeProjectId];
    return sid ? (seriesById[sid] ?? null) : null;
  }, [activeProjectId, projectToSeriesId, seriesById]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportSeriesId, setExportSeriesId] = useState<string>("");
  const fileRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);
  const seriesFileRef = useRef<HTMLInputElement>(null);

  // Prefer active project's series when the selection is empty/stale.
  useEffect(() => {
    if (
      exportSeriesId &&
      seriesList.some((s) => s.id === exportSeriesId)
    ) {
      return;
    }
    const next = seriesForActive?.id ?? seriesList[0]?.id ?? "";
    setExportSeriesId((prev) => (prev === next ? prev : next));
  }, [exportSeriesId, seriesForActive, seriesList]);

  const onBackupNow = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { takeBackup } = await import("@/domain/backup/client");
      const summary = await takeBackup({ force: true, reason: "manual" });
      if (!summary) {
        const msg = "Backups run in the desktop app.";
        setNote(msg);
        toast(msg, "info");
        return;
      }
      if (summary.warnings.length > 0) {
        toast(summary.warnings[0] ?? "Backup warning", "error");
      }
      if (summary.written > 0) {
        const msg =
          summary.written === 1
            ? "Backed up 1 project"
            : `Backed up ${summary.written} projects`;
        setNote(msg);
        toast(msg, "success");
      } else {
        const msg = "No new backup — nothing has changed since the last one.";
        setNote(msg);
        toast(msg, "info");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Backup failed";
      setNote(msg);
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const onImportFile = async (file: File) => {
    setBusy(true);
    setNote(null);
    try {
      const { importAnyFile, importSuccessMessage } = await import(
        "@/domain/import/importAnyFile"
      );
      const result = await importAnyFile(file);
      setNote(`${importSuccessMessage(result)} as a new project.`);
      toast(importSuccessMessage(result), "success", {
        ttlMs: 9000,
        action: {
          label: "Analyze Story",
          onClick: () => {
            void import("@/stores/analyzeStore").then(({ useAnalyzeStore }) => {
              useAnalyzeStore.getState().openPanel({ scope: "project" });
            });
          },
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Import failed";
      setNote(msg);
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const onExportSeries = async () => {
    if (!exportSeriesId) {
      toast("Create or select a series first", "error");
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const { exportSeriesToFile } = await import("@/domain/series/seriesIo");
      const filename = exportSeriesToFile(exportSeriesId);
      setNote(`Exported series (API keys excluded): ${filename}`);
      toast("Exported series JSON", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Series export failed";
      setNote(msg);
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const onImportSeriesFile = async (file: File) => {
    setBusy(true);
    setNote(null);
    try {
      const { importSeriesFromFile, seriesImportSuccessMessage } = await import(
        "@/domain/series/seriesIo"
      );
      const result = await importSeriesFromFile(file);
      const msg = seriesImportSuccessMessage(result);
      setNote(msg);
      if (result.status === "cancelled") {
        toast(msg, "info");
      } else {
        toast(msg, "success");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Series import failed";
      setNote(msg);
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--dc-ink-muted)]">
        Export the open project's chapters as <code className="text-xs">.docx</code>,{" "}
        <code className="text-xs">.pdf</code>, <code className="text-xs">.md</code>,{" "}
        <code className="text-xs">.txt</code>, or <code className="text-xs">.epub</code> with
        chapter headings. PDF uses a basic font, so unusual characters are simplified there.
        Backup now writes the same copy as Settings → Backups.
        Import a project archive (
        <code className="text-xs">.zip</code>) or a manuscript (
        <code className="text-xs">.txt</code>, <code className="text-xs">.md</code>,{" "}
        <code className="text-xs">.docx</code>, <code className="text-xs">.pdf</code>,{" "}
        <code className="text-xs">.rtf</code>, <code className="text-xs">.odt</code>) as a new project. API keys stored in secure
        OS storage (the system keyring) are never included in exports.
      </p>
      <section aria-labelledby="dc-data-find" className="space-y-1 border-t border-[var(--dc-border)] pt-4">
        <h3 id="dc-data-find" className="text-sm font-semibold text-[var(--dc-ink)]">
          Find &amp; Replace
        </h3>
        <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
          Search all project documents and optional Story Bible fields. Preview
          matches and choose which to apply — never silent mass replace. Soft-deleted
          items are skipped.
        </p>
        <Button
          type="button"
          variant="outline"
          className="mt-2"
          disabled={busy}
          onClick={() => {
            if (!useProjectStore.getState().activeProjectId) {
              toast("Open a project first", "error");
              return;
            }
            useSettingsStore.getState().setOpen(false);
            useFindReplaceStore.getState().openModal();
          }}
        >
          Find &amp; Replace in project
        </Button>
      </section>
      <section aria-labelledby="dc-data-series" className="space-y-1 border-t border-[var(--dc-border)] pt-4">
        <h3 id="dc-data-series" className="text-sm font-semibold text-[var(--dc-ink)]">Series</h3>
        <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
          Export shared Codex, timeline, book synopses, and membership as JSON.
          Import is non-destructive: creates a new series, or asks before
          replacing when id/name collides. Does not overwrite manuscripts or
          Story Bibles. API keys are never included.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="dc-series-export-select">
            Series to export
          </label>
          <select
            id="dc-series-export-select"
            className="h-9 min-w-[12rem] rounded-md border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] px-2 text-sm text-[var(--dc-ink)]"
            value={exportSeriesId}
            disabled={busy || seriesList.length === 0}
            onChange={(e) => setExportSeriesId(e.target.value)}
          >
            {seriesList.length === 0 ? (
              <option value="">No series yet</option>
            ) : (
              seriesList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.memberProjectIds.length
                    ? ` (${s.memberProjectIds.length} books)`
                    : ""}
                </option>
              ))
            )}
          </select>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !exportSeriesId}
            onClick={() => void onExportSeries()}
          >
            Export series JSON
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => seriesFileRef.current?.click()}
          >
            Import series JSON
          </Button>
          <input
            ref={seriesFileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void onImportSeriesFile(file);
            }}
          />
        </div>
      </section>
      <section aria-labelledby="dc-data-project" className="space-y-1 border-t border-[var(--dc-border)] pt-4">
      <h3 id="dc-data-project" className="text-sm font-semibold text-[var(--dc-ink)]">Project files</h3>
      <DbAtRestNote />
      <div className="flex flex-wrap gap-2 pt-1">
        {(
          [
            ["docx", "Export .docx"],
            ["pdf", "Export .pdf"],
            ["md", "Export .md"],
            ["txt", "Export .txt"],
            ["epub", "Export .epub"],
          ] as const
        ).map(([format, label]) => (
          <Button
            key={format}
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setNote(null);
              void import("@/domain/export/exportManuscript")
                .then(({ exportActiveProjectManuscript }) => exportActiveProjectManuscript(format))
                .then((path) => {
                  setNote(`Exported ${format}: ${path}`);
                  toast(`Exported .${format}`, "success");
                })
                .catch((err: unknown) => {
                  const msg = err instanceof Error ? err.message : "Export failed";
                  setNote(msg);
                  toast(msg, "error");
                })
                .finally(() => setBusy(false));
            }}
          >
            {label}
          </Button>
        ))}
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => csvRef.current?.click()}
          title="Characters (name, role, personality), locations (name, notes) or factions (name, type, description, goals, members; lists split by ;). Mix kinds with a section column or [Characters] / [Factions] marker rows."
        >
          Import Bible CSV
        </Button>
        <input
          ref={csvRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            void file.text().then((t) => {
              void (async () => {
                setBusy(true);
                try {
                  // Kind per row: section column / marker rows, else the header.
                  const r = importBibleCsv(t);
                  const summary = csvImportSummary(r);
                  setNote(summary);
                  toast(summary, r.added > 0 ? "success" : "info");
                } catch (err) {
                  const msg =
                    err instanceof Error ? err.message : "CSV import failed";
                  setNote(msg);
                  toast(msg, "error");
                } finally {
                  setBusy(false);
                }
              })();
            });
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          Import project / manuscript
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void onBackupNow()}
        >
          Backup now
        </Button>
      </div>
      </section>
      <input
        ref={fileRef}
        type="file"
        accept={IMPORT_FILE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void onImportFile(file);
        }}
      />
      <section aria-labelledby="dc-data-maint" className="space-y-1 border-t border-[var(--dc-border)] pt-4">
      <h3 id="dc-data-maint" className="text-sm font-semibold text-[var(--dc-ink)]">Maintenance</h3>
      <div className="flex flex-wrap gap-2 pt-1">
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          void (async () => {
            const { requestConfirm } = await import("@/stores/confirmStore");
            const ok = await requestConfirm({
              title: "Clear History?",
              description:
                "Removes non-kept History cards, including the ones saved for the next launch. Brainstorm keepers (thumbs up or pinned) are kept. Not moved to the Recycling Bin.",
              confirmLabel: "Clear history",
              mode: "generic",
            });
            if (!ok) return;
            clearHistory();
            setNote(
              "History cleared. Brainstorm keepers were kept.",
            );
            toast("History cleared", "info");
          })();
        }}
      >
        Clear history
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          void import("@/stores/recycleStore").then(({ useRecycleStore }) => {
            useRecycleStore.getState().setPanelOpen(true);
          });
        }}
      >
        Open Recycling Bin
      </Button>
      </div>
      </section>
      {note && <p className="text-xs text-[var(--dc-ink-muted)]">{note}</p>}
    </div>
  );
}

function AboutTab() {
  return <AboutPanel />;
}

function ThemeSwatch({
  label,
  color,
  active,
  onClick,
}: {
  label: string;
  color: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-1 rounded-xl p-2 text-center text-xs hover:bg-[var(--dc-hover-fill)]",
        active && "ring-2 ring-[var(--dc-accent)]",
      )}
    >
      <span
        className="block h-10 w-full rounded-lg border border-[var(--dc-border)]"
        style={{ background: color }}
      />
      {label}
    </button>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function RepetitionSettings() {
  const on = useSettingsStore((s) => s.repetitionCheck);
  const setOn = useSettingsStore((s) => s.setRepetitionCheck);
  const watch = useSettingsStore((s) => s.repetitionWatch);
  const setWatch = useSettingsStore((s) => s.setRepetitionWatch);
  return (
    <div className="space-y-1">
      <ToggleRow label="Underline repeated words" checked={on} onChange={setOn} />
      <p className="text-xs text-[var(--dc-ink-muted)]">
        A quiet dotted line under a word used again close by, phrases used three or more times in a chapter, and words on your list. Checked on this computer.
      </p>
      {on && (
        <label className="block text-xs">
          Words to watch (comma separated)
          <input
            aria-label="Words to watch"
            className="mt-1 w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-1.5 text-sm"
            placeholder="suddenly, just, very"
            value={watch}
            onChange={(e) => setWatch(e.target.value)}
          />
        </label>
      )}
    </div>
  );
}
