import { chunkChapterCached as chunkChapter } from "@/domain/bibleScan/chunkChapter";
import type { ScanChunk, ScanChunkRow, ScanStatus } from "@/domain/bibleScan/types";
import { isExcludedFromAi } from "@/domain/projects/excludeFromAi";

export type PlanDoc = {
  id: string;
  title: string;
  kind: string;
  body?: string;
  parentId?: string | null;
  sortOrder: number;
  deletedAt?: string | null;
  excludeFromAi?: boolean;
};

export type WorkItem = {
  docId: string;
  title: string;
  chunk: ScanChunk;
  /** 1-based part number and part count of the chapter. */
  part: number;
  parts: number;
  row: ScanChunkRow | null;
  /**
   * `new`: never checked (or reset) — local check, AI if the gate says unclear.
   * `retry_ai`: names checked locally; the AI still owes a check.
   */
  kind: "new" | "retry_ai";
  editedThisSession: boolean;
};

export type ChapterScanKind =
  | "hidden"
  | "empty"
  | "waiting_edit"
  | "waiting"
  | "failed"
  | "local"
  | "ai"
  | "ai_not_needed";

export type ChapterScanSummary = {
  docId: string;
  title: string;
  kind: ChapterScanKind;
  parts: number;
  /** Latest AI check (ISO) and its model, when any part was AI-checked. */
  aiAt?: string | null;
  aiModel?: string | null;
  /** Why the AI has not checked (local parts). */
  reason?: string | null;
  /** Earliest retry (failed parts). */
  retryAt?: string | null;
  /** Parts already up to date (AI-checked or no AI needed). */
  partsDone?: number;
};

export type ScanCounts = {
  chapters: number;
  hidden: number;
  empty: number;
  upToDate: number;
  localOnly: number;
  waiting: number;
  failed: number;
  /** Parts that still owe an AI check (local / failed / new). */
  aiOwedParts: number;
};

export type ScanPlan = {
  items: WorkItem[];
  /** Rows to write before running (new parts inherit the AI sketch of their slot). */
  upserts: ScanChunkRow[];
  /** Per changed chapter: hashes to keep (others are pruned). */
  prunes: { documentId: string; keep: string[] }[];
  chapters: ChapterScanSummary[];
  counts: ScanCounts;
};

/** Documents in manuscript order (depth-first by parent, then sort order). */
export function manuscriptOrder<T extends Pick<PlanDoc, "id" | "parentId" | "sortOrder">>(
  docs: T[],
): T[] {
  const byParent = new Map<string | null, T[]>();
  const ids = new Set(docs.map((d) => d.id));
  for (const d of docs) {
    const parent = d.parentId && ids.has(d.parentId) ? d.parentId : null;
    const list = byParent.get(parent) ?? [];
    list.push(d);
    byParent.set(parent, list);
  }
  for (const list of byParent.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
  const out: T[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null) => {
    for (const d of byParent.get(parent) ?? []) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      out.push(d);
      walk(d.id);
    }
  };
  walk(null);
  // Cycles / orphans: keep them, after the tree.
  for (const d of docs) if (!seen.has(d.id)) out.push(d);
  return out;
}

const UP_TO_DATE: ScanStatus[] = ["ai", "ai_not_needed"];

/**
 * Pure planner: which chapter parts need a check, in what order, plus the
 * per-chapter status the panel shows. Hidden-from-AI, deleted, folder and
 * empty documents are never planned (counted instead). Chapters in
 * `waitingDocIds` (being edited, pending quiet update, a sync in flight)
 * belong to the idle path for now.
 */
export function planScan(opts: {
  projectId: string;
  docs: PlanDoc[];
  rows: ScanChunkRow[];
  waitingDocIds?: Set<string>;
  editedDocIds?: Set<string>;
  now?: number;
}): ScanPlan {
  const now = opts.now ?? Date.now();
  const waiting = opts.waitingDocIds ?? new Set<string>();
  const edited = opts.editedDocIds ?? new Set<string>();
  const rowsByDoc = new Map<string, ScanChunkRow[]>();
  for (const r of opts.rows) {
    const list = rowsByDoc.get(r.documentId) ?? [];
    list.push(r);
    rowsByDoc.set(r.documentId, list);
  }
  const items: WorkItem[] = [];
  const upserts: ScanChunkRow[] = [];
  const prunes: ScanPlan["prunes"] = [];
  const chapters: ChapterScanSummary[] = [];
  const counts: ScanCounts = {
    chapters: 0,
    hidden: 0,
    empty: 0,
    upToDate: 0,
    localOnly: 0,
    waiting: 0,
    failed: 0,
    aiOwedParts: 0,
  };

  const docs = manuscriptOrder(opts.docs.filter((d) => d.kind === "document" && !d.deletedAt));
  for (const doc of docs) {
    counts.chapters += 1;
    const base = { docId: doc.id, title: doc.title };
    if (isExcludedFromAi(doc)) {
      counts.hidden += 1;
      chapters.push({ ...base, kind: "hidden", parts: 0 });
      continue;
    }
    const { chunks } = chunkChapter(doc.body ?? "");
    if (!chunks.length) {
      counts.empty += 1;
      chapters.push({ ...base, kind: "empty", parts: 0 });
      continue;
    }
    // Being edited / pending quiet update / sync in flight: the idle path's
    // for now. No reconcile either (no row churn while the text changes).
    if (waiting.has(doc.id)) {
      counts.waiting += 1;
      chapters.push({ ...base, kind: "waiting_edit", parts: chunks.length });
      continue;
    }
    const existing = rowsByDoc.get(doc.id) ?? [];
    const byHash = new Map(existing.map((r) => [r.chunkHash, r]));
    const hashes = chunks.map((c) => c.hash);
    const hashSet = new Set(hashes);

    // Reconcile: parts with a new hash get a pending row carrying the AI
    // sketch of the old part in the same slot; rows of gone text are pruned.
    const stale = existing.filter((r) => !hashSet.has(r.chunkHash));
    const rows: (ScanChunkRow | null)[] = chunks.map((c) => {
      const row = byHash.get(c.hash);
      if (row) {
        if (row.ordinal !== c.ordinal) {
          const moved = { ...row, ordinal: c.ordinal };
          upserts.push(moved);
          return moved;
        }
        return row;
      }
      const slot = stale.find((r) => r.ordinal === c.ordinal && r.sketch);
      const fresh: ScanChunkRow = {
        projectId: opts.projectId,
        documentId: doc.id,
        chunkHash: c.hash,
        ordinal: c.ordinal,
        words: c.words,
        localAt: null,
        aiAt: null,
        aiModel: null,
        status: "pending",
        reason: null,
        failCount: 0,
        nextRetryAt: null,
        sketch: slot?.sketch ?? null,
      };
      upserts.push(fresh);
      return fresh;
    });
    if (stale.length) prunes.push({ documentId: doc.id, keep: hashes });

    const statuses = rows.map((r) => r?.status ?? "pending");
    const aiRows = rows.filter((r): r is ScanChunkRow => Boolean(r?.aiAt));
    const latestAi = aiRows.sort((a, b) => (b.aiAt ?? "").localeCompare(a.aiAt ?? ""))[0];
    const owed = rows.filter((r) => !UP_TO_DATE.includes(r?.status ?? "pending")).length;
    counts.aiOwedParts += owed;

    chunks.forEach((chunk, i) => {
      const row = rows[i] ?? null;
      const status = row?.status ?? "pending";
      if (UP_TO_DATE.includes(status)) return;
      if (status === "failed" && row?.nextRetryAt && Date.parse(row.nextRetryAt) > now) return;
      items.push({
        docId: doc.id,
        title: doc.title,
        chunk,
        part: i + 1,
        parts: chunks.length,
        row,
        kind: status === "pending" ? "new" : "retry_ai",
        editedThisSession: edited.has(doc.id),
      });
    });

    let kind: ChapterScanKind;
    if (statuses.some((s) => s === "pending")) kind = "waiting";
    else if (statuses.some((s) => s === "failed")) kind = "failed";
    else if (statuses.some((s) => s === "local")) kind = "local";
    else if (statuses.some((s) => s === "ai")) kind = "ai";
    else kind = "ai_not_needed";
    const summary: ChapterScanSummary = {
      ...base,
      kind,
      parts: chunks.length,
      partsDone: chunks.length - owed,
      aiAt: latestAi?.aiAt ?? null,
      aiModel: latestAi?.aiModel ?? null,
    };
    if (kind === "local") {
      summary.reason = rows.find((r) => r?.status === "local")?.reason ?? null;
    }
    if (kind === "failed") {
      const failed = rows.filter((r): r is ScanChunkRow => r?.status === "failed");
      summary.reason = failed[0]?.reason ?? null;
      summary.retryAt =
        failed.map((r) => r.nextRetryAt).filter(Boolean).sort()[0] ?? null;
    }
    if (kind === "waiting") counts.waiting += 1;
    else if (kind === "failed") counts.failed += 1;
    else if (kind === "local") counts.localOnly += 1;
    else counts.upToDate += 1;
    chapters.push(summary);
  }

  // Edited this session first, then never-checked parts, then AI retries;
  // manuscript order inside each group (names are created from first use).
  const rank = (w: WorkItem) => (w.editedThisSession ? 0 : w.kind === "new" ? 1 : 2);
  const order = new Map(docs.map((d, i) => [d.id, i]));
  items.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (order.get(a.docId) ?? 0) - (order.get(b.docId) ?? 0) ||
      a.part - b.part,
  );
  return { items, upserts, prunes, chapters, counts };
}
