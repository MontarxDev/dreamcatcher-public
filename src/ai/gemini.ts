import { isTauri, proxyChat, proxyListModels, proxyTestConnection } from "@/ai/proxyClient";
import { getSecretKey, hasSecretKey } from "@/ai/secrets";
import type { CallAiInput, CallAiResult } from "@/ai/types";

const PROVIDER = "gemini";

/** Google AI Studio / Gemini Developer API (v1beta). */
export const GEMINI_API_BASE =
  "https://generativelanguage.googleapis.com/v1beta";

/** Default chat model when none selected (stable, widely available). */
export const DEFAULT_GEMINI_MODEL = "gemini-2.0-flash";

/**
 * Fallback chat model ids shown when List Models is unavailable or empty.
 * Prefer live list from the API; these are honest defaults only.
 */
export const DEFAULT_GEMINI_CHAT_MODELS = [
  "gemini-2.0-flash",
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "gemini-1.5-flash",
  "gemini-1.5-pro",
] as const;

function geminiHeaders(apiKey: string): HeadersInit {
  return {
    "Content-Type": "application/json",
    "x-goog-api-key": apiKey,
  };
}

/** Strip `models/` prefix so settings store bare ids. */
export function normalizeGeminiModelId(model: string): string {
  const trimmed = model.trim();
  if (trimmed.startsWith("models/")) {
    return trimmed.slice("models/".length);
  }
  return trimmed;
}

/**
 * Browser/Vite fallback only — never call in the Tauri desktop path
 * (`getSecretKey` throws there; use `hasSecretKey("gemini")` for presence).
 */
export async function getGeminiApiKey(): Promise<string | null> {
  return getSecretKey(PROVIDER);
}

/** Build generateContent / streamGenerateContent body (for tests + clients). */
export function buildGeminiGenerateBody(
  input: Pick<CallAiInput, "prompt" | "system" | "options">,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    contents: [
      {
        role: "user",
        parts: [{ text: input.prompt }],
      },
    ],
  };

  if (input.system?.trim()) {
    body.systemInstruction = {
      parts: [{ text: input.system }],
    };
  }

  const generationConfig: Record<string, unknown> = {};
  if (input.options?.temperature != null) {
    generationConfig.temperature = input.options.temperature;
  }
  if (input.options?.maxTokens != null) {
    generationConfig.maxOutputTokens = input.options.maxTokens;
  }
  if (Object.keys(generationConfig).length > 0) {
    body.generationConfig = generationConfig;
  }

  return body;
}

type GeminiPart = { text?: string };
type GeminiCandidate = {
  content?: { parts?: GeminiPart[] };
};

/** Extract concatenated text from a generateContent response chunk. */
export function extractGeminiText(data: {
  candidates?: GeminiCandidate[];
}): string {
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return parts
    .map((p) => p.text ?? "")
    .filter(Boolean)
    .join("");
}

function generateUrl(model: string, stream: boolean): string {
  const id = normalizeGeminiModelId(model) || DEFAULT_GEMINI_MODEL;
  const action = stream ? "streamGenerateContent" : "generateContent";
  const qs = stream ? "?alt=sse" : "";
  return `${GEMINI_API_BASE}/models/${encodeURIComponent(id)}:${action}${qs}`;
}

/**
 * Gemini generateContent (SSE stream when stream !== false).
 */
export async function geminiChat(
  model: string,
  input: CallAiInput,
): Promise<CallAiResult> {
  if (isTauri()) {
    if (!(await hasSecretKey(PROVIDER))) {
      throw new Error(
        "No Gemini API key. Add one in Settings → AI & Models.",
      );
    }
    const stream = input.options?.stream !== false;
    const text = await proxyChat({
      provider: PROVIDER,
      model: normalizeGeminiModelId(model) || DEFAULT_GEMINI_MODEL,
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

  const apiKey = await getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      "No Gemini API key. Add one in Settings → AI & Models.",
    );
  }

  const useStream = input.options?.stream !== false;
  const body = buildGeminiGenerateBody(input);
  const res = await fetch(generateUrl(model, useStream), {
    method: "POST",
    headers: geminiHeaders(apiKey),
    signal: input.options?.signal,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Gemini chat failed: HTTP ${res.status}${detail ? ` — ${detail.slice(0, 200)}` : ""}`,
    );
  }

  if (!useStream) {
    const data = (await res.json()) as { candidates?: GeminiCandidate[] };
    return { kind: "text", text: extractGeminiText(data) };
  }

  if (!res.body) {
    throw new Error("Gemini stream missing body");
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
          candidates?: GeminiCandidate[];
        };
        const piece = extractGeminiText(event);
        if (piece) {
          // Gemini SSE often sends cumulative or delta parts; append deltas.
          // When the API returns full text in each event, prefer longer cumulative.
          if (piece.startsWith(full)) {
            full = piece;
          } else {
            full += piece;
          }
          input.options?.onToken?.(full);
        }
      } catch {
        // ignore partial SSE JSON
      }
    }
  }

  return { kind: "text", text: full };
}

/**
 * List generative models available to the API key (chat-capable only).
 * Returns bare model ids without the `models/` prefix.
 */
export async function listGeminiModels(
  apiKey?: string | null,
  signal?: AbortSignal,
): Promise<string[]> {
  if (isTauri()) {
    return proxyListModels(PROVIDER);
  }
  if (!apiKey) {
    throw new Error("No Gemini API key saved");
  }
  const res = await fetch(`${GEMINI_API_BASE}/models?pageSize=100`, {
    headers: geminiHeaders(apiKey),
    signal,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Gemini list models failed: HTTP ${res.status}${detail ? ` — ${detail.slice(0, 160)}` : ""}`,
    );
  }
  const data = (await res.json()) as {
    models?: Array<{
      name?: string;
      supportedGenerationMethods?: string[];
    }>;
  };
  const ids = (data.models ?? [])
    .filter((m) =>
      (m.supportedGenerationMethods ?? []).includes("generateContent"),
    )
    .map((m) => normalizeGeminiModelId(m.name ?? ""))
    .filter(Boolean)
    // Prefer text generative models; drop embedding-only style names
    .filter(
      (id) =>
        !id.includes("embedding") &&
        !id.includes("aqa") &&
        !id.includes("imagen"),
    );
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
}

export async function testGeminiConnection(
  signal?: AbortSignal,
): Promise<{ ok: boolean; error?: string }> {
  if (isTauri()) {
    if (!(await hasSecretKey(PROVIDER))) {
      return { ok: false, error: "No Gemini API key saved" };
    }
    return proxyTestConnection(PROVIDER);
  }
  const apiKey = await getGeminiApiKey();
  if (!apiKey) {
    return { ok: false, error: "No Gemini API key saved" };
  }
  try {
    await listGeminiModels(apiKey, signal);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Connection failed",
    };
  }
}
