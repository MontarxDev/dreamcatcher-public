export type AiProviderMode = "local" | "cloud" | "hybrid";
export type AiProviderId =
  | "ollama"
  | "grok"
  | "openai"
  | "anthropic"
  | "gemini"
  | "custom";

export type HybridToolSource = "local" | "cloud";

export type CallAiInput = {
  tool: string;
  prompt: string;
  system?: string;
  options?: {
    temperature?: number;
    maxTokens?: number;
    forceProvider?: AiProviderId;
    stream?: boolean;
    /** Ollama only: ask the daemon for a JSON object (`format: "json"`). */
    jsonFormat?: boolean;
    signal?: AbortSignal;
    /** Called with cumulative text while streaming */
    onToken?: (fullText: string) => void;
    /** Visualize mode */
    visualizeKind?: VisualizeKind;
    /**
     * Quiet background work (idle Bible sync): cloud providers use
     * `bibleBackgroundModel`, retrying once with the main model on error.
     */
    background?: boolean;
  };
};

export type VisualizeKind = "scene" | "portrait" | "cover";

export type CallAiResult =
  | { kind: "text"; text: string }
  | { kind: "image"; urlOrPath: string; mime?: string };

/** Tools configurable in Hybrid tool routing UI */
export const HYBRID_ROUTABLE_TOOLS = [
  "write",
  "rewrite",
  "chat",
  "brainstorm",
  "describe",
  "expand",
  "draft",
  "feedback",
  "visualize",
  "analyze",
  "continuity",
  "sensory",
  "quickEdit",
  "toneRestyle",
  "plugin",
  "shrink",
  "bible-suggest",
] as const;

export type HybridRoutableTool = (typeof HYBRID_ROUTABLE_TOOLS)[number];

/**
 * Display label overrides for the Hybrid tool-routing UI when the raw tool
 * id would otherwise read oddly (e.g. internal id "plugin" → "Story tools").
 */
const HYBRID_TOOL_LABELS: Partial<Record<HybridRoutableTool, string>> = {
  plugin: "Story tools",
};

/** Human-facing label for a Hybrid tool-routing row; falls back to the raw id. */
export function hybridToolLabel(tool: string): string {
  return HYBRID_TOOL_LABELS[tool as HybridRoutableTool] ?? tool;
}

export const DEFAULT_HYBRID_TOOL_SOURCE: Record<string, HybridToolSource> = {
  write: "local",
  rewrite: "local",
  chat: "local",
  brainstorm: "local",
  describe: "local",
  expand: "local",
  draft: "local",
  feedback: "local",
  visualize: "cloud",
  analyze: "local",
  continuity: "local",
  sensory: "local",
  quickEdit: "local",
  toneRestyle: "local",
  plugin: "local",
  shrink: "local",
  "bible-suggest": "local",
};

/** Local AI app: Ollama or LM Studio (its OpenAI-compatible local server). */
export type LocalEngine = "ollama" | "lmstudio";

export const LMSTUDIO_DEFAULT_BASE_URL = "http://127.0.0.1:1234/v1";

export type AiRuntimeSettings = {
  mode: AiProviderMode;
  ollamaBaseUrl: string;
  ollamaModel: string;
  /** Which local app answers "Local" calls. Missing = Ollama. */
  localEngine?: LocalEngine;
  lmstudioBaseUrl?: string;
  lmstudioModel?: string;
  cloudProvider: AiProviderId;
  /** Hybrid only: per-tool local vs cloud (cloud = cloudProvider) */
  hybridToolSource: Record<string, HybridToolSource>;
  grokModel: string;
  grokImageModel: string;
  openaiModel: string;
  openaiImageModel: string;
  anthropicModel: string;
  geminiModel: string;
  customBaseUrl: string;
  /** Exact hostnames trusted for Custom (SEC-001). */
  customBaseUrlAllowlist: string[];
  customModel: string;
  /**
   * Model for background calls (quiet Bible sync): "auto" = the provider's
   * cheap default (main model for Custom), "same" = main model, else a model id.
   */
  bibleBackgroundModel: string;
  /**
   * Local/Hybrid-local calls may use the saved cloud key when no local model
   * can run. Off by default: only an explicit choice (tutorial AI setup, or
   * "Use cloud AI" on an import prompt) turns it on. Never silent.
   */
  allowCloudFallback?: boolean;
};

export const DEFAULT_AI_SETTINGS: AiRuntimeSettings = {
  mode: "local",
  ollamaBaseUrl: "http://127.0.0.1:11434",
  ollamaModel: "llama3.1",
  cloudProvider: "grok",
  hybridToolSource: { ...DEFAULT_HYBRID_TOOL_SOURCE },
  grokModel: "grok-3-mini",
  grokImageModel: "grok-imagine-image-quality",
  openaiModel: "gpt-4o-mini",
  openaiImageModel: "dall-e-3",
  anthropicModel: "claude-haiku-4-5-20251001",
  geminiModel: "gemini-2.0-flash",
  customBaseUrl: "https://api.openai.com/v1",
  customBaseUrlAllowlist: [],
  customModel: "gpt-4o-mini",
  bibleBackgroundModel: "auto",
};

export class VisualizeNeedsGrokError extends Error {
  constructor(
    message = "Visualize requires a Grok or OpenAI API key. Open Settings → AI & Models.",
  ) {
    super(message);
    this.name = "VisualizeNeedsGrokError";
  }
}
