import { detectFormat, isManuscriptFormat, isProjectZipFormat } from "@/domain/import/detectFormat";
import {
  importManuscriptFile,
  type ImportManuscriptOptions,
} from "@/domain/import/importManuscript";
import type { AnyImportResult } from "@/domain/import/types";
import { importProjectZipFile } from "@/domain/export/exportImport";
import { backupBeforeRisky } from "@/domain/backup/client";

export { IMPORT_FILE_ACCEPT } from "@/domain/import/accept";

export type ImportAnyFileOptions = ImportManuscriptOptions;

/**
 * Route a picked file to project-archive import or manuscript import.
 */
export async function importAnyFile(
  file: File,
  options: ImportAnyFileOptions = {},
): Promise<AnyImportResult> {
  await backupBeforeRisky("import");
  const fmt = detectFormat(file.name, file.type);

  if (fmt === "doc") {
    throw new Error(
      "Legacy .doc files aren’t supported. Open the file in Word or LibreOffice, Save as .docx, then import again.",
    );
  }

  if (isProjectZipFormat(fmt)) {
    const payload = await importProjectZipFile(file);
    return {
      kind: "projectzip",
      projectName: payload.project.name,
    };
  }

  if (isManuscriptFormat(fmt)) {
    return importManuscriptFile(file, options);
  }

  throw new Error(
    `Unsupported file type “${file.name}”. Use a project .zip, or .txt, .md, .docx, .pdf, .rtf, or .odt.`,
  );
}

export function importSuccessMessage(result: AnyImportResult): string {
  if (result.kind === "manuscript") {
    const n = result.chapterCount;
    const chap = n === 1 ? "1 chapter" : `${n} chapters`;
    const ai = result.usedAiSplit ? " via AI chapter split" : "";
    let msg = `Imported “${result.projectName}” (${chap}${ai})`;
    const bibleApplied = result.bibleEntriesApplied ?? 0;
    const styleApplied = result.styleEntriesApplied ?? 0;
    if (
      result.analyzeRan &&
      !result.analyzeError &&
      (bibleApplied > 0 || styleApplied > 0)
    ) {
      const parts: string[] = [];
      if (bibleApplied > 0) {
        parts.push(
          bibleApplied === 1
            ? "1 Story Bible entry"
            : `${bibleApplied} Story Bible entries`,
        );
      }
      if (styleApplied > 0) {
        parts.push(
          styleApplied === 1
            ? "1 writing-style tone"
            : `${styleApplied} writing-style tones`,
        );
      } else if (bibleApplied > 0) {
        // styleSample (if any) is counted in bible rows; still mention style when bible applied
        parts.push("writing style");
      }
      msg += `. Applied ${parts.join(" + ")} from Analyze`;
    } else if (result.analyzeDeclined) {
      msg += ". No cloud AI was used";
    } else if (result.analyzeError) {
      msg += `. Analyze incomplete — Story Bible & writing style may be partial`;
    }
    return msg;
  }
  return `Imported “${result.projectName}”`;
}

/** Whether Homepage should offer the manual “Analyze Story” CTA after import. */
export function importShouldOfferAnalyzeCta(result: AnyImportResult): boolean {
  if (result.kind !== "manuscript") return false;
  // Offline / skipped Analyze — keep CTA. Successful auto-apply — drop it.
  if (!result.analyzeRan) return true;
  if (result.analyzeError) return true; // soft: allow retry
  return false;
}
