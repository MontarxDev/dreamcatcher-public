import { isTauri } from "@/ai/proxyClient";
import { isAllowedOllamaBaseUrl } from "@/domain/security/urlAllowlist";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Event emitted by `ai_ollama_pull` while streaming pull progress. */
export const OLLAMA_PULL_PROGRESS_EVENT = "ai://ollama-pull-progress";

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/$/, "")}${path}`;
}

function makeAbortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

function nextRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

type AiOllamaPullProgressPayload = {
  requestId: string;
  status: string;
  completed?: number;
  total?: number;
  percent?: number;
};

export type PullProgress = {
  status: string;
  completed?: number;
  total?: number;
  percent?: number;
};

/**
 * Pure parse of one NDJSON line from Ollama `/api/pull` stream.
 * Returns null for empty/invalid non-error lines.
 */
export function parsePullProgressLine(line: string): PullProgress | null {
  const t = line.trim();
  if (!t) return null;
  let row: {
    status?: string;
    completed?: number;
    total?: number;
    error?: string;
  };
  try {
    row = JSON.parse(t) as typeof row;
  } catch {
    return null;
  }
  if (row.error) {
    throw new Error(row.error);
  }
  const percent =
    row.total && row.completed != null && row.total > 0
      ? Math.min(100, Math.round((row.completed / row.total) * 100))
      : undefined;
  return {
    status: row.status ?? "pulling",
    completed: row.completed,
    total: row.total,
    percent,
  };
}

/**
 * Stream-pull a model into the local Ollama daemon (requires Ollama running).
 */
export async function pullOllamaModel(
  baseUrl: string,
  model: string,
  opts?: {
    signal?: AbortSignal;
    onProgress?: (p: PullProgress) => void;
  },
): Promise<void> {
  if (!isAllowedOllamaBaseUrl(baseUrl)) {
    throw new Error(
      "Ollama URL must be http(s)://127.0.0.1 or localhost (loopback only).",
    );
  }
  const name = model.trim();
  if (!name) throw new Error("Model name required");

  if (isTauri()) {
    return pullOllamaModelViaProxy(baseUrl, name, opts);
  }

  const res = await fetch(joinUrl(baseUrl, "/api/pull"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: opts?.signal,
    body: JSON.stringify({ name, stream: true }),
  });
  if (!res.ok) {
    throw new Error(`Ollama pull failed: HTTP ${res.status}`);
  }
  if (!res.body) {
    throw new Error("Ollama pull returned empty body");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      try {
        const p = parsePullProgressLine(line);
        if (p) opts?.onProgress?.(p);
      } catch (err) {
        if (err instanceof SyntaxError) continue;
        throw err;
      }
    }
  }
}

/**
 * Tauri path: invoke `ai_ollama_pull` and listen for
 * `ai://ollama-pull-progress` events filtered by `requestId`. Abort is
 * best-effort — it invokes `ai_ollama_pull_cancel` so the Rust side stops
 * reading the stream and drops the connection, but doesn't guarantee the
 * in-flight `invoke` call rejects before the pull naturally finishes.
 */
async function pullOllamaModelViaProxy(
  baseUrl: string,
  model: string,
  opts?: {
    signal?: AbortSignal;
    onProgress?: (p: PullProgress) => void;
  },
): Promise<void> {
  if (opts?.signal?.aborted) {
    throw makeAbortError();
  }

  const requestId = nextRequestId();
  let unlisten: (() => void) | null = null;
  let aborted = false;

  const cleanup = () => {
    if (unlisten) {
      unlisten();
      unlisten = null;
    }
  };

  const onAbort = () => {
    aborted = true;
    void invoke("ai_ollama_pull_cancel", { args: { requestId } }).catch(
      () => {},
    );
  };
  opts?.signal?.addEventListener("abort", onAbort, { once: true });

  const abortPromise = opts?.signal
    ? new Promise<never>((_, reject) => {
        opts.signal?.addEventListener(
          "abort",
          () => reject(makeAbortError()),
          { once: true },
        );
      })
    : null;

  try {
    unlisten = await listen<AiOllamaPullProgressPayload>(
      OLLAMA_PULL_PROGRESS_EVENT,
      (event) => {
        if (aborted) return;
        if (event.payload.requestId !== requestId) return;
        opts?.onProgress?.({
          status: event.payload.status,
          completed: event.payload.completed,
          total: event.payload.total,
          percent: event.payload.percent,
        });
      },
    );

    const invokePromise = invoke<void>("ai_ollama_pull", {
      args: { requestId, model, baseUrl },
    });

    if (abortPromise) {
      await Promise.race([invokePromise, abortPromise]);
    } else {
      await invokePromise;
    }
  } finally {
    cleanup();
    opts?.signal?.removeEventListener("abort", onAbort);
  }
}
