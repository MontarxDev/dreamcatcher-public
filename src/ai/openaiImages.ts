import { buildImagePrompt } from "@/ai/imagine";
import { listOpenAiCompatModels } from "@/ai/openaiCompat";
import { isTauri, proxyImageGenerate } from "@/ai/proxyClient";
import { getSecretKey, hasSecretKey } from "@/ai/secrets";
import type { CallAiInput, CallAiResult } from "@/ai/types";

const OPENAI_BASE = "https://api.openai.com/v1";
const PROVIDER = "openai";

export async function listOpenAiModels(
  signal?: AbortSignal,
): Promise<string[]> {
  if (isTauri()) {
    return listOpenAiCompatModels({
      baseUrl: OPENAI_BASE,
      apiKey: "",
      provider: PROVIDER,
    });
  }
  const apiKey = await getSecretKey(PROVIDER);
  if (!apiKey) throw new Error("No OpenAI API key saved");
  return listOpenAiCompatModels(
    { baseUrl: OPENAI_BASE, apiKey },
    signal,
  );
}

/**
 * OpenAI Images API for Visualize when cloud provider is OpenAI.
 */
export async function imagineWithOpenAI(
  input: CallAiInput,
  imageModel: string,
): Promise<CallAiResult> {
  const kind = input.options?.visualizeKind ?? "scene";
  const prompt = buildImagePrompt(input.prompt, kind);

  if (isTauri()) {
    if (!(await hasSecretKey(PROVIDER))) {
      throw new Error(
        "Visualize with OpenAI needs an OpenAI API key. Open Settings → AI & Models.",
      );
    }
    const dataUrl = await proxyImageGenerate(PROVIDER, imageModel, prompt);
    return { kind: "image", urlOrPath: dataUrl, mime: "image/png" };
  }

  const apiKey = await getSecretKey(PROVIDER);
  if (!apiKey) {
    throw new Error(
      "Visualize with OpenAI needs an OpenAI API key. Open Settings → AI & Models.",
    );
  }

  const res = await fetch(`${OPENAI_BASE}/images/generations`, {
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
      size: "1024x1024",
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `OpenAI image failed: HTTP ${res.status}${detail ? ` — ${detail.slice(0, 240)}` : ""}`,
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
    // Convert remote URL → data: so History/editor never load arbitrary https src.
    const { fetchImageAsDataUrl } = await import(
      "@/domain/security/fetchImageAsDataUrl"
    );
    const dataUrl = await fetchImageAsDataUrl(first.url);
    return { kind: "image", urlOrPath: dataUrl, mime: "image/png" };
  }
  throw new Error("OpenAI Images returned no image data");
}
