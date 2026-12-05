import { invoke } from "@tauri-apps/api/core";

/** In-memory fallback for browser/Vite (never written to SQLite or exports). */
const memoryKeys = new Map<string, string>();

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function setSecretKey(
  provider: string,
  value: string,
): Promise<void> {
  const id = provider.trim();
  const trimmed = value.trim();
  if (!isTauri()) {
    if (!trimmed) memoryKeys.delete(id);
    else memoryKeys.set(id, trimmed);
    return;
  }
  await invoke("secrets_set_key", { provider: id, value: trimmed });
}

/**
 * Browser/Vite dev fallback only. In the Tauri desktop app, API keys never reach the
 * WebView — the `secrets_get_key` IPC command has been removed. Cloud AI calls must go
 * through the Rust-side AI proxy commands instead of reading the key into the frontend.
 */
export async function getSecretKey(
  provider: string,
): Promise<string | null> {
  const id = provider.trim();
  if (!isTauri()) {
    return memoryKeys.get(id) ?? null;
  }
  throw new Error(
    "getSecretKey is unavailable in the desktop app — use the AI proxy commands instead of reading keys into the frontend.",
  );
}

export async function hasSecretKey(provider: string): Promise<boolean> {
  const id = provider.trim();
  if (!isTauri()) {
    return Boolean(memoryKeys.get(id));
  }
  return invoke<boolean>("secrets_has_key", { provider: id });
}

export async function clearAllSecrets(): Promise<void> {
  if (!isTauri()) {
    memoryKeys.clear();
    return;
  }
  await invoke("secrets_clear_all");
}

export async function listSecretProviders(): Promise<string[]> {
  if (!isTauri()) {
    return [...memoryKeys.keys()].filter((k) => memoryKeys.get(k));
  }
  return invoke<string[]>("secrets_list_providers");
}
