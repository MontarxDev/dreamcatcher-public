import { describe, expect, it } from "vitest";
import {
  buildBibleChiclets,
  formatBibleForPromptWithChiclets,
  relevantFactions,
} from "@/domain/prompt/formatBibleForPrompt";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
  newEmptyFaction,
  type StoryBibleData,
} from "@/domain/bible/types";

function bible(): StoryBibleData {
  const d = emptyStoryBibleData();
  d.characters.push(
    newEmptyCharacter({ id: "c-mara", name: "Mara Voss", role: "Protagonist" }),
    newEmptyCharacter({ id: "c-hook", name: "Captain Hook", role: "Supporting" }),
    newEmptyCharacter({ id: "c-pip", name: "Pip", role: "Supporting" }),
  );
  d.factions.push(
    newEmptyFaction({
      id: "f-iron",
      name: "Iron Company",
      aliases: ["the Company"],
      type: "company",
      description: "Sellswords from the north who fight for whoever pays the most in salt and silver coin",
      goals: "Hold the mountain pass until the thaw",
      memberIds: ["c-hook"],
      rivalIds: ["f-guild"],
    }),
    newEmptyFaction({
      id: "f-guild",
      name: "Old Guild",
      type: "guild",
      description: "Chartmakers",
      goals: "Secret: sell the charts",
      memberIds: ["c-mara"],
      rivalIds: ["f-iron"],
      aiHiddenFields: ["goals"],
    }),
    newEmptyFaction({ id: "f-heron", name: "Order of the Heron", type: "order", description: "Monks" }),
  );
  return d;
}

describe("relevantFactions", () => {
  it("is empty without context text (never dumps the whole list)", () => {
    expect(relevantFactions(bible(), {})).toEqual([]);
    expect(relevantFactions(bible(), { contextText: "   " })).toEqual([]);
  });

  it("includes factions named (or aliased) in the context", () => {
    const ids = (t: string) => relevantFactions(bible(), { contextText: t }).map((f) => f.id);
    expect(ids("The Iron Company rode in.")).toEqual(["f-iron"]);
    expect(ids("Nobody trusted the Company.")).toEqual(["f-iron"]);
    expect(ids("Rain on the quay.")).toEqual([]);
  });

  it("includes factions of characters present (name, alias or title-free form)", () => {
    const ids = (t: string) => relevantFactions(bible(), { contextText: t }).map((f) => f.id);
    expect(ids("Hook grinned.")).toEqual(["f-iron"]);
    expect(ids("Mara Voss sighed.")).toEqual(["f-guild"]);
    expect(ids("Pip ran.")).toEqual([]);
  });

  it("honors chiclet excludes and caps the list", () => {
    expect(
      relevantFactions(bible(), { contextText: "Iron Company", excludeIds: ["faction:f-iron"] }),
    ).toEqual([]);
    const d = emptyStoryBibleData();
    for (let i = 0; i < 10; i += 1) d.factions.push(newEmptyFaction({ id: `f${i}`, name: `Guild ${i}` }));
    const text = d.factions.map((f) => f.name).join(", ");
    expect(relevantFactions(d, { contextText: text })).toHaveLength(6);
  });
});

describe("faction lines in the Bible prompt block", () => {
  it("adds one compact Factions line for relevant factions only, with chiclets", () => {
    const res = formatBibleForPromptWithChiclets(bible(), {
      contextText: "Hook met Mara Voss at the gate.",
    });
    const line = res.block.split("\n").find((l) => l.startsWith("Factions:"));
    expect(line).toBe(
      "Factions: Iron Company [company] (aka the Company) — Sellswords from the north who fight for whoever pays the most in salt and silve…; goals: Hold the mountain pass until the thaw; members: Captain Hook; rivals: Old Guild" +
        " | Old Guild [guild] — Chartmakers; members: Mara Voss; rivals: Iron Company",
    );
    expect(res.block).not.toContain("Order of the Heron");
    expect(res.block).not.toContain("Secret: sell the charts");
    expect(res.chiclets.filter((c) => c.kind === "faction").map((c) => c.id)).toEqual([
      "faction:f-iron",
      "faction:f-guild",
    ]);
  });

  it("omits the line when nothing is relevant or the Bible is off", () => {
    expect(formatBibleForPromptWithChiclets(bible(), { contextText: "Pip ran." }).block).not.toContain(
      "Factions:",
    );
    expect(
      formatBibleForPromptWithChiclets(bible(), { contextText: "Iron Company", enabled: false }).block,
    ).toBe("");
  });

  it("no doubled punctuation before the next part", () => {
    const d = bible();
    d.factions[1]!.description = "Chartmakers.";
    const res = formatBibleForPromptWithChiclets(d, { contextText: "Old Guild" });
    expect(res.block).toContain("Old Guild [guild] — Chartmakers; members: Mara Voss");
  });

  it("hides a faction's description when that field is hidden from AI", () => {
    const d = bible();
    d.factions[0]!.aiHiddenFields = ["description", "goals"];
    const res = formatBibleForPromptWithChiclets(d, { contextText: "Iron Company" });
    expect(res.block).toContain("Factions: Iron Company [company] (aka the Company); members: Captain Hook; rivals: Old Guild");
    expect(res.block).not.toContain("Sellswords");
  });

  it("does not name excluded characters or factions in member / rival lists", () => {
    const res = formatBibleForPromptWithChiclets(bible(), {
      contextText: "The Iron Company rode in.",
      excludeIds: ["character:c-hook", "faction:f-guild"],
    });
    expect(res.block).toContain("Factions: Iron Company [company]");
    expect(res.block).not.toContain("Captain Hook");
    expect(res.block).not.toContain("Old Guild");
  });

  it("the inventory chiclets list every named faction", () => {
    expect(buildBibleChiclets(bible()).filter((c) => c.kind === "faction").map((c) => c.label)).toEqual([
      "Iron Company",
      "Old Guild",
      "Order of the Heron",
    ]);
  });
});
