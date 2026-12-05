import type { ProjectAnalyzeProposal } from "@/domain/analyze/types";

/**
 * Non-reactive stash for the completed Analyze proposal.
 * Kept off Zustand until openReview() so completion does not notify
 * AnalyzePanel / closed modal subscribers (React #185 on WebKitGTK).
 * Also mirrored to sessionStorage per project so restart mid-review can recover.
 */

const STORAGE_PREFIX = "dreamcatcher.analyze.pending.";

let pending: ProjectAnalyzeProposal | null = null;
let pendingProjectId: string | null = null;

function storageKey(projectId: string): string {
  return STORAGE_PREFIX + projectId;
}

export function setPendingProposal(
  proposal: ProjectAnalyzeProposal,
  projectId?: string | null,
): void {
  pending = proposal;
  pendingProjectId = projectId ?? pendingProjectId;
  if (pendingProjectId && typeof sessionStorage !== "undefined") {
    try {
      sessionStorage.setItem(
        storageKey(pendingProjectId),
        JSON.stringify(proposal),
      );
    } catch {
      // quota / private mode — in-memory only
    }
  }
}

export function takePendingProposal(): ProjectAnalyzeProposal | null {
  const p = pending;
  pending = null;
  if (pendingProjectId && typeof sessionStorage !== "undefined") {
    try {
      sessionStorage.removeItem(storageKey(pendingProjectId));
    } catch {
      /* ignore */
    }
  }
  pendingProjectId = null;
  return p;
}

export function clearPendingProposal(): void {
  pending = null;
  if (pendingProjectId && typeof sessionStorage !== "undefined") {
    try {
      sessionStorage.removeItem(storageKey(pendingProjectId));
    } catch {
      /* ignore */
    }
  }
  pendingProjectId = null;
}

export function peekPendingProposal(): ProjectAnalyzeProposal | null {
  return pending;
}

/** Restore from sessionStorage when in-memory is empty (page reload). */
export function loadPendingProposalFromStorage(
  projectId: string | null,
): ProjectAnalyzeProposal | null {
  if (pending) return pending;
  if (!projectId || typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(storageKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProjectAnalyzeProposal;
    if (!parsed?.rows || !Array.isArray(parsed.rows)) return null;
    pending = parsed;
    pendingProjectId = projectId;
    return parsed;
  } catch {
    return null;
  }
}
