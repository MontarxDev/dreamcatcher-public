import { describe, expect, it } from "vitest";
import { migrateCharacter } from "@/domain/bible/types";
import {
  buildPortraitApiPrompt,
  defaultPortraitGenPrompt,
  isHumanSpecies,
  portraitHiddenConstraintSuffix,
  speciesImpliesHumanoid,
} from "@/domain/bible/characterRoles";
import {
  assignPrimaryPortrait,
  setPrimaryPortrait,
  unlinkPortrait,
} from "@/domain/bible/portraitGallery";
import { buildRefineImagePrompt } from "@/domain/images/types";

describe("isHumanSpecies", () => {
  it("treats blank and human tokens as human", () => {
    expect(isHumanSpecies("")).toBe(true);
    expect(isHumanSpecies("human")).toBe(true);
  });

  it("treats creature species as non-human", () => {
    expect(isHumanSpecies("dragon dog")).toBe(false);
    expect(isHumanSpecies("griffin")).toBe(false);
  });
});

describe("speciesImpliesHumanoid", () => {
  it("detects humanoid / furry / human hybrid in species", () => {
    expect(speciesImpliesHumanoid("humanoid wolf")).toBe(true);
    expect(speciesImpliesHumanoid("human hybrid")).toBe(true);
    expect(speciesImpliesHumanoid("dragon")).toBe(false);
  });
});

describe("defaultPortraitGenPrompt visible", () => {
  it("stays clean without anti-furry essay", () => {
    const c = migrateCharacter({
      id: "c1",
      name: "Bailey",
      species: "dragon dog",
      appearance: "brown striped fur",
    });
    const prompt = defaultPortraitGenPrompt(c);
    expect(prompt).toContain("Bailey");
    expect(prompt).toContain("Species: dragon dog");
    expect(prompt).toContain("brown striped fur");
    expect(prompt).not.toMatch(/not bipedal anthropomorphic/i);
    expect(prompt).not.toMatch(/furry-anthro/i);
    expect(prompt).not.toMatch(/Constraints:/i);
  });

  it("uses face framing for human", () => {
    const c = migrateCharacter({
      id: "c1",
      name: "Ada",
      species: "human",
    });
    expect(defaultPortraitGenPrompt(c)).toMatch(/Character reference portrait/i);
  });
});

describe("buildPortraitApiPrompt hidden suffix", () => {
  it("adds creature constraints when humanoidForm is false", () => {
    const c = migrateCharacter({
      id: "c1",
      name: "Bailey",
      species: "dragon",
      humanoidForm: false,
    });
    const api = buildPortraitApiPrompt(defaultPortraitGenPrompt(c), c);
    expect(api).toMatch(/Constraints:.*non-anthropomorphic/i);
    expect(api).toMatch(/no bipedal furry\/anthro/i);
  });

  it("allows anthro when humanoidForm is true", () => {
    const c = migrateCharacter({
      id: "c1",
      name: "Bailey",
      species: "dragon dog",
      humanoidForm: true,
    });
    const suffix = portraitHiddenConstraintSuffix(c);
    expect(suffix).toMatch(/humanoid\/anthro form OK/i);
    expect(suffix).not.toMatch(/non-anthropomorphic/i);
  });

  it("allows anthro when species implies humanoid", () => {
    const migrated = migrateCharacter({
      id: "c1",
      name: "Wolf",
      species: "humanoid wolf",
    });
    expect(migrated.humanoidForm).toBe(true); // migrate auto-on
    expect(
      portraitHiddenConstraintSuffix({
        humanoidForm: false,
        species: "humanoid wolf",
        appearance: "",
      }),
    ).toMatch(/humanoid\/anthro form OK/i);
  });
});

describe("migrateCharacter gallery + humanoid", () => {
  it("defaults humanoidForm false and empty gallery", () => {
    const c = migrateCharacter({ id: "c1", name: "Ada" });
    expect(c.humanoidForm).toBe(false);
    expect(c.portraitImageIds).toEqual([]);
  });

  it("seeds portraitImageIds from portraitImageId", () => {
    const c = migrateCharacter({
      id: "c1",
      name: "Ada",
      portraitImageId: "img-1",
    });
    expect(c.portraitImageId).toBe("img-1");
    expect(c.portraitImageIds).toEqual(["img-1"]);
  });

  it("sets humanoidForm when species implies it", () => {
    const c = migrateCharacter({
      id: "c1",
      species: "furry dragon",
    });
    expect(c.humanoidForm).toBe(true);
  });
});

describe("portraitGallery helpers", () => {
  it("assignPrimary keeps previous in gallery", () => {
    const next = assignPrimaryPortrait(
      { portraitImageId: "a", portraitImageIds: ["a"] },
      "b",
    );
    expect(next.portraitImageId).toBe("b");
    expect(next.portraitImageIds).toEqual(["b", "a"]);
  });

  it("setPrimary and unlink work", () => {
    const base = {
      portraitImageId: "b",
      portraitImageIds: ["b", "a", "c"],
    };
    expect(setPrimaryPortrait(base, "a").portraitImageId).toBe("a");
    expect(unlinkPortrait(base, "b").portraitImageIds).toEqual(["a", "c"]);
    expect(unlinkPortrait(base, "b").portraitImageId).toBe("a");
  });
});

describe("buildRefineImagePrompt", () => {
  it("stays visible-only: subject/species/feedback without Constraints suffix", () => {
    const prompt = buildRefineImagePrompt("prev", "greener eyes", {
      species: "dragon",
      name: "Smaug",
      humanoidForm: false,
    });
    expect(prompt).toContain("Subject: Smaug");
    expect(prompt).toContain("Species: dragon");
    expect(prompt).toContain("greener eyes");
    expect(prompt).toContain("Previous prompt");
    // Constraints applied once via buildPortraitApiPrompt at API time.
    expect(prompt).not.toMatch(/Constraints:/i);
    expect(prompt).not.toMatch(/not a humanoid bust, not furry-anthro/i);
  });

  it("does not double-apply constraints when wrapped with buildPortraitApiPrompt", () => {
    const c = migrateCharacter({
      id: "c1",
      name: "Smaug",
      species: "dragon",
      humanoidForm: false,
    });
    const visible = buildRefineImagePrompt("prev", "greener eyes", {
      species: c.species,
      name: c.name,
      humanoidForm: c.humanoidForm,
    });
    const api = buildPortraitApiPrompt(visible, c);
    const constraintHits = api.match(/Constraints:/gi) ?? [];
    expect(constraintHits.length).toBe(1);
    expect(api).toMatch(/Constraints:.*non-anthropomorphic/i);
  });
});
