/**
 * Pure helpers for Chat Story Bible injection.
 * Slim-by-default; format cache + thread hash for metrics (always inject full block).
 */

/** Cap for slim Chat Bible (words). */
export const CHAT_SLIM_MAX_WORDS = 900;
/** Cap for optional full Chat Bible (words). */
export const CHAT_FULL_MAX_WORDS = 1500;

/** Stable short hash for bible block / format key (FNV-1a 32-bit). */
export function contentHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

export type ChatBibleFormatOpts = {
  fullBible?: boolean;
};

/** Format options for formatForPrompt / bible store. */
export function chatBibleFormatOptions(opts?: ChatBibleFormatOpts): {
  mode: "full" | "slim";
  maxWords: number;
} {
  if (opts?.fullBible) {
    return { mode: "full", maxWords: CHAT_FULL_MAX_WORDS };
  }
  return { mode: "slim", maxWords: CHAT_SLIM_MAX_WORDS };
}

export type ResolveChatBibleBlockInput = {
  enabled: boolean;
  /** Preformatted Story Bible text (caller formats via store). */
  formattedBlock: string;
  /** Content hash of the formatted block (or of format key + data). */
  blockHash: string;
  /** Last hash we already sent in this thread (empty if first turn). */
  previousThreadHash?: string | null;
  /** Whether the thread already has prior user/assistant messages. */
  hasPriorTurns: boolean;
};

export type ResolveChatBibleBlockResult = {
  /** Text to put under the system Story Bible section. */
  systemBibleSection: string;
  /** Hash to remember for the next turn (metrics / cache key; never used to elide). */
  nextThreadHash: string | null;
  /**
   * Always false when injecting: full bible is sent every turn.
   * Kept for API stability / metrics callers.
   */
  reused: boolean;
};

/**
 * Build the Story Bible system section for Chat.
 * Always injects the full formatted block when enabled (no "unchanged" pointer).
 * `blockHash` still becomes `nextThreadHash` for metrics / thread tracking.
 */
export function resolveChatBibleBlock(
  input: ResolveChatBibleBlockInput,
): ResolveChatBibleBlockResult {
  if (!input.enabled || !input.formattedBlock.trim()) {
    return {
      systemBibleSection: "Story Bible: (off or empty)",
      nextThreadHash: null,
      reused: false,
    };
  }

  // Always full inject — hash is tracked for metrics only, never used to elide.
  return {
    systemBibleSection: `Story Bible:\n${input.formattedBlock}`,
    nextThreadHash: input.blockHash,
    reused: false,
  };
}

/** Module-level format cache: avoid re-serializing identical bible payloads. */
let formatCacheKey = "";
let formatCacheBlock = "";

export function getCachedFormattedBible(
  cacheKey: string,
  format: () => string,
): string {
  if (cacheKey && cacheKey === formatCacheKey && formatCacheBlock) {
    return formatCacheBlock;
  }
  const block = format();
  formatCacheKey = cacheKey;
  formatCacheBlock = block;
  return block;
}

/** Per-thread last bible hash (not persisted). */
const threadBibleHashes = new Map<string, string>();

export function getThreadBibleHash(threadId: string): string | null {
  return threadBibleHashes.get(threadId) ?? null;
}

export function setThreadBibleHash(
  threadId: string,
  hash: string | null,
): void {
  if (!hash) {
    threadBibleHashes.delete(threadId);
    return;
  }
  threadBibleHashes.set(threadId, hash);
}

/** Test helper: clear module caches. */
export function resetChatBibleCachesForTests(): void {
  formatCacheKey = "";
  formatCacheBlock = "";
  threadBibleHashes.clear();
}

/**
 * Text the Chat Story Bible mention-gate sees (factions etc. named here are
 * included): the user's question plus the recent editor prose.
 */
export function chatBibleContextText(userText: string, recent: string): string {
  return [userText.trim(), recent.trim()].filter(Boolean).join("\n");
}
