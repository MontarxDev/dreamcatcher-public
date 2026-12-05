import type { BibleCharacter } from "@/domain/bible/types";

/** Ensure primary is in the gallery list (primary first). */
export function syncPortraitGallery(
  portraitImageId: string | undefined,
  portraitImageIds: string[],
): { portraitImageId?: string; portraitImageIds: string[] } {
  const ids = [...new Set(portraitImageIds.filter(Boolean))];
  if (portraitImageId) {
    const rest = ids.filter((id) => id !== portraitImageId);
    return {
      portraitImageId,
      portraitImageIds: [portraitImageId, ...rest],
    };
  }
  if (ids.length > 0) {
    return {
      portraitImageId: ids[0],
      portraitImageIds: ids,
    };
  }
  return { portraitImageId: undefined, portraitImageIds: [] };
}

/** New image becomes primary; previous primary stays in gallery. */
export function assignPrimaryPortrait(
  character: Pick<BibleCharacter, "portraitImageId" | "portraitImageIds">,
  imageId: string,
): Pick<BibleCharacter, "portraitImageId" | "portraitImageIds"> {
  const prev = character.portraitImageIds ?? [];
  const withPrev = character.portraitImageId
    ? [character.portraitImageId, ...prev]
    : prev;
  return syncPortraitGallery(imageId, [...withPrev, imageId]);
}

/** Set an existing gallery image as primary. */
export function setPrimaryPortrait(
  character: Pick<BibleCharacter, "portraitImageId" | "portraitImageIds">,
  imageId: string,
): Pick<BibleCharacter, "portraitImageId" | "portraitImageIds"> {
  const ids = character.portraitImageIds?.length
    ? character.portraitImageIds
    : character.portraitImageId
      ? [character.portraitImageId]
      : [];
  if (!ids.includes(imageId)) {
    return assignPrimaryPortrait(character, imageId);
  }
  return syncPortraitGallery(imageId, ids);
}

/** Unlink one image from the character (does not delete the asset). */
export function unlinkPortrait(
  character: Pick<BibleCharacter, "portraitImageId" | "portraitImageIds">,
  imageId: string,
): Pick<BibleCharacter, "portraitImageId" | "portraitImageIds"> {
  const ids = (
    character.portraitImageIds?.length
      ? character.portraitImageIds
      : character.portraitImageId
        ? [character.portraitImageId]
        : []
  ).filter((id) => id !== imageId);
  if (character.portraitImageId === imageId) {
    return syncPortraitGallery(ids[0], ids);
  }
  return syncPortraitGallery(character.portraitImageId, ids);
}

/** Clear primary and optionally keep gallery, or clear all. */
export function clearPrimaryPortrait(
  character: Pick<BibleCharacter, "portraitImageId" | "portraitImageIds">,
): Pick<BibleCharacter, "portraitImageId" | "portraitImageIds"> {
  const ids = (
    character.portraitImageIds?.length
      ? character.portraitImageIds
      : character.portraitImageId
        ? [character.portraitImageId]
        : []
  ).filter((id) => id !== character.portraitImageId);
  return syncPortraitGallery(ids[0], ids);
}
