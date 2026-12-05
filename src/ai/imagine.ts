import { getGrokApiKey, GROK_CHAT_BASE } from "@/ai/grok";
import { isTauri, proxyImageGenerate } from "@/ai/proxyClient";
import { hasSecretKey } from "@/ai/secrets";
import type { CallAiInput, CallAiResult, VisualizeKind } from "@/ai/types";
import { VisualizeNeedsGrokError } from "@/ai/types";

/**
 * Isolated Grok Imagine adapter — URL/payload can change without touching UI.
 * Endpoint: POST https://api.x.ai/v1/images/generations
 */
export async function imagineWithGrok(
  input: CallAiInput,
  imageModel: string,
): Promise<CallAiResult> {
  const kind = input.options?.visualizeKind ?? "scene";
  const prompt = buildImagePrompt(input.prompt, kind);

  if (isTauri()) {
    if (!(await hasSecretKey("grok"))) {
      throw new VisualizeNeedsGrokError();
    }
    try {
      const dataUrl = await proxyImageGenerate("grok", imageModel, prompt);
      return { kind: "image", urlOrPath: dataUrl, mime: "image/png" };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/HTTP 40[13]/.test(message)) {
        throw new VisualizeNeedsGrokError(
          `Grok image auth failed. Check your API key in Settings.`,
        );
      }
      throw new Error(`Grok Imagine failed: ${message}`);
    }
  }

  const apiKey = await getGrokApiKey();
  if (!apiKey) {
    throw new VisualizeNeedsGrokError();
  }

  const res = await fetch(`${GROK_CHAT_BASE}/images/generations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal: input.options?.signal,
    body: JSON.stringify({
      model: imageModel,
      prompt,
      n: 1,
      response_format: "b64_json",
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) {
      throw new VisualizeNeedsGrokError(
        `Grok image auth failed (${res.status}). Check your API key in Settings.`,
      );
    }
    throw new Error(
      `Grok Imagine failed: HTTP ${res.status}${detail ? ` — ${detail.slice(0, 240)}` : ""}`,
    );
  }

  const data = (await res.json()) as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const first = data.data?.[0];
  if (first?.b64_json) {
    return {
      kind: "image",
      urlOrPath: `data:image/png;base64,${first.b64_json}`,
      mime: "image/png",
    };
  }
  if (first?.url) {
    const { fetchImageAsDataUrl } = await import(
      "@/domain/security/fetchImageAsDataUrl"
    );
    const dataUrl = await fetchImageAsDataUrl(first.url);
    return { kind: "image", urlOrPath: dataUrl, mime: "image/png" };
  }
  throw new Error("Grok Imagine returned no image data");
}

export function buildImagePrompt(
  userPrompt: string,
  kind: VisualizeKind,
): string {
  const prefix =
    kind === "portrait"
      ? "Story subject reference illustration for a novel, clear subject, cinematic lighting. Follow any Species constraints in the prompt exactly; do not default to a humanoid bust or anthropomorphic pose unless the prompt requests it:"
      : kind === "cover"
        ? "Book cover art composition, dramatic, title-safe margins:"
        : "Fiction scene illustration, atmospheric, story-driven:";
  return `${prefix}\n\n${userPrompt}`.slice(0, 4000);
}

export function canUseGrokImages(hasKey: boolean): boolean {
  return hasKey;
}
