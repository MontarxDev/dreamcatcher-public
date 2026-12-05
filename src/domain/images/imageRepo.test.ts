import { describe, expect, it, beforeEach } from "vitest";
import { imageRepoApi } from "@/domain/images/imageRepo";
import { buildRefineImagePrompt, parseDataUrl } from "@/domain/images/types";
import { migratePortraitDataUrls } from "@/domain/images/migratePortraits";
import { emptyStoryBibleData, migrateCharacter } from "@/domain/bible/types";
import { defaultPortraitGenPrompt } from "@/domain/bible/characterRoles";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("buildRefineImagePrompt", () => {
  it("includes previous prompt, feedback, and species without Constraints", () => {
    const prompt = buildRefineImagePrompt("a red dragon", "keep wings, greener", {
      species: "dragon",
      name: "Smaug",
      humanoidForm: false,
    });
    expect(prompt).toContain("Previous prompt");
    expect(prompt).toContain("a red dragon");
    expect(prompt).toContain("keep wings, greener");
    expect(prompt).toContain("Species: dragon");
    expect(prompt).toContain("Subject: Smaug");
    // Visible prompt only — constraints applied at API call time.
    expect(prompt).not.toMatch(/Constraints:/i);
  });
});

describe("defaultPortraitGenPrompt species", () => {
  it("injects species label without long anti-anthro essay", () => {
    const c = migrateCharacter({
      id: "c1",
      name: "Lyra",
      species: "elf",
      appearance: "silver hair",
    });
    const prompt = defaultPortraitGenPrompt(c);
    expect(prompt).toMatch(/Species: elf/i);
    expect(prompt).not.toMatch(/not bipedal anthropomorphic/i);
  });
});

describe("migrateCharacter species", () => {
  it("defaults missing species to empty string", () => {
    const c = migrateCharacter({ id: "c1", name: "Ada" });
    expect(c.species).toBe("");
  });
});

describe("imageRepoApi", () => {
  const projectId = "test-img-repo";

  beforeEach(async () => {
    const index = await imageRepoApi.list(projectId);
    for (const img of index.images) {
      if (!img.deletedAt) await imageRepoApi.delete(projectId, img.id);
      await imageRepoApi.purge(projectId, img.id);
    }
  });

  it("adds, soft-deletes, restores, and purges images", async () => {
    const meta = await imageRepoApi.save({
      projectId,
      title: "Test",
      source: "upload",
      dataUrl: TINY_PNG,
    });
    let index = await imageRepoApi.list(projectId);
    expect(index.images.some((i) => i.id === meta.id && !i.deletedAt)).toBe(
      true,
    );
    const url = await imageRepoApi.getDataUrl(projectId, meta.id);
    expect(parseDataUrl(url)?.mime).toBe("image/png");
    await imageRepoApi.delete(projectId, meta.id);
    index = await imageRepoApi.list(projectId);
    const soft = index.images.find((i) => i.id === meta.id);
    expect(soft?.deletedAt).toBeTruthy();
    await imageRepoApi.restore(projectId, meta.id);
    index = await imageRepoApi.list(projectId);
    expect(index.images.find((i) => i.id === meta.id)?.deletedAt).toBeFalsy();
    // A live image can't be purged; it must go to the Recycling Bin first.
    await expect(imageRepoApi.purge(projectId, meta.id)).rejects.toThrow(/Recycling Bin/);
    await imageRepoApi.delete(projectId, meta.id);
    await imageRepoApi.purge(projectId, meta.id);
    index = await imageRepoApi.list(projectId);
    expect(index.images.some((i) => i.id === meta.id)).toBe(false);
  });
});

describe("migratePortraitDataUrls", () => {
  it("moves portraitDataUrl into repo and clears the blob field", async () => {
    const projectId = "test-migrate-portraits";
    const data = emptyStoryBibleData();
    data.characters = [
      migrateCharacter({
        id: "c1",
        name: "Ada",
        portraitDataUrl: TINY_PNG,
      }),
    ];
    const next = await migratePortraitDataUrls(projectId, data);
    expect(next.characters[0]?.portraitImageId).toBeTruthy();
    expect(next.characters[0]?.portraitDataUrl).toBeUndefined();
    const url = await imageRepoApi.getDataUrl(
      projectId,
      next.characters[0]!.portraitImageId!,
    );
    expect(url.startsWith("data:image/")).toBe(true);
  });
});
