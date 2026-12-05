import type { StoryBibleData } from "@/domain/bible/types";
import { assignPrimaryPortrait } from "@/domain/bible/portraitGallery";
import { imageRepoApi } from "@/domain/images/imageRepo";

/**
 * Migrate legacy portraitDataUrl fields into the Image Repository.
 * Returns updated bible data (portraitImageId set, portraitDataUrl cleared).
 */
export async function migratePortraitDataUrls(
  projectId: string,
  data: StoryBibleData,
): Promise<StoryBibleData> {
  let changed = false;
  const characters = [];
  for (const c of data.characters) {
    if (c.portraitImageId || !c.portraitDataUrl?.startsWith("data:image/")) {
      characters.push(c);
      continue;
    }
    try {
      const meta = await imageRepoApi.save({
        projectId,
        title: `${c.name || "Character"} portrait`,
        source: "portrait",
        dataUrl: c.portraitDataUrl,
      });
      const { portraitDataUrl: _drop, ...rest } = c;
      characters.push({
        ...rest,
        ...assignPrimaryPortrait(rest, meta.id),
      });
      changed = true;
    } catch {
      characters.push(c);
    }
  }
  if (!changed) return data;
  return { ...data, characters };
}
