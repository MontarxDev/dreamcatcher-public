import { create } from "zustand";

/** Chapter versions (snapshots) viewer: which chapter, which snapshot selected. */
type VersionsState = {
  documentId: string | null;
  snapshotId: string | null;
  open: (documentId: string, snapshotId?: string | null) => void;
  select: (snapshotId: string) => void;
  close: () => void;
};

export const useVersionsStore = create<VersionsState>((set) => ({
  documentId: null,
  snapshotId: null,
  open: (documentId, snapshotId = null) => set({ documentId, snapshotId }),
  select: (snapshotId) => set({ snapshotId }),
  close: () => set({ documentId: null, snapshotId: null }),
}));
