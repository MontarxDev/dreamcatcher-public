import { invoke } from "@tauri-apps/api/core";
import {
  assertNoSecrets,
  buildProjectZipPayload,
  decodeProjectZip,
  encodeProjectZip,
  remapImageIndex,
  suggestedExportFilename,
  type ProjectZipImageBundle,
} from "@/domain/export/buildProjectZip";
import { parseBibleData, type StoryBibleData } from "@/domain/bible/types";
import type { ProjectZipPayload } from "@/domain/export/types";
import { imageRepoApi } from "@/domain/images/imageRepo";
import { isActiveImage, parseDataUrl } from "@/domain/images/types";
import { projectsApi } from "@/domain/projects/api";
import { filterKnownStoryToolIds } from "@/domain/storyTools/builtin";
import { useBibleStore } from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDraftStore } from "@/stores/draftStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useImageRepoStore } from "@/stores/imageRepoStore";
import { useStoryToolsStore } from "@/stores/storyToolsStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import { openEditorWithHistory } from "@/lib/navigationHistory";
import { toast } from "@/stores/toastStore";
import { useWorldMapStore } from "@/stores/worldMapStore";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function downloadBytes(filename: string, bytes: Uint8Array): void {
  const blob = new Blob([bytes], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function collectImageBundle(
  projectId: string,
): Promise<ProjectZipImageBundle | undefined> {
  const index = await imageRepoApi.list(projectId);
  // Soft-deleted images must not leave the Recycling Bin via export.
  const active = index.images.filter(isActiveImage);
  if (active.length === 0) return undefined;
  const files = [];
  for (const img of active) {
    try {
      const dataUrl = await imageRepoApi.getDataUrl(projectId, img.id);
      const parsed = parseDataUrl(dataUrl);
      if (!parsed) continue;
      files.push({
        id: img.id,
        ext: img.ext || "png",
        base64: parsed.base64,
      });
    } catch {
      // skip missing blobs
    }
  }
  if (files.length === 0) return undefined;
  return {
    index: { projectId: index.projectId, images: active },
    files,
  };
}

/** Build archive for the active project. Returns saved path or download name. */
export async function exportActiveProjectZip(): Promise<string> {
  const projectState = useProjectStore.getState();
  const project = projectState.activeProject();
  if (!project) {
    throw new Error("Open a project before exporting.");
  }

  const bible = useBibleStore.getState();
  const history = useHistoryStore
    .getState()
    .cards.filter((c) => c.projectId === project.id || c.projectId == null);
  const canvas = useCanvasStore.getState().getCards(project.id);
  const storyTools = useStoryToolsStore.getState();

  // Optional stores — never block export when empty (P2-24).
  const draft = useDraftStore.getState().getDraft(project.id);
  const worldMap = useWorldMapStore.getState().getMap(project.id);
  const series = useSeriesStore.getState().getSeriesForProject(project.id);
  let seriesMembership = null as
    | {
        seriesId: string;
        seriesName: string;
        order: number;
      }
    | null;
  if (series) {
    const order = series.memberProjectIds.indexOf(project.id);
    seriesMembership = {
      seriesId: series.id,
      seriesName: series.name,
      order: order >= 0 ? order : series.memberProjectIds.length,
    };
  }

  const hasMapContent =
    (worldMap.nodes?.length ?? 0) > 0 ||
    (worldMap.edges?.length ?? 0) > 0 ||
    (worldMap.journeys?.length ?? 0) > 0 ||
    Boolean(worldMap.backgroundImageId);

  const payload = buildProjectZipPayload({
    project,
    documents: projectState.documents,
    storyBible: { enabled: bible.enabled, data: bible.data },
    history,
    canvas,
    storyTools: {
      favorites: storyTools.favorites,
      pinnedIds: storyTools.pinnedIds,
    },
    draft:
      draft.scenes.length > 0 || draft.extraInstructions?.trim()
        ? {
            scenes: draft.scenes,
            extraInstructions: draft.extraInstructions,
            proseMode: draft.proseMode,
          }
        : null,
    worldMap: hasMapContent ? worldMap : null,
    seriesMembership,
  });

  // Soft-warn prose-like false positives; hard secrets still throw in encode.
  const soft = assertNoSecrets(JSON.stringify(payload));
  if (soft.length > 0) {
    toast(
      `Export note: manuscript mentions secret-like words (${soft.slice(0, 3).join(", ")}). No real API keys detected — exporting anyway.`,
      "info",
      { ttlMs: 6000 },
    );
  }

  const images = await collectImageBundle(project.id);
  const bytes = encodeProjectZip(payload, images);
  const filename = suggestedExportFilename(project.name);

  if (isTauri()) {
    try {
      const path = await invoke<string>("write_export_file", {
        filename,
        contents: Array.from(bytes),
      });
      downloadBytes(filename, bytes);
      return path;
    } catch {
      downloadBytes(filename, bytes);
      return filename;
    }
  }

  downloadBytes(filename, bytes);
  return filename;
}

/** Import a project .zip (or raw project JSON) from File → new project. */
export async function importProjectZipFile(file: File): Promise<ProjectZipPayload> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const decoded = decodeProjectZip(buf);
  await applyProjectZipImport(decoded.payload, decoded.images);
  return decoded.payload;
}

/**
 * The Story Bible an archive imports with. An explicit off is kept; an
 * archive that doesn't say (older builds, hand-made JSON) imports ON, so an
 * import never yields a silently-off Bible. The data goes through the same
 * parse / migration as a stored Bible (older archives lack newer fields such
 * as `factions`; World "Faction / organization" cards move to Factions).
 */
export function importedStoryBible(
  payload: Pick<ProjectZipPayload, "storyBible">,
): { enabled: boolean; data: StoryBibleData } {
  const sb = payload?.storyBible as Partial<ProjectZipPayload["storyBible"]> | undefined;
  return {
    enabled: sb?.enabled !== false,
    data: parseBibleData(JSON.stringify(sb?.data ?? {})),
  };
}

export async function applyProjectZipImport(
  payload: ProjectZipPayload,
  images?: ProjectZipImageBundle,
): Promise<void> {
  const name = `${payload.project.name} (imported)`;
  const project = await projectsApi.createProject(name);

  // Purge bootstrap "Untitled" permanently — avoid Recycling Bin pollution (P2-18).
  const existing = await projectsApi.listDocuments(project.id);
  for (const doc of existing) {
    // The empty bootstrap doc this import just created: bin it, then drop it (only binned rows can be purged).
    await projectsApi.deleteDocument(doc.id);
    await projectsApi.purgeDocument(doc.id);
  }

  const sorted = [...payload.documents].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );

  for (const doc of sorted) {
    const created = await projectsApi.createDocument(
      project.id,
      doc.title,
      doc.kind,
      null,
    );
    if (doc.body) {
      await projectsApi.updateDocumentBody(created.id, doc.body);
    }
    if (doc.excludeFromAi) {
      await projectsApi.setDocumentExcludeFromAi(created.id, true);
    }
  }

  await useBibleStore.getState().loadForProject(project.id);
  const bible = importedStoryBible(payload);
  useBibleStore.getState().setData(bible.data);
  await useBibleStore.getState().setEnabled(bible.enabled);
  await useBibleStore.getState().persist();

  if (images) {
    const remapped = remapImageIndex(images.index, project.id);
    for (const meta of remapped) {
      const file = images.files.find((f) => f.id === meta.id);
      if (!file) continue;
      await imageRepoApi.save({
        projectId: project.id,
        id: meta.id,
        title: meta.title,
        source: meta.source,
        dataUrl: `data:${meta.mime};base64,${file.base64}`,
        prompt: meta.prompt,
        parentId: meta.parentId,
      });
    }
  }

  useCanvasStore.getState().setCards(project.id, payload.canvas);

  // Restore optional draft / world map / series stub when present (P2-24).
  if (payload.draft?.scenes?.length) {
    useDraftStore.getState().ensureProject(project.id);
    useDraftStore.getState().replaceDraftScenes(
      project.id,
      payload.draft.scenes.map((sc) => ({
        ...sc,
        id: sc.id || crypto.randomUUID(),
      })),
    );
    if (payload.draft.extraInstructions != null) {
      useDraftStore
        .getState()
        .setExtraInstructions(project.id, payload.draft.extraInstructions);
    }
    if (payload.draft.proseMode) {
      useDraftStore.getState().setProseMode(project.id, payload.draft.proseMode);
    }
  }

  if (payload.worldMap) {
    useWorldMapStore.getState().setMap(project.id, payload.worldMap);
  }

  if (payload.seriesMembership?.seriesName?.trim()) {
    useSeriesStore
      .getState()
      .setProjectSeriesByName(
        project.id,
        payload.seriesMembership.seriesName.trim(),
      );
  }

  // Story Tools are code-only: never merge prompt templates from an archive
  // (including older archives that still carry `plugins.custom`).
  // Only favorites/pinnedIds survive import, filtered to known builtin ids.
  const legacyPlugins = (
    payload as unknown as {
      plugins?: { favorites?: unknown; pinnedIds?: unknown };
    }
  ).plugins;
  const importedFavorites = filterKnownStoryToolIds(
    (payload.storyTools?.favorites ?? legacyPlugins?.favorites ?? []) as string[],
  );
  const importedPinnedIds = filterKnownStoryToolIds(
    (payload.storyTools?.pinnedIds ?? legacyPlugins?.pinnedIds ?? []) as string[],
  );
  useStoryToolsStore.setState((s) => ({
    favorites: [...new Set([...s.favorites, ...importedFavorites])],
    pinnedIds: [...new Set([...s.pinnedIds, ...importedPinnedIds])],
  }));

  useHistoryStore.setState((s) => ({
    cards: [
      ...payload.history.map((c) => {
        const { imageUrl, ...rest } = c;
        // Never rehydrate remote/file image URLs from archives.
        const safeUrl =
          imageUrl && /^data:image\//i.test(imageUrl) ? imageUrl : undefined;
        return {
          ...rest,
          imageUrl: safeUrl,
          id: crypto.randomUUID(),
          projectId: project.id,
        };
      }),
      ...s.cards,
    ],
  }));

  await useProjectStore.getState().openProject(project.id);
  await useImageRepoStore.getState().loadForProject(project.id);
  openEditorWithHistory(project.id);
}
