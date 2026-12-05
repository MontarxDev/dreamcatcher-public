import { useAnalyzeStore } from "@/stores/analyzeStore";
import { toast } from "@/stores/toastStore";

/**
 * Import a picked file (manuscript or project .zip) and report the real outcome
 * in a toast, with the Analyze Story follow-up the other import entry points
 * offer. Nothing is applied to the Story Bible here.
 */
export async function importFileWithToasts(file: File): Promise<boolean> {
  const id = `import-${Date.now()}`;
  toast(`Importing “${file.name}”…`, "info", { ttlMs: 60000, id });
  try {
    const { importAnyFile, importSuccessMessage } = await import("@/domain/import/importAnyFile");
    const result = await importAnyFile(file);
    toast(importSuccessMessage(result), "success", {
      id,
      ttlMs: 9000,
      action: {
        label: "Analyze Story",
        onClick: () => useAnalyzeStore.getState().openPanel({ scope: "project" }),
      },
    });
    return true;
  } catch (err) {
    toast(err instanceof Error ? err.message : "Import failed", "error", { id });
    return false;
  }
}
