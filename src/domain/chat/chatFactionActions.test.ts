import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
  newEmptyFaction,
} from "@/domain/bible/types";
import {
  CHAT_EDIT_PROTOCOL,
  applyChatEditAction,
  describeChatEditAction,
  parseChatEditActions,
} from "@/domain/chat/chatEditActions";
import { chatBibleContextText } from "@/domain/chat/chatBibleContext";

const bibleState = {
  data: emptyStoryBibleData(),
  setData: (d: ReturnType<typeof emptyStoryBibleData>) => {
    bibleState.data = d;
  },
};

vi.mock("@/stores/bibleStore", () => ({
  useBibleStore: { getState: () => bibleState },
}));
vi.mock("@/lib/editorRegistry", () => ({ insertIntoEditor: () => true }));

const fence = (actions: unknown[]) => "ok\n```json\n" + JSON.stringify({ actions }) + "\n```";

describe("chat faction actions: parse + describe", () => {
  it("parses add_faction and update_faction", () => {
    const actions = parseChatEditActions(
      fence([
        { type: "add_faction", name: "Iron Company", kind: "company", note: "sellswords", goals: "win", members: ["Mara", 3] },
        { type: "update_faction", name: "Iron Company", note: "paid in iron", aliases: ["the Company"] },
        { type: "update_faction" },
      ]),
    );
    expect(actions).toEqual([
      { type: "add_faction", name: "Iron Company", kind: "company", note: "sellswords", goals: "win", members: ["Mara"] },
      { type: "update_faction", name: "Iron Company", note: "paid in iron", aliases: ["the Company"] },
    ]);
    expect(describeChatEditAction(actions[0]!)).toBe("Add faction “Iron Company”");
    expect(describeChatEditAction(actions[1]!)).toBe("Update faction “Iron Company” (description, aliases)");
  });

  it("describes a group-named add_character as a faction", () => {
    const [a] = parseChatEditActions(fence([{ type: "add_character", name: "Old Guild", note: "ledgers" }]));
    expect(describeChatEditAction(a!)).toBe("Add faction “Old Guild” (group name)");
  });

  it("the edit protocol lists the faction actions", () => {
    expect(CHAT_EDIT_PROTOCOL).toContain('"type":"add_faction"');
    expect(CHAT_EDIT_PROTOCOL).toContain('"type":"update_faction"');
    expect(CHAT_EDIT_PROTOCOL).toMatch(/groups.*add_faction/i);
  });
});

describe("chat faction actions: apply", () => {
  beforeEach(() => {
    bibleState.data = emptyStoryBibleData();
  });

  it("adds a faction with members linked to existing characters", () => {
    const mara = newEmptyCharacter({ name: "Mara Voss", aliases: ["Mara"] });
    bibleState.data.characters.push(mara);
    const msg = applyChatEditAction({
      type: "add_faction",
      name: "Iron Company",
      kind: "company",
      note: "sellswords",
      goals: "win the war",
      members: ["Mara", "Nobody"],
    });
    expect(msg).toBe("Added faction “Iron Company” (not linked: Nobody)");
    expect(bibleState.data.factions[0]).toMatchObject({
      name: "Iron Company",
      type: "company",
      description: "sellswords",
      goals: "win the war",
      memberIds: [mara.id],
    });
  });

  it("never duplicates an existing faction (name / alias, ignoring 'the')", () => {
    bibleState.data.factions.push(newEmptyFaction({ name: "Iron Company", aliases: ["Ironmen"] }));
    expect(applyChatEditAction({ type: "add_faction", name: "the Iron Company" })).toBe(
      "Faction “Iron Company” already exists",
    );
    expect(applyChatEditAction({ type: "add_faction", name: "Ironmen" })).toBe("Faction “Iron Company” already exists");
    expect(bibleState.data.factions).toHaveLength(1);
  });

  it("updates without replacing: fill-empty type, append description/goals, add aliases/members", () => {
    const tobin = newEmptyCharacter({ name: "Tobin" });
    bibleState.data.characters.push(tobin);
    bibleState.data.factions.push(
      newEmptyFaction({ name: "Iron Company", type: "company", description: "sellswords", goals: "" }),
    );
    const msg = applyChatEditAction({
      type: "update_faction",
      name: "The Iron Company",
      kind: "gang",
      note: "paid in iron",
      goals: "hold the pass",
      aliases: ["the Company"],
      members: ["Tobin"],
    });
    expect(msg).toBe("Updated faction “Iron Company”");
    const f = bibleState.data.factions[0]!;
    expect(f.type).toBe("company");
    expect(f.description).toContain("sellswords");
    expect(f.description).toContain("paid in iron");
    expect(f.goals).toBe("hold the pass");
    expect(f.aliases).toEqual(["the Company"]);
    expect(f.memberIds).toEqual([tobin.id]);
  });

  it("reports an unknown faction or a no-op update honestly", () => {
    expect(applyChatEditAction({ type: "update_faction", name: "Ghost Guild", note: "x" })).toBe(
      "Faction “Ghost Guild” not found — add it first",
    );
    bibleState.data.factions.push(newEmptyFaction({ name: "Iron Company", description: "sellswords" }));
    expect(applyChatEditAction({ type: "update_faction", name: "Iron Company", note: "sellswords" })).toBe(
      "Faction “Iron Company” already has that",
    );
  });

  it("add_character with a group name creates a faction, not a character", () => {
    const msg = applyChatEditAction({ type: "add_character", name: "Old Guild", note: "keeps ledgers" });
    expect(msg).toBe("Added faction “Old Guild”");
    expect(bibleState.data.characters).toEqual([]);
    expect(bibleState.data.factions[0]).toMatchObject({ name: "Old Guild", type: "guild", description: "keeps ledgers" });
  });
});

describe("chat Bible context", () => {
  it("mention-gates on the question and the recent prose", () => {
    expect(chatBibleContextText("What does the Iron Company want?", "Mara rode.")).toBe(
      "What does the Iron Company want?\nMara rode.",
    );
    expect(chatBibleContextText("  ", "")).toBe("");
  });
});
