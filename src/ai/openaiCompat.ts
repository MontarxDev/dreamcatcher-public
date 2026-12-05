import { isTauri, proxyChat, proxyListModels, proxyTestConnection } from "@/ai/proxyClient";
import type { CallAiInput, CallAiResult } from "@/ai/types";
import {
  CLOUD_BASE_URL_ERROR,
  isAllowedCloudBaseUrl,
} from "@/domain/security/urlAllowlist";

/** Proxy-routable provider ids for the OpenAI-compat family. */
export type OpenAiCompatProxyProvider = "grok" | "openai" | "custom";

export type OpenAiCompatConfig = {
  baseUrl: string;
  /** Ignored in the Tauri desktop app when `provider` is set (the Rust
   * proxy reads the key from the OS keyring); required for the
   * browser/Vite fetch fallback. */
  apiKey: string;
  model: string;
  /** When set, chat/list/test route through the Rust AI proxy in Tauri. */
  provider?: OpenAiCompatProxyProvider;
  /** Exact hostnames from Settings → Trusted custom hosts (SEC-001). */
  allowedExtraHosts?: string[];
};

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/$/, "")}${path}`;
}

function assertCloudBaseUrl(
  baseUrl: string,
  extraHosts?: readonly string[],
): void {
  if (!isAllowedCloudBaseUrl(baseUrl, extraHosts)) {
    throw new Error(CLOUD_BASE_URL_ERROR);
  }
}

/** Never attach Authorization on plain http:// (SEC-001). */
function authHeaders(apiKey: string, baseUrl: string): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  try {
    if (new URL(baseUrl).protocol === "https:" && apiKey.trim()) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
  } catch {
    // invalid URL — assertCloudBaseUrl should have rejected already
  }
  return headers;
}

/** Redact Authorization for any debug logging callers might add. */
export function redactHeaders(headers: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  const h = new Headers(headers);
  h.forEach((value, key) => {
    out[key] =
      key.toLowerCase() === "authorization" ? "Bearer ***" : value;
  });
  return out;
}

export async function openaiCompatChat(
  config: OpenAiCompatConfig,
  input: CallAiInput,
): Promise<CallAiResult> {
  if (isTauri() && config.provider) {
    const stream = input.options?.stream !== false;
    const text = await proxyChat({
      provider: config.provider,
      model: config.model,
      system: input.system,
      prompt: input.prompt,
      temperature: input.options?.temperature,
      maxTokens: input.options?.maxTokens,
      stream,
      baseUrl: config.provider === "custom" ? config.baseUrl : undefined,
      allowedCustomHosts:
        config.provider === "custom" ? config.allowedExtraHosts : undefined,
      onToken: input.options?.onToken,
      signal: input.options?.signal,
    });
    return { kind: "text", text };
  }

  assertCloudBaseUrl(config.baseUrl, config.allowedExtraHosts);
  const messages: Array<{ role: string; content: string }> = [];
  if (input.system) {
    messages.push({ role: "system", content: input.system });
  }
  messages.push({ role: "user", content: input.prompt });

  const stream = input.options?.stream !== false;
  const body = {
    model: config.model,
    messages,
    stream,
    temperature: input.options?.temperature,
    max_tokens: input.options?.maxTokens,
  };

  if (!stream) {
    const res = await fetch(joinUrl(config.baseUrl, "/chat/completions"), {
      method: "POST",
      headers: authHeaders(config.apiKey, config.baseUrl),
      signal: input.options?.signal,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(
        `Cloud chat failed: HTTP ${res.status}${detail ? ` — ${detail.slice(0, 200)}` : ""}`,
      );
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return {
      kind: "text",
      text: data.choices?.[0]?.message?.content ?? "",
    };
  }

  return openaiCompatStream(config, input, messages);
}

async function openaiCompatStream(
  config: OpenAiCompatConfig,
  input: CallAiInput,
  messages: Array<{ role: string; content: string }>,
): Promise<CallAiResult> {
  const res = await fetch(joinUrl(config.baseUrl, "/chat/completions"), {
    method: "POST",
    headers: authHeaders(config.apiKey, config.baseUrl),
    signal: input.options?.signal,
    body: JSON.stringify({
      model: config.model,
      messages,
      stream: true,
      temperature: input.options?.temperature,
      max_tokens: input.options?.maxTokens,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Cloud stream failed: HTTP ${res.status}${detail ? ` — ${detail.slice(0, 200)}` : ""}`,
    );
  }
  if (!res.body) {
    throw new Error("Cloud stream missing body");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed === "data: [DONE]") continue;
      const payload = trimmed.startsWith("data:")
        ? trimmed.slice(5).trim()
        : trimmed;
      if (!payload || payload === "[DONE]") continue;
      try {
        const chunk = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const piece = chunk.choices?.[0]?.delta?.content ?? "";
        if (piece) {
          full += piece;
          input.options?.onToken?.(full);
        }
      } catch {
        // ignore partial SSE JSON
      }
    }
  }

  return { kind: "text", text: full };
}

export async function listOpenAiCompatModels(
  config: Pick<
    OpenAiCompatConfig,
    "baseUrl" | "apiKey" | "provider" | "allowedExtraHosts"
  >,
  signal?: AbortSignal,
): Promise<string[]> {
  if (isTauri() && config.provider) {
    return proxyListModels(
      config.provider,
      config.provider === "custom" ? config.baseUrl : undefined,
      config.provider === "custom" ? config.allowedExtraHosts : undefined,
    );
  }

  assertCloudBaseUrl(config.baseUrl, config.allowedExtraHosts);
  const res = await fetch(joinUrl(config.baseUrl, "/models"), {
    headers: authHeaders(config.apiKey, config.baseUrl),
    signal,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `List models failed: HTTP ${res.status}${detail ? ` — ${detail.slice(0, 160)}` : ""}`,
    );
  }
  const data = (await res.json()) as {
    data?: Array<{ id?: string }>;
  };
  const ids = (data.data ?? [])
    .map((m) => m.id?.trim())
    .filter((id): id is string => Boolean(id));
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
}

export async function openaiCompatTestConnection(
  config: OpenAiCompatConfig,
  signal?: AbortSignal,
): Promise<{ ok: boolean; error?: string }> {
  if (isTauri() && config.provider) {
    return proxyTestConnection(
      config.provider,
      config.model,
      config.provider === "custom" ? config.baseUrl : undefined,
      config.provider === "custom" ? config.allowedExtraHosts : undefined,
    );
  }
  try {
    await listOpenAiCompatModels(config, signal);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Connection failed",
    };
  }
}
