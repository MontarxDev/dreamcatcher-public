/**
 * Split OpenAI-compat / Grok model IDs into chat vs image lists.
 */
export function isImageModelId(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    lower.includes("imagine") ||
    lower.includes("dall-e") ||
    lower.includes("dalle") ||
    lower.includes("gpt-image") ||
    lower.includes("flux") ||
    /(^|[-_.])image([-_.]|$)/.test(lower) ||
    lower.endsWith("-image") ||
    lower.includes("image-quality") ||
    lower.includes("image-pro")
  );
}

export function partitionModels(ids: string[]): {
  chat: string[];
  image: string[];
} {
  const chat: string[] = [];
  const image: string[] = [];
  for (const id of ids) {
    if (isImageModelId(id)) image.push(id);
    else chat.push(id);
  }
  return { chat, image };
}
