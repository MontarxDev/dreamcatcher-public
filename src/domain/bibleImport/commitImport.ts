import { backupBeforeRisky } from "@/domain/backup/client";
import { applyBibleImport } from "@/domain/bibleImport/applyImport";
import type { ImportPreviewRow, ImportSummary } from "@/domain/bibleImport/types";
import { useBibleStore } from "@/stores/bibleStore";

/**
 * Snapshot the project, remember the Bible for one Undo, then apply the
 * checked rows. Backup failures are logged inside backupBeforeRisky and do
 * not block the import.
 */
export async function commitBibleImport(rows: ImportPreviewRow[]): Promise<ImportSummary> {
  await backupBeforeRisky("import");
  const store = useBibleStore.getState();
  store.pushBibleUndo("Import Story Bible entries");
  const { data, summary } = applyBibleImport(store.data, rows);
  store.setData(data);
  return summary;
}
