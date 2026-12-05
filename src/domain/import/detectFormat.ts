import type { ManuscriptFormat } from "@/domain/import/types";

/** Detect import format from filename + optional MIME. */
export function detectFormat(filename: string, mime = ""): ManuscriptFormat {
  const name = filename.trim().toLowerCase();
  const m = mime.toLowerCase();

  if (name.endsWith(".docx")) return "docx";
  if (name.endsWith(".doc")) return "doc";
  if (name.endsWith(".pdf") || m === "application/pdf") return "pdf";
  if (name.endsWith(".rtf") || m === "application/rtf" || m === "text/rtf") {
    return "rtf";
  }
  if (name.endsWith(".odt") || m === "application/vnd.oasis.opendocument.text") {
    return "odt";
  }
  if (
    name.endsWith(".md") ||
    name.endsWith(".markdown") ||
    m === "text/markdown"
  ) {
    return "md";
  }
  if (name.endsWith(".txt") || m.startsWith("text/plain")) return "txt";
  if (name.endsWith(".json") || m === "application/json") return "json";
  if (
    name.endsWith(".zip") ||
    m === "application/zip" ||
    m === "application/x-zip-compressed"
  ) {
    // Ambiguous: treat as a project archive; the importer validates the payload.
    return "projectzip";
  }
  if (
    m ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (m === "application/msword") return "doc";

  return "unknown";
}

export function isProjectZipFormat(fmt: ManuscriptFormat): boolean {
  return fmt === "projectzip" || fmt === "json";
}

export function isManuscriptFormat(fmt: ManuscriptFormat): boolean {
  return (
    fmt === "txt" ||
    fmt === "md" ||
    fmt === "docx" ||
    fmt === "pdf" ||
    fmt === "rtf" ||
    fmt === "odt"
  );
}

export function projectNameFromFilename(filename: string): string {
  const base = filename.replace(/^.*[/\\]/, "").replace(/\.[^.]+$/, "");
  const cleaned = base.replace(/[_]+/g, " ").trim();
  return cleaned || "Imported manuscript";
}
