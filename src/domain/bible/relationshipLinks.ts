import type {
  BibleCharacter,
  CharacterRelationship,
} from "@/domain/bible/types";

/** Drop empty General rows; keep named links and at most one General with notes. */
export function sanitizeRelationshipLinks(
  links: CharacterRelationship[],
): CharacterRelationship[] {
  const out: CharacterRelationship[] = [];
  let sawGeneral = false;
  for (const l of links) {
    if (l.targetId === "") {
      if (!l.note.trim() || sawGeneral) continue;
      sawGeneral = true;
      out.push({ targetId: "", note: l.note });
      continue;
    }
    if (!l.targetId) continue;
    out.push(l);
  }
  return out;
}

/**
 * Display list in stored array order (no A–Z sort).
 * Sanitizes empty Generals; keeps at most one General.
 */
export function listRelationshipLinksForDisplay(
  links: CharacterRelationship[],
): CharacterRelationship[] {
  return sanitizeRelationshipLinks(links);
}

/** @deprecated Use listRelationshipLinksForDisplay — order is now user-controlled. */
export function sortRelationshipLinksForDisplay(
  links: CharacterRelationship[],
  _characters?: BibleCharacter[],
): CharacterRelationship[] {
  return listRelationshipLinksForDisplay(links);
}

/** Append a named relationship if not already linked; ignores empty / duplicate ids. */
export function addRelationshipLink(
  links: CharacterRelationship[],
  targetId: string,
): CharacterRelationship[] {
  const id = targetId.trim();
  if (!id) return sanitizeRelationshipLinks(links);
  if (links.some((l) => l.targetId === id)) {
    return sanitizeRelationshipLinks(links);
  }
  return sanitizeRelationshipLinks([
    ...links,
    { targetId: id, note: "" },
  ]);
}

export function updateRelationshipNote(
  links: CharacterRelationship[],
  targetId: string,
  note: string,
): CharacterRelationship[] {
  return sanitizeRelationshipLinks(
    links.map((l) => (l.targetId === targetId ? { ...l, note } : l)),
  );
}

export function removeRelationshipLink(
  links: CharacterRelationship[],
  targetId: string,
): CharacterRelationship[] {
  return sanitizeRelationshipLinks(
    links.filter((l) => l.targetId !== targetId),
  );
}

export function reorderRelationshipLinks(
  links: CharacterRelationship[],
  fromIndex: number,
  toIndex: number,
): CharacterRelationship[] {
  const list = listRelationshipLinksForDisplay(links);
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return list;
  }
  const next = [...list];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export function moveRelationshipLink(
  links: CharacterRelationship[],
  targetId: string,
  direction: -1 | 1,
): CharacterRelationship[] {
  const list = listRelationshipLinksForDisplay(links);
  const index = list.findIndex((l) => l.targetId === targetId);
  if (index < 0) return list;
  return reorderRelationshipLinks(list, index, index + direction);
}

export function relationshipTargetLabel(
  targetId: string,
  characters: BibleCharacter[],
): string {
  if (targetId === "") return "General notes";
  return characters.find((c) => c.id === targetId)?.name.trim() || "Unknown";
}
