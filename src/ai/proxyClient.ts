/**
 * Thin client for the Rust-side AI HTTP proxy (`src-tauri/src/commands/ai.rs`).
 *
 * In the Tauri desktop app, cloud AI calls go through `ai_chat` /
 * `ai_list_models` / `ai_test_connection` / `ai_image_generate` — the
 * WebView never sees API key material. In the browser/Vite dev path
 * (`!isTauri()`), there is no Rust proxy; callers should fall back to the
 * legacy fetch adapters that use the in-memory key store (see
 * `src/ai/secrets.ts`).
 */
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/** Event emitted by `ai_chat` while streaming. Payload carries cumulative text. */
export const CHAT_TOKEN_EVENT = "ai://chat-token";

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

type AiChatTokenPayload = {
  requestId: string;
  text: string;
};

type AiChatResult = {
  text: string;
};

type AiTestConnectionResult = {
  ok: boolean;
  error?: string;
};

type AiImageGenerateResult = {
  dataUrl: string;
};

export type ProxyChatArgs = {
  provider: string;
  model: string;
  system?: string;
  prompt: string;
  temperature?: number;
  maxTokens?: number;
  /** Defaults to true; pass `false` to disable streaming (no chat-token events). */
  stream?: boolean;
  /** Ollama only: request `format: "json"` from the daemon. */
  jsonFormat?: boolean;
  baseUrl?: string;
  /** Exact hostnames from Settings → Trusted custom hosts (SEC-001). */
  allowedCustomHosts?: string[];
  /** Called with cumulative text while streaming. */
  onToken?: (fullText: string) => void;
  signal?: AbortSignal;
};

function makeAbortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

function nextRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Run a chat completion through the Rust proxy. Never sends an API key —
 * the Rust side reads it from the OS keyring. Resolves to the final text.
 */
export async function proxyChat(args: ProxyChatArgs): Promise<string> {
  if (args.signal?.aborted) {
    throw makeAbortError();
  }

  const requestId = nextRequestId();
  const stream = args.stream !== false;
  let unlisten: UnlistenFn | null = null;
  let aborted = false;

  const cleanup = () => {
    if (unlisten) {
      unlisten();
      unlisten = null;
    }
  };

  const abortPromise = args.signal
    ? new Promise<never>((_, reject) => {
        args.signal?.addEventListener(
          "abort",
          () => {
            aborted = true;
            cleanup();
            reject(makeAbortError());
          },
          { once: true },
        );
      })
    : null;

  try {
    if (stream && args.onToken) {
      unlisten = await listen<AiChatTokenPayload>(CHAT_TOKEN_EVENT, (event) => {
        if (aborted) return;
        if (event.payload.requestId !== requestId) return;
        args.onToken?.(event.payload.text);
      });
    }

    const invokePromise = invoke<AiChatResult>("ai_chat", {
      args: {
        requestId,
        provider: args.provider,
        model: args.model,
        system: args.system,
        prompt: args.prompt,
        temperature: args.temperature,
        maxTokens: args.maxTokens,
        stream,
        jsonFormat: args.jsonFormat,
        baseUrl: args.baseUrl,
        allowedCustomHosts: args.allowedCustomHosts,
      },
    });

    const result = abortPromise
      ? await Promise.race([invokePromise, abortPromise])
      : await invokePromise;
    return result.text;
  } finally {
    cleanup();
  }
}

/** List model ids available to the configured API key for `provider`. */
export async function proxyListModels(
  provider: string,
  baseUrl?: string,
  allowedCustomHosts?: string[],
): Promise<string[]> {
  return invoke<string[]>("ai_list_models", {
    args: { provider, baseUrl, allowedCustomHosts },
  });
}

/** Test connectivity for `provider`. Never throws — mirrors the Rust command. */
export async function proxyTestConnection(
  provider: string,
  model?: string,
  baseUrl?: string,
  allowedCustomHosts?: string[],
): Promise<{ ok: boolean; error?: string }> {
  return invoke<AiTestConnectionResult>("ai_test_connection", {
    args: { provider, model, baseUrl, allowedCustomHosts },
  });
}

/** Generate one image and return it as a `data:image/...;base64,...` URL. */
export async function proxyImageGenerate(
  provider: string,
  model: string,
  prompt: string,
): Promise<string> {
  const result = await invoke<AiImageGenerateResult>("ai_image_generate", {
    args: { provider, model, prompt },
  });
  return result.dataUrl;
}
