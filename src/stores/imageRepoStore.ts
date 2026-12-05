import { create } from "zustand";
import { imageRepoApi } from "@/domain/images/imageRepo";
import {
  isActiveImage,
  type ImageSource,
  type ProjectImage,
} from "@/domain/images/types";

type ImageRepoState = {
  projectId: string | null;
  images: ProjectImage[];
  /** Cache of resolved data URLs */
  urls: Record<string, string>;
  loading: boolean;
  loadForProject: (projectId: string | null) => Promise<void>;
  refresh: () => Promise<void>;
  resolveUrl: (imageId: string) => Promise<string | null>;
  addFromDataUrl: (input: {
    title: string;
    source: ImageSource;
    dataUrl: string;
    prompt?: string;
    parentId?: string;
  }) => Promise<ProjectImage>;
  remove: (imageId: string) => Promise<void>;
  getCachedUrl: (imageId: string | undefined) => string | undefined;
};

export const useImageRepoStore = create<ImageRepoState>((set, get) => ({
  projectId: null,
  images: [],
  urls: {},
  loading: false,

  loadForProject: async (projectId) => {
    if (!projectId) {
      set({ projectId: null, images: [], urls: {}, loading: false });
      return;
    }
    set({ loading: true, projectId });
    try {
      const index = await imageRepoApi.list(projectId);
      set({
        images: index.images.filter(isActiveImage),
        loading: false,
      });
    } catch {
      set({ images: [], loading: false });
    }
  },

  refresh: async () => {
    const { projectId } = get();
    if (!projectId) return;
    await get().loadForProject(projectId);
  },

  resolveUrl: async (imageId) => {
    const { projectId, urls } = get();
    if (!projectId) return null;
    if (urls[imageId]) return urls[imageId];
    try {
      const url = await imageRepoApi.getDataUrl(projectId, imageId);
      set({ urls: { ...get().urls, [imageId]: url } });
      return url;
    } catch {
      return null;
    }
  },

  addFromDataUrl: async (input) => {
    const { projectId } = get();
    if (!projectId) throw new Error("No project open");
    const meta = await imageRepoApi.save({
      projectId,
      title: input.title,
      source: input.source,
      dataUrl: input.dataUrl,
      prompt: input.prompt,
      parentId: input.parentId,
    });
    set({
      images: [meta, ...get().images.filter((i) => i.id !== meta.id)],
      urls: { ...get().urls, [meta.id]: input.dataUrl },
    });
    return meta;
  },

  remove: async (imageId) => {
    const { projectId, urls } = get();
    if (!projectId) return;
    await imageRepoApi.delete(projectId, imageId);
    const nextUrls = { ...urls };
    delete nextUrls[imageId];
    set({
      images: get().images.filter((i) => i.id !== imageId),
      urls: nextUrls,
    });
  },

  getCachedUrl: (imageId) => {
    if (!imageId) return undefined;
    return get().urls[imageId];
  },
}));
