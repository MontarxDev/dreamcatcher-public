import {
  openaiCompatChat,
  openaiCompatTestConnection,
  type OpenAiCompatConfig,
} from "@/ai/openaiCompat";
import { isTauri } from "@/ai/proxyClient";
import { getSecretKey, hasSecretKey } from "@/ai/secrets";
import type { CallAiInput, CallAiResult } from "@/ai/types";

export const GROK_CHAT_BASE = "https://api.x.ai/v1";

/**
 * Browser/Vite fallback only — never call in the Tauri desktop path
 * (`getSecretKey` throws there; use `hasSecretKey("grok")` for presence).
 */
export async function getGrokApiKey(): Promise<string | null> {
  return getSecretKey("grok");
}

export function grokConfig(
  apiKey: string,
  model: string,
): OpenAiCompatConfig {
  return {
    baseUrl: GROK_CHAT_BASE,
    apiKey,
    model,
    provider: "grok",
  };
}

export async function grokChat(
  model: string,
  input: CallAiInput,
): Promise<CallAiResult> {
  if (isTauri()) {
    if (!(await hasSecretKey("grok"))) {
      throw new Error(
        "No Grok API key. Add one in Settings → AI & Models (keys are never stored in SQLite).",
      );
    }
    return openaiCompatChat(grokConfig("", model), input);
  }
  const apiKey = await getGrokApiKey();
  if (!apiKey) {
    throw new Error(
      "No Grok API key. Add one in Settings → AI & Models (keys are never stored in SQLite).",
    );
  }
  return openaiCompatChat(grokConfig(apiKey, model), input);
}

export async function testGrokConnection(
  model = "grok-3-mini",
  signal?: AbortSignal,
): Promise<{ ok: boolean; error?: string }> {
  if (isTauri()) {
    if (!(await hasSecretKey("grok"))) {
      return { ok: false, error: "No Grok API key saved" };
    }
    return openaiCompatTestConnection(grokConfig("", model), signal);
  }
  const apiKey = await getGrokApiKey();
  if (!apiKey) {
    return { ok: false, error: "No Grok API key saved" };
  }
  return openaiCompatTestConnection(grokConfig(apiKey, model), signal);
}
