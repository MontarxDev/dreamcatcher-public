export type ImportEntryType = "character" | "place" | "item" | "lore";

export type ParsedEntry = {
  type: ImportEntryType;
  name: string;
  /** Field label → text. Keys are the Bible field names, not the raw labels. */
  fields: Record<string, string>;
  /** Field keys the local model inferred. The preview marks these for review. */
  inferred?: string[];
  sourceFile: string;
};

export type ImportAction = "add" | "merge" | "skip" | "keep-both";

export type ImportPreviewRow = {
  id: string;
  include: boolean;
  entry: ParsedEntry;
  /** Existing Bible card id, or `batch:<row id>` for a duplicate inside this import. */
  duplicateId?: string;
  duplicateName?: string;
  action: ImportAction;
};

export type ImportSummary = {
  added: number;
  merged: number;
  skipped: number;
};
