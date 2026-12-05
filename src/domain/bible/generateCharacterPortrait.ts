import { callAI } from "@/ai/router";
import { VisualizeNeedsGrokError } from "@/ai/types";

/**
 * Generate a character portrait image; returns a data URL (or remote URL).
 * Does not touch Story Bible appearance fields — caller supplies the prompt.
 */
export async function generateCharacterPortrait(
  userPrompt: string,
  signal?: AbortSignal,
): Promise<string> {
  const prompt = userPrompt.trim();
  if (!prompt) {
    throw new Error("Enter a portrait prompt or fill in Appearance first.");
  }

  try {
    const result = await callAI({
      tool: "visualize",
      prompt,
      options: {
        signal,
        visualizeKind: "portrait",
      },
    });
    if (result.kind !== "image" || !result.urlOrPath) {
      throw new Error("Image generation returned no image");
    }
    return result.urlOrPath;
  } catch (err) {
    if (err instanceof VisualizeNeedsGrokError) throw err;
    throw err instanceof Error ? err : new Error("Portrait generation failed");
  }
}
