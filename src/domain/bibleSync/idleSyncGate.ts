/**
 * Heuristics-first cost gate for the quiet idle chapter sync (review I6).
 *
 * Before an idle AI call we require at least one of:
 *  (a) a harvested proper-name candidate in the capped tail that is not in
 *      the Bible, the Series Codex, or the user's dismissed review items; or
 *  (b) a meaningful change (>= IDLE_MIN_CHANGED_WORDS words, by a cheap word
 *      multiset diff) since the last synced tail — or, for a chapter not yet
 *      synced this session, since the first edit of the session.
 * Otherwise the idle run is skipped and nothing is recorded. The manual
 * "Update bible from this chapter" button never goes through this gate.
 * The synced snapshot is also persisted per document (idleSyncPersist) as a
 * hashed bucket sketch (no words stored), so a restart doesn't treat an
 * unchanged chapter as new; after a restart the diff is taken in bucket space
 * (collisions can only under-count a change). The session baseline stays in
 * memory.
 */
import { harvestNameEvidence } from "@/domain/bibleSync/harvestProperNames";
import { knownNamesWithSeries } from "@/domain/bibleSync/knownNames";
import { foldName } from "@/domain/bibleSync/names";
import type { StoryBibleData } from "@/domain/bible/types";
import {
  bucketizeWords,
  clearIdleSyncStorage,
  decodeSketch,
  encodeSketch,
  loadIdleDocState,
  saveIdleDocState,
} from "@/domain/bibleSync/idleSyncPersist";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";

export const IDLE_MIN_CHANGED_WORDS = 150;

export type WordMultiset = Map<string, number>;

export function wordMultiset(plain: string): WordMultiset {
  const m: WordMultiset = new Map();
  for (const raw of plain.toLowerCase().split(/\s+/)) {
    const w = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (!w) continue;
    m.set(w, (m.get(w) ?? 0) + 1);
  }
  return m;
}

/** max(words added, words removed) between two word multisets. */
export function changedWordCount(a: WordMultiset, b: WordMultiset): number {
  let added = 0;
  let removed = 0;
  for (const [w, nb] of b) {
    const na = a.get(w) ?? 0;
    if (nb > na) added += nb - na;
  }
  for (const [w, na] of a) {
    const nb = b.get(w) ?? 0;
    if (na > nb) removed += na - nb;
  }
  return Math.max(added, removed);
}

/**
 * Last synced capped tail per document: the exact word multiset when synced
 * this session, else the stored bucket sketch (`bucketed`).
 */
type Snapshot = { counts: WordMultiset; bucketed: boolean };
const syncedSnapshotByDocId = new Map<string, Snapshot>();
/** First-seen tail this session for docs never synced yet (gate baseline). */
const baselineByDocId = new Map<string, WordMultiset>();

export function rememberSyncedTail(
  docId: string,
  plainTail: string,
  projectId?: string | null,
): void {
  const words = wordMultiset(plainTail);
  syncedSnapshotByDocId.set(docId, { counts: words, bucketed: false });
  baselineByDocId.delete(docId);
  saveIdleDocState(docId, { sketch: encodeSketch(bucketizeWords(words)), projectId });
}

/** Synced snapshot from memory, else from storage (cached). */
function syncedSnapshot(docId: string): Snapshot | undefined {
  const mem = syncedSnapshotByDocId.get(docId);
  if (mem) return mem;
  const stored = loadIdleDocState(docId)?.sketch;
  if (typeof stored !== "string") return undefined;
  const counts = decodeSketch(stored);
  if (!counts) return undefined;
  const snap = { counts, bucketed: true };
  syncedSnapshotByDocId.set(docId, snap);
  return snap;
}

/** Record the session baseline for a doc that has no synced snapshot yet. */
export function noteIdleBaseline(docId: string, getPlainTail: () => string): void {
  if (syncedSnapshot(docId) || baselineByDocId.has(docId)) return;
  baselineByDocId.set(docId, wordMultiset(getPlainTail()));
}

/** Names the idle gate treats as known: Bible + Series Codex (always, like sync). */
export function idleKnownNames(
  data: Pick<StoryBibleData, "characters" | "world"> & Partial<Pick<StoryBibleData, "factions">>,
  projectId: string | null,
): Set<string> {
  return knownNamesWithSeries(data, projectId);
}

/** Folded name targets of the project's dismissed review items. */
export function dismissedNameTargets(projectId: string | null): Set<string> {
  const keys = useBibleSyncStore.getState().dismissedKeysFor(projectId);
  const out = new Set<string>();
  for (const k of keys) {
    const target = k.split("|")[1];
    if (target) out.add(target);
  }
  return out;
}

export type IdleGateDecision = {
  run: boolean;
  newNames: string[];
  changedWords: number | null;
};

/**
 * Decide whether an idle sync may call the AI for `plainTail` (the exact
 * capped tail chapter sync would send).
 */
export function idleSyncGate(opts: {
  docId: string;
  plainTail: string;
  data: Pick<StoryBibleData, "characters" | "world"> & Partial<Pick<StoryBibleData, "factions">>;
  projectId: string | null;
}): IdleGateDecision {
  const known = idleKnownNames(opts.data, opts.projectId);
  const dismissed = dismissedNameTargets(opts.projectId);
  const newNames = harvestNameEvidence(opts.plainTail, known, { skipFragments: true })
    // Same weak-evidence cut as chapter sync: one sentence-initial hit isn't a name.
    .filter((e) => !(e.total <= 1 && e.nonInitial === 0))
    .filter((e) => !dismissed.has(foldName(e.name)))
    .map((e) => e.name);
  const synced = syncedSnapshot(opts.docId);
  const baseline = baselineByDocId.get(opts.docId);
  const current = wordMultiset(opts.plainTail);
  const changedWords = synced
    ? changedWordCount(synced.counts, synced.bucketed ? bucketizeWords(current) : current)
    : baseline
      ? changedWordCount(baseline, current)
      : null;
  const run =
    newNames.length > 0 || changedWords === null || changedWords >= IDLE_MIN_CHANGED_WORDS;
  return { run, newNames, changedWords };
}

/** Test-only: forget in-memory snapshots (simulates a restart). */
export function __forgetIdleGateMemoryForTests(): void {
  syncedSnapshotByDocId.clear();
  baselineByDocId.clear();
}

export function __resetIdleSyncGateForTests(): void {
  syncedSnapshotByDocId.clear();
  baselineByDocId.clear();
  clearIdleSyncStorage();
}
