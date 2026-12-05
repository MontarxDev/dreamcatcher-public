import { normalizeOllamaModelName } from "@/domain/ollama/modelCatalog";

export const PREFERRED_OLLAMA_MODEL = "gemma4:12b";

export function ollamaModelInstalled(installed: readonly string[], wanted: string): boolean {
  const target = normalizeOllamaModelName(wanted);
  if (!target) return false;
  return installed.some((name) => {
    const n = normalizeOllamaModelName(name);
    return n === target || n.startsWith(`${target}:`) || target.startsWith(`${n}:`);
  });
}

/**
 * Keep the saved model when it is installed. Otherwise prefer gemma4:12b,
 * then whatever is installed. Never invent a model that is not in the list.
 */
export function preferInstalledOllamaModel(
  installed: readonly string[],
  current: string,
): string {
  if (installed.length === 0) return current.trim();
  if (ollamaModelInstalled(installed, current)) {
    return normalizeOllamaModelName(current);
  }
  if (ollamaModelInstalled(installed, PREFERRED_OLLAMA_MODEL)) {
    return PREFERRED_OLLAMA_MODEL;
  }
  return normalizeOllamaModelName(installed[0] ?? "");
}
