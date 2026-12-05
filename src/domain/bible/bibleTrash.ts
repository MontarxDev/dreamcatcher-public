import {
  newId,
  type BibleBeat,
  type BibleCharacter,
  type BibleFaction,
  type BibleItem,
  type BibleLocation,
  type BibleLore,
  type BibleScene,
  type BibleTrashItem,
  type BibleTrashKind,
  type StoryBibleData,
} from "@/domain/bible/types";
import { assertCanDelete } from "@/domain/delete/deleteGuard";

function firstLine(text: string): string | null {
  const line = text
    .split(/\n/)
    .map((s) => s.trim())
    .find((s) => s.length > 0);
  if (!line) return null;
  return line.length > 80 ? `${line.slice(0, 79)}…` : line;
}

function titleFor(
  kind: BibleTrashKind,
  payload:
    | BibleCharacter
    | BibleLocation
    | BibleFaction
    | BibleItem
    | BibleLore
    | BibleBeat
    | BibleScene,
): string {
  if (kind === "character") {
    const c = payload as BibleCharacter;
    return (
      c.name.trim() ||
      firstLine(c.personality) ||
      firstLine(c.appearance) ||
      firstLine(String(c.role || "")) ||
      "Unnamed character"
    );
  }
  if (kind === "location") {
    const l = payload as BibleLocation;
    return l.name.trim() || firstLine(l.notes) || "Unnamed location";
  }
  if (kind === "faction") {
    const f = payload as BibleFaction;
    return (
      f.name.trim() ||
      firstLine(f.description) ||
      firstLine(f.goals) ||
      "Unnamed faction"
    );
  }
  if (kind === "item") {
    const item = payload as BibleItem;
    return item.name.trim() || firstLine(item.description) || "Unnamed item";
  }
  if (kind === "lore") {
    const lore = payload as BibleLore;
    return lore.name.trim() || firstLine(lore.summary) || "Unnamed lore";
  }
  if (kind === "beat") {
    const b = payload as BibleBeat;
    return b.title.trim() || firstLine(b.summary || "") || "Untitled beat";
  }
  const s = payload as BibleScene;
  return (
    s.title.trim() ||
    firstLine(s.beat) ||
    firstLine([s.pov, s.location].filter(Boolean).join(" · ")) ||
    "Untitled scene"
  );
}

function pushTrash(
  data: StoryBibleData,
  kind: BibleTrashKind,
  payload:
    | BibleCharacter
    | BibleLocation
    | BibleFaction
    | BibleItem
    | BibleLore
    | BibleBeat
    | BibleScene,
): StoryBibleData {
  const item: BibleTrashItem = {
    id: newId("trash"),
    kind,
    title: titleFor(kind, payload),
    deletedAt: new Date().toISOString(),
    payload,
  };
  return { ...data, trash: [item, ...(data.trash ?? [])] };
}

export function softDeleteCharacter(
  data: StoryBibleData,
  id: string,
): { ok: true; data: StoryBibleData } | { ok: false; reason: string } {
  const character = data.characters.find((c) => c.id === id);
  if (!character) return { ok: false, reason: "Character not found." };
  const gate = assertCanDelete(
    character.protected,
    character.name.trim() || "This character",
  );
  if (!gate.ok) return gate;

  const memberOf = (data.factions ?? [])
    .filter((f) => f.memberIds.includes(id))
    .map((f) => f.id);
  const pushed = pushTrash(data, "character", character);
  const next = memberOf.length
    ? { ...pushed, trash: [{ ...pushed.trash[0]!, memberOf }, ...pushed.trash.slice(1)] }
    : pushed;
  return {
    ok: true,
    data: {
      ...next,
      characters: next.characters
        .filter((c) => c.id !== id)
        .map((c) => ({
          ...c,
          relationshipLinks: c.relationshipLinks.filter(
            (l) => l.targetId !== id,
          ),
        })),
      // Faction memberships go with the card (like relationship links).
      factions: (next.factions ?? []).map((f) =>
        f.memberIds.includes(id)
          ? { ...f, memberIds: f.memberIds.filter((m) => m !== id) }
          : f,
      ),
    },
  };
}

/** Faction → Recycling Bin; other factions drop their ally / rival links to it. */
export function softDeleteFaction(
  data: StoryBibleData,
  id: string,
): StoryBibleData {
  const faction = (data.factions ?? []).find((f) => f.id === id);
  if (!faction) return data;
  const next = pushTrash(data, "faction", faction);
  return {
    ...next,
    factions: next.factions
      .filter((f) => f.id !== id)
      .map((f) =>
        f.allyIds.includes(id) || f.rivalIds.includes(id)
          ? {
              ...f,
              allyIds: f.allyIds.filter((x) => x !== id),
              rivalIds: f.rivalIds.filter((x) => x !== id),
            }
          : f,
      ),
  };
}

export function softDeleteLocation(
  data: StoryBibleData,
  id: string,
): StoryBibleData {
  const loc = data.world.locations.find((l) => l.id === id);
  if (!loc) return data;
  const next = pushTrash(data, "location", loc);
  return {
    ...next,
    world: {
      ...next.world,
      locations: next.world.locations.filter((l) => l.id !== id),
    },
  };
}

export function softDeleteItem(data: StoryBibleData, id: string): StoryBibleData {
  const item = data.items.find((row) => row.id === id);
  if (!item) return data;
  const next = pushTrash(data, "item", item);
  return { ...next, items: next.items.filter((row) => row.id !== id) };
}

export function softDeleteLore(data: StoryBibleData, id: string): StoryBibleData {
  const lore = data.lore.find((row) => row.id === id);
  if (!lore) return data;
  const next = pushTrash(data, "lore", lore);
  return { ...next, lore: next.lore.filter((row) => row.id !== id) };
}

export function softDeleteBeat(
  data: StoryBibleData,
  id: string,
): StoryBibleData {
  const beat = data.plot.beats.find((b) => b.id === id);
  if (!beat) return data;
  const next = pushTrash(data, "beat", beat);
  return {
    ...next,
    plot: {
      ...next.plot,
      beats: next.plot.beats.filter((b) => b.id !== id),
    },
  };
}

export function softDeleteScene(
  data: StoryBibleData,
  id: string,
): StoryBibleData {
  const scene = data.plot.scenes.find((s) => s.id === id);
  if (!scene) return data;
  const next = pushTrash(data, "scene", scene);
  return {
    ...next,
    plot: {
      ...next.plot,
      scenes: next.plot.scenes.filter((s) => s.id !== id),
    },
  };
}

export function restoreBibleTrashItem(
  data: StoryBibleData,
  trashId: string,
): StoryBibleData {
  const item = (data.trash ?? []).find((t) => t.id === trashId);
  if (!item) return data;
  const trash = (data.trash ?? []).filter((t) => t.id !== trashId);

  if (item.kind === "character") {
    const character = item.payload as BibleCharacter;
    if (data.characters.some((c) => c.id === character.id)) {
      return { ...data, trash };
    }
    // Memberships come back for factions that still exist.
    const memberOf = new Set(item.memberOf ?? []);
    return {
      ...data,
      trash,
      characters: [...data.characters, character],
      ...(memberOf.size
        ? {
            factions: (data.factions ?? []).map((f) =>
              memberOf.has(f.id) && !f.memberIds.includes(character.id)
                ? { ...f, memberIds: [...f.memberIds, character.id] }
                : f,
            ),
          }
        : {}),
    };
  }
  if (item.kind === "location") {
    const loc = item.payload as BibleLocation;
    if (data.world.locations.some((l) => l.id === loc.id)) {
      return { ...data, trash };
    }
    return {
      ...data,
      trash,
      world: {
        ...data.world,
        locations: [...data.world.locations, loc],
      },
    };
  }
  if (item.kind === "faction") {
    const faction = item.payload as BibleFaction;
    const factions = data.factions ?? [];
    if (factions.some((f) => f.id === faction.id)) {
      return { ...data, trash };
    }
    // Links to cards deleted meanwhile are dropped; kept ally / rival links
    // are re-added on the other side too (links stay symmetric).
    const charIds = new Set(data.characters.map((c) => c.id));
    const facIds = new Set(factions.map((f) => f.id));
    const allyIds = (faction.allyIds ?? []).filter((m) => facIds.has(m));
    const rivalIds = (faction.rivalIds ?? []).filter(
      (m) => facIds.has(m) && !allyIds.includes(m),
    );
    const restored: BibleFaction = {
      ...faction,
      memberIds: (faction.memberIds ?? []).filter((m) => charIds.has(m)),
      allyIds,
      rivalIds,
    };
    const back = (f: BibleFaction): BibleFaction => {
      const ally = allyIds.includes(f.id);
      const rival = rivalIds.includes(f.id);
      if (!ally && !rival) return f;
      const others = (ids: string[]) => ids.filter((x) => x !== faction.id);
      return {
        ...f,
        allyIds: ally ? [...others(f.allyIds), faction.id] : others(f.allyIds),
        rivalIds: rival ? [...others(f.rivalIds), faction.id] : others(f.rivalIds),
      };
    };
    return { ...data, trash, factions: [...factions.map(back), restored] };
  }
  if (item.kind === "item") {
    const card = item.payload as BibleItem;
    if (data.items.some((row) => row.id === card.id)) return { ...data, trash };
    return { ...data, trash, items: [...data.items, card] };
  }
  if (item.kind === "lore") {
    const card = item.payload as BibleLore;
    if (data.lore.some((row) => row.id === card.id)) return { ...data, trash };
    return { ...data, trash, lore: [...data.lore, card] };
  }
  if (item.kind === "beat") {
    const beat = item.payload as BibleBeat;
    if (data.plot.beats.some((b) => b.id === beat.id)) {
      return { ...data, trash };
    }
    return {
      ...data,
      trash,
      plot: { ...data.plot, beats: [...data.plot.beats, beat] },
    };
  }
  const scene = item.payload as BibleScene;
  if (data.plot.scenes.some((s) => s.id === scene.id)) {
    return { ...data, trash };
  }
  return {
    ...data,
    trash,
    plot: { ...data.plot, scenes: [...data.plot.scenes, scene] },
  };
}

export function purgeAllBibleTrash(data: StoryBibleData): StoryBibleData {
  return { ...data, trash: [] };
}
