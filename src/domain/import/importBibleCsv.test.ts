import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import { importBibleCsv } from "@/domain/import/importBibleCsv";

const bibleState = {
  data: emptyStoryBibleData(),
  setData: (d: ReturnType<typeof emptyStoryBibleData>) => {
    bibleState.data = d;
  },
};

vi.mock("@/stores/bibleStore", () => ({
  useBibleStore: {
    getState: () => bibleState,
  },
}));

describe("importBibleCsv", () => {
  beforeEach(() => {
    bibleState.data = emptyStoryBibleData();
  });

  it("imports characters from csv", () => {
    const csv = `name,role,personality
Ada,Protagonist,brilliant
Charles,Mentor,patient
`;
    const r = importBibleCsv(csv, "characters");
    expect(r.added).toBe(2);
    expect(bibleState.data.characters.map((c) => c.name)).toEqual([
      "Ada",
      "Charles",
    ]);
  });

  it("skips duplicates", () => {
    bibleState.data.characters.push(
      newEmptyCharacter({ name: "Ada", role: "Protagonist" }),
    );
    const r = importBibleCsv(
      "name,role\nAda,Protagonist\nBob,Sidekick\n",
      "characters",
    );
    expect(r.added).toBe(1);
    expect(r.skipped).toBe(1);
  });
});
