/**
 * Series file IO helpers (download / parse / store apply with confirm).
 * Keeps secrets out; never overwrites series without explicit confirm.
 */

import {
  applySeriesImport,
  buildSeriesExportPayload,
  findSeriesCollision,
  parseSeriesExport,
  serializeSeriesExport,
  seriesCollisionConfirmCopy,
  suggestedSeriesExportFilename,
  type SeriesExportPayload,
} from "@/domain/series/exportImport";
import { requestConfirm } from "@/stores/confirmStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";

function downloadJson(filename: string, text: string): void {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function memberNamesFor(seriesId: string): Record<string, string> {
  const series = useSeriesStore.getState().seriesById[seriesId];
  if (!series) return {};
  const projects = useProjectStore.getState().projects;
  const names: Record<string, string> = {};
  for (const pid of series.memberProjectIds) {
    const p = projects.find((x) => x.id === pid);
    if (p) names[pid] = p.name;
  }
  return names;
}

/** Export one series as JSON download. Returns filename. */
export function exportSeriesToFile(seriesId: string): string {
  const series = useSeriesStore.getState().seriesById[seriesId];
  if (!series) {
    throw new Error("Series not found.");
  }
  const payload = buildSeriesExportPayload(series, memberNamesFor(seriesId));
  const json = serializeSeriesExport(payload);
  const filename = suggestedSeriesExportFilename(series.name);
  downloadJson(filename, json);
  return filename;
}

export type SeriesImportResult =
  | { status: "created"; seriesId: string; name: string }
  | { status: "replaced"; seriesId: string; name: string }
  | { status: "cancelled" };

/**
 * Import series JSON. Non-destructive: create when free; on collision,
 * asks confirm before replace. Never writes API keys or manuscripts.
 */
export async function importSeriesFromJson(
  json: string,
): Promise<SeriesImportResult> {
  const payload = parseSeriesExport(json);
  return importSeriesPayload(payload);
}

export async function importSeriesFromFile(
  file: File,
): Promise<SeriesImportResult> {
  const text = await file.text();
  return importSeriesFromJson(text);
}

export async function importSeriesPayload(
  payload: SeriesExportPayload,
): Promise<SeriesImportResult> {
  const store = useSeriesStore.getState();
  const incoming = payload.series;
  const collision = findSeriesCollision(incoming, store.seriesById);

  if (!collision) {
    const next = applySeriesImport(
      {
        seriesById: store.seriesById,
        projectToSeriesId: store.projectToSeriesId,
      },
      incoming,
      { mode: "create" },
    );
    useSeriesStore.setState({
      seriesById: next.seriesById,
      projectToSeriesId: next.projectToSeriesId,
    });
    return {
      status: "created",
      seriesId: incoming.id,
      name: incoming.name,
    };
  }

  const copy = seriesCollisionConfirmCopy(collision);
  const ok = await requestConfirm({
    title: copy.title,
    description: copy.description,
    confirmLabel: copy.confirmLabel,
    mode: "generic",
  });
  if (!ok) return { status: "cancelled" };

  const alsoRemoveIds =
    collision.reason === "both" && collision.byName
      ? [collision.byName.id]
      : undefined;

  const next = applySeriesImport(
    {
      seriesById: store.seriesById,
      projectToSeriesId: store.projectToSeriesId,
    },
    incoming,
    {
      mode: "replace",
      targetId: collision.conflicting.id,
      alsoRemoveIds,
    },
  );
  useSeriesStore.setState({
    seriesById: next.seriesById,
    projectToSeriesId: next.projectToSeriesId,
  });
  return {
    status: "replaced",
    seriesId: collision.conflicting.id,
    name: incoming.name,
  };
}

export function seriesImportSuccessMessage(result: SeriesImportResult): string {
  if (result.status === "cancelled") return "Series import cancelled.";
  if (result.status === "created") {
    return `Imported series “${result.name}”.`;
  }
  return `Replaced series “${result.name}”.`;
}
