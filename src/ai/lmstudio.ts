import { isTauri, proxyChat, proxyListModels } from "@/ai/proxyClient";
import type { OllamaHealth } from "@/ai/ollama";
import { LMSTUDIO_DEFAULT_BASE_URL, type CallAiInput, type CallAiResult } from "@/ai/types";
import { isAllowedOllamaBaseUrl } from "@/domain/security/urlAllowlist";

/**
 * LM Studio's local server speaks the OpenAI API at http://127.0.0.1:1234/v1.
 * Loopback only, never an API key, never the cloud.
 */
const PROVIDER = "lmstudio";
const LOOPBACK_ONLY = "LM Studio URL must be http(s)://127.0.0.1 or localhost (loopback only).";

function base(url: string | undefined): string {
  return (url?.trim() || LMSTUDIO_DEFAULT_BASE_URL).replace(/\/$/, "");
}

/** Embedding models can't chat. LM Studio lists them alongside chat models. */
export function chatModelsOnly(ids: readonly string[]): string[] {
  return ids.filter((id) => id && !/embed/i.test(id));
}

export async function checkLmStudioHealth(
  baseUrl: string | undefined,
  signal?: AbortSignal,
): Promise<OllamaHealth> {
  const b = base(baseUrl);
  if (!isAllowedOllamaBaseUrl(b)) return { ok: false, baseUrl: b, models: [], error: LOOPBACK_ONLY };
  try {
    let ids: string[];
    if (isTauri()) {
      ids = await proxyListModels(PROVIDER, b);
    } else {
      const res = await fetch(`${b}/models`, { signal });
      if (!res.ok) throw new Error(`LM Studio HTTP ${res.status}`);
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      ids = (data.data ?? []).map((m) => m.id ?? "");
    }
    return { ok: true, baseUrl: b, models: chatModelsOnly(ids) };
  } catch (err) {
    return {
      ok: false,
      baseUrl: b,
      models: [],
      error: err instanceof Error ? err.message : "LM Studio server not reachable",
    };
  }
}

export async function lmStudioChat(
  baseUrl: string | undefined,
  model: string,
  input: CallAiInput,
): Promise<CallAiResult> {
  const b = base(baseUrl);
  if (!isAllowedOllamaBaseUrl(b)) throw new Error(LOOPBACK_ONLY);
  if (isTauri()) {
    const text = await proxyChat({
      provider: PROVIDER,
      model,
      system: input.system,
      prompt: input.prompt,
      temperature: input.options?.temperature,
      maxTokens: input.options?.maxTokens,
      stream: input.options?.stream !== false,
      baseUrl: b,
      onToken: input.options?.onToken,
      signal: input.options?.signal,
    });
    return { kind: "text", text };
  }
  const messages: Array<{ role: string; content: string }> = [];
  if (input.system) messages.push({ role: "system", content: input.system });
  messages.push({ role: "user", content: input.prompt });
  const res = await fetch(`${b}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: input.options?.signal,
    body: JSON.stringify({
      model,
      messages,
      stream: false,
      temperature: input.options?.temperature,
      max_tokens: input.options?.maxTokens,
    }),
  });
  if (!res.ok) throw new Error(`LM Studio chat failed: HTTP ${res.status}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content ?? "";
  input.options?.onToken?.(text);
  return { kind: "text", text };
}
