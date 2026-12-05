import { isTauri, proxyChat, proxyListModels, proxyTestConnection } from "@/ai/proxyClient";
import { getSecretKey, hasSecretKey } from "@/ai/secrets";
import type { CallAiInput, CallAiResult } from "@/ai/types";

export const ANTHROPIC_API_BASE = "https://api.anthropic.com/v1";
const ANTHROPIC_VERSION = "2023-06-01";
const PROVIDER = "anthropic";

function anthropicHeaders(apiKey: string): HeadersInit {
  return {
    "Content-Type": "application/json",
    "x-api-key": apiKey,
    "anthropic-version": ANTHROPIC_VERSION,
  };
}

/**
 * Browser/Vite fallback only — never call in the Tauri desktop path
 * (`getSecretKey` throws there; use `hasSecretKey("anthropic")` for presence).
 */
export async function getAnthropicApiKey(): Promise<string | null> {
  return getSecretKey(PROVIDER);
}

export async function listAnthropicModels(
  apiKey?: string | null,
  signal?: AbortSignal,
): Promise<string[]> {
  if (isTauri()) {
    return proxyListModels(PROVIDER);
  }
  if (!apiKey) {
    throw new Error("No Anthropic API key saved");
  }
  const res = await fetch(`${ANTHROPIC_API_BASE}/models`, {
    headers: anthropicHeaders(apiKey),
    signal,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Anthropic list models failed: HTTP ${res.status}${detail ? ` — ${detail.slice(0, 160)}` : ""}`,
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

export async function testAnthropicConnection(
  signal?: AbortSignal,
): Promise<{ ok: boolean; error?: string }> {
  if (isTauri()) {
    if (!(await hasSecretKey(PROVIDER))) {
      return { ok: false, error: "No Anthropic API key saved" };
    }
    return proxyTestConnection(PROVIDER);
  }
  const apiKey = await getAnthropicApiKey();
  if (!apiKey) {
    return { ok: false, error: "No Anthropic API key saved" };
  }
  try {
    await listAnthropicModels(apiKey, signal);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Connection failed",
    };
  }
}

/**
 * Anthropic Messages API (non-stream for reliability; optional stream later).
 */
export async function anthropicChat(
  model: string,
  input: CallAiInput,
): Promise<CallAiResult> {
  if (isTauri()) {
    if (!(await hasSecretKey(PROVIDER))) {
      throw new Error(
        "No Anthropic API key. Add one in Settings → AI & Models.",
      );
    }
    const stream = input.options?.stream !== false;
    const text = await proxyChat({
      provider: PROVIDER,
      model,
      system: input.system,
      prompt: input.prompt,
      temperature: input.options?.temperature,
      maxTokens: input.options?.maxTokens,
      stream,
      onToken: input.options?.onToken,
      signal: input.options?.signal,
    });
    return { kind: "text", text };
  }

  const apiKey = await getAnthropicApiKey();
  if (!apiKey) {
    throw new Error(
      "No Anthropic API key. Add one in Settings → AI & Models.",
    );
  }

  const useStream = input.options?.stream !== false;
  const body: Record<string, unknown> = {
    model,
    max_tokens: input.options?.maxTokens ?? 4096,
    messages: [{ role: "user", content: input.prompt }],
    stream: useStream,
  };
  if (input.system) {
    body.system = input.system;
  }
  if (input.options?.temperature != null) {
    body.temperature = input.options.temperature;
  }

  const res = await fetch(`${ANTHROPIC_API_BASE}/messages`, {
    method: "POST",
    headers: anthropicHeaders(apiKey),
    signal: input.options?.signal,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Anthropic chat failed: HTTP ${res.status}${detail ? ` — ${detail.slice(0, 200)}` : ""}`,
    );
  }

  if (!useStream) {
    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = (data.content ?? [])
      .filter((c) => c.type === "text" && c.text)
      .map((c) => c.text!)
      .join("");
    return { kind: "text", text };
  }

  if (!res.body) {
    throw new Error("Anthropic stream missing body");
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
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const event = JSON.parse(payload) as {
          type?: string;
          delta?: { type?: string; text?: string };
        };
        if (
          event.type === "content_block_delta" &&
          event.delta?.type === "text_delta" &&
          event.delta.text
        ) {
          full += event.delta.text;
          input.options?.onToken?.(full);
        }
      } catch {
        // ignore partial SSE
      }
    }
  }

  return { kind: "text", text: full };
}

/** Build the Messages request body (for tests). */
export function buildAnthropicMessageBody(
  model: string,
  input: Pick<CallAiInput, "prompt" | "system" | "options">,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model,
    max_tokens: input.options?.maxTokens ?? 1024,
    messages: [{ role: "user", content: input.prompt }],
  };
  if (input.system) body.system = input.system;
  if (input.options?.temperature != null) {
    body.temperature = input.options.temperature;
  }
  return body;
}
