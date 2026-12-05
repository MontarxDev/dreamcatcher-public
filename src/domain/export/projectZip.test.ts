import { describe, expect, it } from "vitest";
import {
  assertNoSecrets,
  buildProjectZipPayload,
  decodeProjectZip,
  encodeProjectZip,
  suggestedExportFilename,
  scanSecrets,
} from "@/domain/export/buildProjectZip";
import { emptyStoryBibleData, parseBibleData } from "@/domain/bible/types";

const sampleInput = {
  project: {
    id: "p1",
    name: "Test Novel",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
  },
  documents: [
    {
      id: "d1",
      projectId: "p1",
      parentId: null,
      title: "Chapter 1",
      kind: "document",
      body: "<p>Hello</p>",
      sortOrder: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  storyBible: { enabled: true, data: emptyStoryBibleData() },
  history: [
    {
      id: "h1",
      projectId: "p1",
      tool: "write",
      label: "Write",
      promptSummary: "hi",
      content: "Once upon a time",
      status: "complete" as const,
      chiclets: [],
      removedChicletIds: [],
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  canvas: [],
  storyTools: { favorites: [], pinnedIds: [] },
};

describe("project zip", () => {
  it("round-trips project without secrets", () => {
    const payload = buildProjectZipPayload(sampleInput);
    const bytes = encodeProjectZip(payload);
    const { payload: back } = decodeProjectZip(bytes);
    expect(back.project.name).toBe("Test Novel");
    expect(back.documents).toHaveLength(1);
    expect(back.documents[0]?.body).toBe("<p>Hello</p>");
    expect(JSON.stringify(back)).not.toMatch(/api[_-]?key/i);
  });

  it("strips data-URL images from history", () => {
    const payload = buildProjectZipPayload({
      ...sampleInput,
      history: [
        {
          ...sampleInput.history[0]!,
          kind: "image",
          imageUrl: "data:image/png;base64,AAAA",
          tool: "visualize",
        },
      ],
    });
    expect(payload.history[0]?.imageUrl).toBeUndefined();
  });

  it("includes images/ folder when bundle provided", () => {
    const payload = buildProjectZipPayload(sampleInput);
    const bytes = encodeProjectZip(payload, {
      index: {
        projectId: "p1",
        images: [
          {
            id: "img-1",
            projectId: "p1",
            title: "Portrait",
            source: "portrait",
            createdAt: "2026-01-01T00:00:00.000Z",
            mime: "image/png",
            ext: "png",
          },
        ],
      },
      files: [
        {
          id: "img-1",
          ext: "png",
          base64: btoa("fakepng"),
        },
      ],
    });
    const { images } = decodeProjectZip(bytes);
    expect(images?.index.images).toHaveLength(1);
    expect(images?.files[0]?.id).toBe("img-1");
    expect(atob(images!.files[0]!.base64)).toBe("fakepng");
  });

  it("assertNoSecrets rejects real secret shapes / secret-like JSON fields", () => {
    expect(() =>
      assertNoSecrets(JSON.stringify({ apiKey: "xai-secret-value-here" })),
    ).toThrow(/forbidden secret/i);
    expect(() =>
      assertNoSecrets('token sk-live-abcdefghijklmnopqrstuv'),
    ).toThrow(/forbidden secret/i);
    expect(() => assertNoSecrets("path secrets.json leaked")).toThrow(
      /forbidden secret/i,
    );
    expect(() =>
      assertNoSecrets("sk-ant-api03-abcdefghijklmnopqrstuvwxyz"),
    ).toThrow(/forbidden secret/i);
    expect(() =>
      assertNoSecrets("sk-proj-abcdefghijklmnopqrstuvwxyz012345"),
    ).toThrow(/forbidden secret/i);
    expect(() =>
      assertNoSecrets("AIzaSyA-abcdefghijklmnopqrstuvwx"),
    ).toThrow(/forbidden secret/i);
    expect(() =>
      assertNoSecrets(JSON.stringify({ anthropic: "sk-ant-leaked-key-value" })),
    ).toThrow(/forbidden secret/i);
  });

  it("assertNoSecrets soft-warns prose-like false positives without hard-block", () => {
    const dialogue =
      'She whispered, "Authorization denied." He asked where the api key was hidden.';
    const soft = assertNoSecrets(dialogue);
    expect(soft.length).toBeGreaterThan(0);
    expect(soft.some((s) => /Authorization|api key/i.test(s))).toBe(true);

    // Fiction chapter body with those strings must still encode
    const payload = buildProjectZipPayload({
      ...sampleInput,
      documents: [
        {
          ...sampleInput.documents[0]!,
          body: `<p>${dialogue}</p>`,
        },
      ],
    });
    expect(() => encodeProjectZip(payload)).not.toThrow();
  });

  it("scanSecrets splits hard vs soft matches", () => {
    const prose = scanSecrets('"Authorization denied," she said.');
    expect(prose.hardMatches).toEqual([]);
    expect(prose.softMatches.length).toBeGreaterThan(0);

    const hard = scanSecrets(
      JSON.stringify({ apiKey: "xai-ABCDEFGHIJKLMNOP" }),
    );
    expect(hard.hardMatches.length).toBeGreaterThan(0);
  });

  it("encodeProjectZip filters soft-deleted images", () => {
    const payload = buildProjectZipPayload(sampleInput);
    const bytes = encodeProjectZip(payload, {
      index: {
        projectId: "p1",
        images: [
          {
            id: "img-live",
            projectId: "p1",
            title: "Live",
            source: "upload",
            createdAt: "2026-01-01T00:00:00.000Z",
            mime: "image/png",
            ext: "png",
          },
          {
            id: "img-dead",
            projectId: "p1",
            title: "Trashed",
            source: "upload",
            createdAt: "2026-01-01T00:00:00.000Z",
            mime: "image/png",
            ext: "png",
            deletedAt: "2026-01-02T00:00:00.000Z",
          },
        ],
      },
      files: [
        { id: "img-live", ext: "png", base64: btoa("live") },
        { id: "img-dead", ext: "png", base64: btoa("dead") },
      ],
    });
    const { images } = decodeProjectZip(bytes);
    expect(images?.index.images).toHaveLength(1);
    expect(images?.index.images[0]?.id).toBe("img-live");
    expect(images?.files.map((f) => f.id)).toEqual(["img-live"]);
  });

  it("includes optional draft, worldMap, and seriesMembership when provided", () => {
    const payload = buildProjectZipPayload({
      ...sampleInput,
      draft: {
        scenes: [
          {
            id: "sc1",
            title: "Opening",
            pov: "Hero",
            tense: "past",
            location: "Town",
            beat: "Arrive",
          },
        ],
        extraInstructions: "Keep it moody",
        proseMode: "muse-1.5",
      },
      worldMap: {
        nodes: [{ locationId: "loc1", x: 10, y: 20 }],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
        backgroundOpacity: 0.45,
        backgroundLocked: true,
        journeys: [],
        showJourney: true,
      },
      seriesMembership: {
        seriesId: "ser1",
        seriesName: "Saga",
        order: 0,
      },
    });
    expect(payload.draft?.scenes).toHaveLength(1);
    expect(payload.worldMap?.nodes[0]?.locationId).toBe("loc1");
    expect(payload.seriesMembership?.seriesName).toBe("Saga");
    const bytes = encodeProjectZip(payload);
    const { payload: back } = decodeProjectZip(bytes);
    expect(back.draft?.scenes[0]?.title).toBe("Opening");
    expect(back.worldMap?.nodes).toHaveLength(1);
    expect(back.seriesMembership?.order).toBe(0);
  });

  it("omits empty optional draft/series fields", () => {
    const payload = buildProjectZipPayload(sampleInput);
    expect(payload.draft).toBeUndefined();
    expect(payload.worldMap).toBeUndefined();
    expect(payload.seriesMembership).toBeUndefined();
  });

  it("story tools are code-only: never exports custom prompt templates", () => {
    const payload = buildProjectZipPayload(sampleInput);
    expect(payload.storyTools).toEqual({ favorites: [], pinnedIds: [] });
    expect((payload.storyTools as Record<string, unknown>).custom).toBeUndefined();
    expect((payload as unknown as { plugins?: unknown }).plugins).toBeUndefined();
    expect(JSON.stringify(payload)).not.toMatch(/promptTemplate/);
  });

  it("story tools export filters favorites/pinnedIds to known builtin ids only", () => {
    const payload = buildProjectZipPayload({
      ...sampleInput,
      storyTools: {
        favorites: ["beta-reader", "custom:evil-template", "not-a-real-id"],
        pinnedIds: ["title-ideas", "custom:another-one"],
      },
    });
    expect(payload.storyTools.favorites).toEqual(["beta-reader"]);
    expect(payload.storyTools.pinnedIds).toEqual(["title-ideas"]);
  });

  it("story tools favorites/pinnedIds round-trip through encode/decode", () => {
    const payload = buildProjectZipPayload({
      ...sampleInput,
      storyTools: {
        favorites: ["beta-reader", "title-ideas"],
        pinnedIds: ["plot-holes"],
      },
    });
    const bytes = encodeProjectZip(payload);
    const { payload: back } = decodeProjectZip(bytes);
    expect(back.storyTools.favorites.sort()).toEqual(
      ["beta-reader", "title-ideas"].sort(),
    );
    expect(back.storyTools.pinnedIds).toEqual(["plot-holes"]);
  });
});

describe("project zip: filename", () => {
  it("suggests a .zip export name", () => {
    expect(suggestedExportFilename("Night Book")).toBe("Night_Book.zip");
  });
});

describe("project zip: location aliases (review M7)", () => {
  it("export → import → save → load keeps location aliases", () => {
    const data = emptyStoryBibleData();
    data.world.locations = [
      { id: "l1", name: "Old Harbor", notes: "Docks.", aliases: ["the Docks", "Harbor Row"] },
      { id: "l2", name: "Mill", notes: "" },
    ];
    const payload = buildProjectZipPayload({ ...sampleInput, storyBible: { enabled: true, data } });
    const { payload: back } = decodeProjectZip(encodeProjectZip(payload));
    // Import stores the Bible JSON; the next load parses (migrates) it.
    const reloaded = parseBibleData(JSON.stringify(back.storyBible.data));
    expect(reloaded.world.locations).toEqual(data.world.locations);
    expect("aliases" in reloaded.world.locations[1]!).toBe(false);
  });

  it("an old archive without location aliases imports unchanged", () => {
    const old = { ...emptyStoryBibleData() };
    old.world.locations = [{ id: "l1", name: "Old Harbor", notes: "" }];
    const payload = buildProjectZipPayload({ ...sampleInput, storyBible: { enabled: true, data: old } });
    const { payload: back } = decodeProjectZip(encodeProjectZip(payload));
    const reloaded = parseBibleData(JSON.stringify(back.storyBible.data));
    expect(reloaded.world.locations).toEqual([{ id: "l1", name: "Old Harbor", notes: "" }]);
  });
});
