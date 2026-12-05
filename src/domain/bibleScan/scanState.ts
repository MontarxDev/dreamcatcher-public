import { invoke } from "@tauri-apps/api/core";
import {
  SCAN_STATUSES,
  type ScanChunkRow,
  type ScanLedger,
  type ScanPrefs,
} from "@/domain/bibleScan/types";

/**
 * Persistence for the background Bible sync. Desktop: SQLite V5 via Tauri
 * commands. Browser dev path / vitest: in-memory with the same semantics.
 */
export type ScanStateAdapter = {
  load(projectId: string): Promise<ScanChunkRow[]>;
  /** Insert or replace by (documentId, chunkHash). */
  upsert(rows: ScanChunkRow[]): Promise<void>;
  /** Delete this document's rows whose hash is not kept; returns the count. */
  prune(documentId: string, keepHashes: string[]): Promise<number>;
  /** Re-check all: forget the project's AI checks (sketches kept). */
  clearAi(projectId: string): Promise<number>;
  ledgerGet(projectId: string, day: string): Promise<ScanLedger>;
  ledgerAdd(delta: ScanLedger): Promise<ScanLedger>;
  prefsGet(projectId: string): Promise<ScanPrefs>;
  prefsSet(projectId: string, prefs: ScanPrefs): Promise<void>;
};

const DEFAULT_PREFS: ScanPrefs = { paused: false };

function parsePrefs(raw: string | null | undefined): ScanPrefs {
  if (!raw) return { ...DEFAULT_PREFS };
  try {
    const o = JSON.parse(raw) as Partial<ScanPrefs>;
    return o.aiHold === true ? { paused: o.paused === true, aiHold: true } : { paused: o.paused === true };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function validate(rows: ScanChunkRow[]): void {
  for (const r of rows) {
    if (!(SCAN_STATUSES as readonly string[]).includes(r.status)) {
      throw new Error(`invalid argument: scan status ${r.status}`);
    }
    if (!r.chunkHash.trim()) throw new Error("invalid argument: empty chunk hash");
  }
}

const zeroLedger = (projectId: string, day: string): ScanLedger => ({
  projectId,
  day,
  aiCalls: 0,
  estInTokens: 0,
  estOutTokens: 0,
  autoCreates: 0,
});

export type MemoryScanState = ScanStateAdapter & {
  /** Hard delete of a project (browser): drop its rows, ledger, prefs. */
  forgetProject(projectId: string): void;
};

export function createMemoryScanState(): MemoryScanState {
  const rows = new Map<string, ScanChunkRow>();
  const ledgers = new Map<string, ScanLedger>();
  const prefs = new Map<string, string>();
  const key = (docId: string, hash: string) => `${docId}\u0000${hash}`;
  return {
    async load(projectId) {
      return [...rows.values()]
        .filter((r) => r.projectId === projectId)
        .map((r) => ({ ...r }))
        .sort((a, b) => a.documentId.localeCompare(b.documentId) || a.ordinal - b.ordinal);
    },
    async upsert(input) {
      validate(input);
      for (const r of input) rows.set(key(r.documentId, r.chunkHash), { ...r });
    },
    async prune(documentId, keepHashes) {
      const keep = new Set(keepHashes);
      let n = 0;
      for (const [k, r] of [...rows]) {
        if (r.documentId === documentId && !keep.has(r.chunkHash)) {
          rows.delete(k);
          n += 1;
        }
      }
      return n;
    },
    async clearAi(projectId) {
      let n = 0;
      for (const [k, r] of rows) {
        if (r.projectId !== projectId) continue;
        rows.set(k, {
          ...r,
          aiAt: null,
          aiModel: null,
          status: "pending",
          reason: "recheck",
          failCount: 0,
          nextRetryAt: null,
        });
        n += 1;
      }
      return n;
    },
    async ledgerGet(projectId, day) {
      return { ...(ledgers.get(`${projectId}|${day}`) ?? zeroLedger(projectId, day)) };
    },
    async ledgerAdd(delta) {
      if (!delta.day.trim()) throw new Error("invalid argument: empty ledger day");
      const k = `${delta.projectId}|${delta.day}`;
      const cur = ledgers.get(k) ?? zeroLedger(delta.projectId, delta.day);
      const next: ScanLedger = {
        ...cur,
        aiCalls: cur.aiCalls + Math.max(0, delta.aiCalls),
        estInTokens: cur.estInTokens + Math.max(0, delta.estInTokens),
        estOutTokens: cur.estOutTokens + Math.max(0, delta.estOutTokens),
        autoCreates: cur.autoCreates + Math.max(0, delta.autoCreates),
      };
      ledgers.set(k, next);
      return { ...next };
    },
    async prefsGet(projectId) {
      return parsePrefs(prefs.get(projectId));
    },
    async prefsSet(projectId, p) {
      prefs.set(projectId, JSON.stringify(p.aiHold === true ? { paused: p.paused === true, aiHold: true } : { paused: p.paused === true }));
    },
    forgetProject(projectId) {
      for (const [k, r] of [...rows]) if (r.projectId === projectId) rows.delete(k);
      for (const k of [...ledgers.keys()]) if (k.startsWith(`${projectId}|`)) ledgers.delete(k);
      prefs.delete(projectId);
    },
  };
}

export function createTauriScanState(): ScanStateAdapter {
  return {
    load: (projectId) => invoke<ScanChunkRow[]>("bible_scan_load", { projectId }),
    upsert: async (rows) => {
      validate(rows);
      await invoke("bible_scan_upsert", { rows });
    },
    prune: (documentId, keepHashes) =>
      invoke<number>("bible_scan_prune", { documentId, keepHashes }),
    clearAi: (projectId) => invoke<number>("bible_scan_clear_ai", { projectId }),
    ledgerGet: (projectId, day) => invoke<ScanLedger>("bible_scan_ledger_get", { projectId, day }),
    ledgerAdd: (delta) => invoke<ScanLedger>("bible_scan_ledger_add", { delta }),
    prefsGet: async (projectId) =>
      parsePrefs(await invoke<string | null>("bible_scan_prefs_get", { projectId })),
    prefsSet: async (projectId, p) => {
      await invoke("bible_scan_prefs_set", {
        projectId,
        prefsJson: JSON.stringify(p.aiHold === true ? { paused: p.paused === true, aiHold: true } : { paused: p.paused === true }),
      });
    },
  };
}

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

let adapter: ScanStateAdapter | null = null;

/** The runtime's scan-state store (SQLite on desktop, memory in the browser). */
export function scanStateApi(): ScanStateAdapter {
  if (!adapter) adapter = isTauri() ? createTauriScanState() : createMemoryScanState();
  return adapter;
}

/** Tests: swap in a fresh adapter (or reset to the runtime default with null). */
export function __setScanStateForTests(next: ScanStateAdapter | null): void {
  adapter = next;
}
