import { isTauri, proxyChat, proxyListModels } from "@/ai/proxyClient";
import type { CallAiInput, CallAiResult } from "@/ai/types";
import { isAllowedOllamaBaseUrl } from "@/domain/security/urlAllowlist";

const PROVIDER = "ollama";

export type OllamaHealth = {
  ok: boolean;
  baseUrl: string;
  models: string[];
  error?: string;
};

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/$/, "")}${path}`;
}

function assertOllamaBaseUrl(baseUrl: string): void {
  if (!isAllowedOllamaBaseUrl(baseUrl)) {
    throw new Error(
      "Ollama URL must be http(s)://127.0.0.1 or localhost (loopback only).",
    );
  }
}

export async function checkOllamaHealth(
  baseUrl: string,
  signal?: AbortSignal,
): Promise<OllamaHealth> {
  if (!isAllowedOllamaBaseUrl(baseUrl)) {
    return {
      ok: false,
      baseUrl,
      models: [],
      error:
        "Ollama URL must be http(s)://127.0.0.1 or localhost (loopback only).",
    };
  }

  if (isTauri()) {
    try {
      const models = await proxyListModels(PROVIDER, baseUrl);
      return { ok: true, baseUrl, models };
    } catch (err) {
      return {
        ok: false,
        baseUrl,
        models: [],
        error: err instanceof Error ? err.message : "Ollama unreachable",
      };
    }
  }

  try {
    const res = await fetch(joinUrl(baseUrl, "/api/tags"), { signal });
    if (!res.ok) {
      return {
        ok: false,
        baseUrl,
        models: [],
        error: `Ollama HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as {
      models?: Array<{ name?: string }>;
    };
    const models = (data.models ?? [])
      .map((m) => m.name ?? "")
      .filter(Boolean);
    return { ok: true, baseUrl, models };
  } catch (err) {
    return {
      ok: false,
      baseUrl,
      models: [],
      error: err instanceof Error ? err.message : "Ollama unreachable",
    };
  }
}

/** Chat via /api/chat — routed through the Rust proxy on desktop. */
export async function ollamaChat(
  baseUrl: string,
  model: string,
  input: CallAiInput,
): Promise<CallAiResult> {
  assertOllamaBaseUrl(baseUrl);

  if (isTauri()) {
    const stream = input.options?.stream !== false;
    const text = await proxyChat({
      provider: PROVIDER,
      model,
      system: input.system,
      prompt: input.prompt,
      temperature: input.options?.temperature,
      maxTokens: input.options?.maxTokens,
      stream,
      jsonFormat: input.options?.jsonFormat,
      baseUrl,
      onToken: input.options?.onToken,
      signal: input.options?.signal,
    });
    return { kind: "text", text };
  }

  const messages: Array<{ role: string; content: string }> = [];
  if (input.system) {
    messages.push({ role: "system", content: input.system });
  }
  messages.push({ role: "user", content: input.prompt });

  const stream = input.options?.stream !== false;
  if (!stream) {
    const res = await fetch(joinUrl(baseUrl, "/api/chat"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: input.options?.signal,
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        // Thinking models (gemma4, qwen3...) otherwise spend the token budget on hidden
        // reasoning and answer with an empty string. Mirrors src-tauri/src/ai/ollama.rs.
        think: false,
        ...(input.options?.jsonFormat ? { format: "json" } : {}),
        options: {
          temperature: input.options?.temperature,
          num_predict: input.options?.maxTokens,
        },
      }),
    });
    if (!res.ok) {
      throw new Error(`Ollama chat failed: HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      message?: { content?: string };
    };
    return { kind: "text", text: data.message?.content ?? "" };
  }

  return ollamaChatStream(baseUrl, model, input, messages);
}

async function ollamaChatStream(
  baseUrl: string,
  model: string,
  input: CallAiInput,
  messages: Array<{ role: string; content: string }>,
): Promise<CallAiResult> {
  const res = await fetch(joinUrl(baseUrl, "/api/chat"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: input.options?.signal,
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      think: false,
      options: {
        temperature: input.options?.temperature,
        num_predict: input.options?.maxTokens,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Ollama stream failed: HTTP ${res.status}`);
  }
  if (!res.body) {
    throw new Error("Ollama stream missing body");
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
      if (!trimmed) continue;
      try {
        const chunk = JSON.parse(trimmed) as {
          message?: { content?: string };
          done?: boolean;
        };
        const piece = chunk.message?.content ?? "";
        if (piece) {
          full += piece;
          input.options?.onToken?.(full);
        }
      } catch {
        // ignore partial JSON lines
      }
    }
  }

  return { kind: "text", text: full };
}
