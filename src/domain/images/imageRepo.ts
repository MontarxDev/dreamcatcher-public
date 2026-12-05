import { invoke } from "@tauri-apps/api/core";
import {
  emptyImageIndex,
  extFromMime,
  newImageId,
  parseDataUrl,
  type ImageSource,
  type ProjectImage,
  type ProjectImageIndex,
} from "@/domain/images/types";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

type MemoryEntry = {
  index: ProjectImageIndex;
  /** imageId → data URL */
  blobs: Map<string, string>;
};

const memory = new Map<string, MemoryEntry>();

function mem(projectId: string): MemoryEntry {
  let e = memory.get(projectId);
  if (!e) {
    e = { index: emptyImageIndex(projectId), blobs: new Map() };
    memory.set(projectId, e);
  }
  return e;
}

export type SaveImageInput = {
  projectId: string;
  title: string;
  source: ImageSource;
  dataUrl: string;
  prompt?: string;
  parentId?: string;
  id?: string;
};

export const imageRepoApi = {
  async list(projectId: string): Promise<ProjectImageIndex> {
    if (!isTauri()) {
      return structuredClone(mem(projectId).index);
    }
    return invoke<ProjectImageIndex>("list_project_images", { projectId });
  },

  async save(input: SaveImageInput): Promise<ProjectImage> {
    const parsed = parseDataUrl(input.dataUrl);
    if (!parsed) throw new Error("Expected a data:image URL");
    const id = input.id ?? newImageId();
    const ext = extFromMime(parsed.mime);
    const mime = parsed.mime;

    if (!isTauri()) {
      const entry = mem(input.projectId);
      const meta: ProjectImage = {
        id,
        projectId: input.projectId,
        title: input.title,
        source: input.source,
        createdAt: new Date().toISOString(),
        prompt: input.prompt,
        parentId: input.parentId,
        mime,
        ext,
      };
      entry.blobs.set(id, input.dataUrl);
      entry.index.images = [
        meta,
        ...entry.index.images.filter((i) => i.id !== id),
      ];
      return meta;
    }

    return invoke<ProjectImage>("save_project_image", {
      projectId: input.projectId,
      imageId: id,
      title: input.title,
      source: input.source,
      mime,
      ext,
      base64Data: parsed.base64,
      prompt: input.prompt ?? null,
      parentId: input.parentId ?? null,
    });
  },

  async getDataUrl(projectId: string, imageId: string): Promise<string> {
    if (!isTauri()) {
      const url = mem(projectId).blobs.get(imageId);
      if (!url) throw new Error("image not found");
      return url;
    }
    return invoke<string>("read_project_image_data_url", { projectId, imageId });
  },

  async delete(projectId: string, imageId: string): Promise<void> {
    if (!isTauri()) {
      const entry = mem(projectId);
      const img = entry.index.images.find((i) => i.id === imageId);
      if (img) img.deletedAt = new Date().toISOString();
      return;
    }
    await invoke("delete_project_image", { projectId, imageId });
  },

  async restore(projectId: string, imageId: string): Promise<void> {
    if (!isTauri()) {
      const entry = mem(projectId);
      const img = entry.index.images.find((i) => i.id === imageId);
      if (img) delete img.deletedAt;
      return;
    }
    await invoke("restore_project_image", { projectId, imageId });
  },

  async purge(projectId: string, imageId: string): Promise<void> {
    if (!isTauri()) {
      const entry = mem(projectId);
      const meta = entry.index.images.find((i) => i.id === imageId);
      if (meta && !meta.deletedAt) throw new Error("image is not in the Recycling Bin");
      entry.blobs.delete(imageId);
      entry.index.images = entry.index.images.filter((i) => i.id !== imageId);
      return;
    }
    await invoke("purge_project_image", { projectId, imageId });
  },
};
