import { describe, expect, it } from "vitest";
import {
  purgeAllBibleTrash,
  restoreBibleTrashItem,
  softDeleteCharacter,
  softDeleteLocation,
} from "@/domain/bible/bibleTrash";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
  newId,
} from "@/domain/bible/types";

describe("bibleTrash", () => {
  it("soft-deletes character into trash and scrubs relationships", () => {
    const a = newEmptyCharacter({ id: "char-a", name: "Bailey" });
    const b = newEmptyCharacter({
      id: "char-b",
      name: "Sam",
      relationshipLinks: [{ targetId: "char-a", note: "friend" }],
    });
    const data = { ...emptyStoryBibleData(), characters: [a, b] };
    const result = softDeleteCharacter(data, "char-a");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.characters).toHaveLength(1);
    expect(result.data.characters[0].relationshipLinks).toEqual([]);
    expect(result.data.trash).toHaveLength(1);
    expect(result.data.trash[0].kind).toBe("character");
    expect(result.data.trash[0].title).toBe("Bailey");
  });

  it("blocks protected characters", () => {
    const a = newEmptyCharacter({
      id: "char-a",
      name: "Bailey",
      protected: true,
    });
    const data = { ...emptyStoryBibleData(), characters: [a] };
    const result = softDeleteCharacter(data, "char-a");
    expect(result.ok).toBe(false);
    expect(data.characters).toHaveLength(1);
  });

  it("restores and permanently purges", () => {
    let data = {
      ...emptyStoryBibleData(),
      world: {
        ...emptyStoryBibleData().world,
        locations: [{ id: newId("loc"), name: "Forest", notes: "" }],
      },
    };
    data = softDeleteLocation(data, data.world.locations[0].id);
    expect(data.world.locations).toHaveLength(0);
    expect(data.trash).toHaveLength(1);
    const trashId = data.trash[0].id;
    data = restoreBibleTrashItem(data, trashId);
    expect(data.world.locations).toHaveLength(1);
    expect(data.trash).toHaveLength(0);

    data = softDeleteLocation(data, data.world.locations[0].id);
    data = purgeAllBibleTrash(data);
    expect(data.trash).toHaveLength(0);
    expect(data.world.locations).toHaveLength(0);
  });
});
