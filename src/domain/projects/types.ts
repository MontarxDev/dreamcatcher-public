export type Project = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  wordCount: number;
  thumbnailPath?: string | null;
  deletedAt?: string | null;
};

export type DocumentNode = {
  id: string;
  projectId: string;
  parentId?: string | null;
  title: string;
  kind: "folder" | "document" | string;
  body: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  /**
   * When true, document body is never injected into AI context
   * (Analyze corpus, multi-doc lookback, Chat recent, continuity).
   */
  excludeFromAi?: boolean;
};

export type SaveStatus = "saved" | "saving" | "dirty" | "error";
