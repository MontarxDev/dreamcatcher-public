import { invoke } from "@tauri-apps/api/core";
import {
  emptyStoryBibleData,
  parseBibleData,
  type StoryBibleData,
  type StoryBibleRecord,
} from "@/domain/bible/types";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const memory = new Map<string, { enabled: boolean; data: StoryBibleData; updatedAt: string }>();

function toRecord(
  projectId: string,
  enabled: boolean,
  data: StoryBibleData,
): StoryBibleRecord {
  return {
    projectId,
    enabled,
    dataJson: JSON.stringify(data),
    updatedAt: new Date().toISOString(),
  };
}

export const bibleApi = {
  async getStoryBible(projectId: string): Promise<StoryBibleRecord> {
    if (!isTauri()) {
      const existing = memory.get(projectId);
      if (existing) {
        return toRecord(projectId, existing.enabled, existing.data);
      }
      const data = emptyStoryBibleData();
      memory.set(projectId, {
        enabled: true,
        data,
        updatedAt: new Date().toISOString(),
      });
      return toRecord(projectId, true, data);
    }
    return invoke<StoryBibleRecord>("get_story_bible", { projectId });
  },

  async saveStoryBible(
    projectId: string,
    enabled: boolean,
    data: StoryBibleData,
  ): Promise<StoryBibleRecord> {
    const dataJson = JSON.stringify(data);
    if (!isTauri()) {
      memory.set(projectId, {
        enabled,
        data,
        updatedAt: new Date().toISOString(),
      });
      return toRecord(projectId, enabled, data);
    }
    return invoke<StoryBibleRecord>("save_story_bible", {
      projectId,
      enabled,
      dataJson,
    });
  },

  parse(record: StoryBibleRecord): StoryBibleData {
    return parseBibleData(record.dataJson);
  },
};
