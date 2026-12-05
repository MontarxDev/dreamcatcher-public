export type ManuscriptFormat =
  | "txt"
  | "md"
  | "docx"
  | "pdf"
  | "rtf"
  | "odt"
  | "doc"
  | "projectzip"
  | "json"
  | "unknown";

export type ManuscriptChapter = {
  title: string;
  html: string;
};

export type ImportResultKind = "projectzip" | "manuscript";

export type ManuscriptImportResult = {
  kind: "manuscript";
  projectName: string;
  chapterCount: number;
  /** True when unclear heuristic split was upgraded via cheap AI chaptering. */
  usedAiSplit?: boolean;
  splitConfidence?: "clear" | "unclear";
  /** True when post-import Analyze ran (AI available + autoAnalyzeBible). */
  analyzeRan?: boolean;
  /** Story Bible proposal rows successfully applied after import. */
  bibleEntriesApplied?: number;
  /** Writing-style toneSuggestion rows successfully applied after import. */
  styleEntriesApplied?: number;
  /** Match My Style profile was measured from the imported chapters (local, no AI). */
  styleProfileBuilt?: boolean;
  /** True when the post-import cloud Analyze was offered and the user said "Not now". */
  analyzeDeclined?: boolean;
  /** Analyze/apply failure or cancel — import still succeeded. */
  analyzeError?: string;
};

export type ProjectZipImportResult = {
  kind: "projectzip";
  projectName: string;
};

export type AnyImportResult = ManuscriptImportResult | ProjectZipImportResult;
