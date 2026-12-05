import { describe, expect, it } from "vitest";
import {
  applyKeeperPin,
  applyKeeperVote,
  cardsAfterSessionHistoryClear,
  countBrainstormKeepers,
  extractKeepersForPersist,
  filterHistoryForView,
  isBrainstormDismissed,
  isBrainstormIdeaCard,
  isBrainstormKeeper,
  KEEPERS_PERSIST_VERSION,
  MAX_PERSISTED_KEEPERS,
  mergePersistedKeepersIntoCards,
  nextThumbs,
  normalizeKeepersPayload,
  parseKeepers,
  persistedKeeperToHistoryCard,
  serializeKeepers,
  type KeeperPersistSource,
} from "./brainstormKeepers";

const idea = (
  over: Partial<KeeperPersistSource> = {},
): KeeperPersistSource => ({
  id: "1",
  tool: "brainstorm",
  status: "complete",
  content: "A hidden river under the city",
  thumbs: null as "up" | "down" | null,
  pinned: false,
  projectId: "proj-1",
  label: "Brainstorm",
  promptSummary: "idea",
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

describe("brainstormKeepers", () => {
  it("identifies complete brainstorm ideas only", () => {
    expect(isBrainstormIdeaCard(idea())).toBe(true);
    expect(isBrainstormIdeaCard(idea({ status: "pending" }))).toBe(false);
    expect(isBrainstormIdeaCard(idea({ tool: "write" }))).toBe(false);
  });

  it("keeper requires thumbs up or pin and content", () => {
    expect(isBrainstormKeeper(idea())).toBe(false);
    expect(isBrainstormKeeper(idea({ thumbs: "up" }))).toBe(true);
    expect(isBrainstormKeeper(idea({ pinned: true }))).toBe(true);
    expect(isBrainstormKeeper(idea({ thumbs: "up", content: "  " }))).toBe(
      false,
    );
    expect(isBrainstormKeeper(idea({ thumbs: "down" }))).toBe(false);
  });

  it("dismissed is thumbs down brainstorm", () => {
    expect(isBrainstormDismissed(idea({ thumbs: "down" }))).toBe(true);
    expect(isBrainstormDismissed(idea({ thumbs: "up" }))).toBe(false);
  });

  it("nextThumbs toggles same vote off", () => {
    expect(nextThumbs(null, "up")).toBe("up");
    expect(nextThumbs("up", "up")).toBe(null);
    expect(nextThumbs("up", "down")).toBe("down");
    expect(nextThumbs("down", "up")).toBe("up");
  });

  it("applyKeeperVote keep pins and dismiss unpins", () => {
    expect(applyKeeperVote({ thumbs: null, pinned: false }, "up")).toEqual({
      thumbs: "up",
      pinned: true,
    });
    expect(applyKeeperVote({ thumbs: "up", pinned: true }, "up")).toEqual({
      thumbs: null,
      pinned: false,
    });
    expect(applyKeeperVote({ thumbs: null, pinned: false }, "down")).toEqual({
      thumbs: "down",
      pinned: false,
    });
    expect(applyKeeperVote({ thumbs: "up", pinned: true }, "down")).toEqual({
      thumbs: "down",
      pinned: false,
    });
  });

  it("applyKeeperPin keeps thumbs in sync", () => {
    expect(applyKeeperPin({ thumbs: null, pinned: false }, true)).toEqual({
      thumbs: "up",
      pinned: true,
    });
    expect(applyKeeperPin({ thumbs: "up", pinned: true }, false)).toEqual({
      thumbs: null,
      pinned: false,
    });
  });

  it("filterHistoryForView keepers and hide dismissed", () => {
    const cards = [
      idea({ id: "a", thumbs: "up" }),
      idea({ id: "b", thumbs: "down" }),
      idea({ id: "c" }),
      idea({ id: "d", tool: "write", content: "prose" }),
    ];
    expect(filterHistoryForView(cards, { filter: "keepers" }).map((c) => c.id)).toEqual(
      ["a"],
    );
    expect(
      filterHistoryForView(cards, { filter: "all", hideDismissed: true }).map(
        (c) => c.id,
      ),
    ).toEqual(["a", "c", "d"]);
    expect(
      filterHistoryForView(cards, { filter: "all", hideDismissed: false }).map(
        (c) => c.id,
      ),
    ).toEqual(["a", "b", "c", "d"]);
  });

  it("countBrainstormKeepers", () => {
    expect(
      countBrainstormKeepers([
        idea({ thumbs: "up" }),
        idea({ pinned: true, id: "2" }),
        idea({ thumbs: "down", id: "3" }),
      ]),
    ).toBe(2);
  });

  it("cardsAfterSessionHistoryClear keeps durable keepers only", () => {
    const cards = [
      idea({ id: "keep-up", thumbs: "up", pinned: true }),
      idea({ id: "keep-pin", pinned: true, thumbs: null }),
      idea({ id: "dismissed", thumbs: "down" }),
      idea({ id: "neutral" }),
      idea({ id: "write", tool: "write", content: "prose", thumbs: "up" }),
      idea({ id: "pending", status: "pending", thumbs: "up" }),
    ];
    const retained = cardsAfterSessionHistoryClear(cards);
    expect(retained.map((c) => c.id)).toEqual(["keep-up", "keep-pin"]);
    // partialize after clear must still snapshot those keepers (not []).
    expect(extractKeepersForPersist(retained).map((k) => k.id)).toEqual([
      "keep-up",
      "keep-pin",
    ]);
  });

  it("cardsAfterSessionHistoryClear empty when no keepers", () => {
    expect(
      cardsAfterSessionHistoryClear([
        idea({ id: "a" }),
        idea({ id: "b", thumbs: "down" }),
      ]),
    ).toEqual([]);
  });
});

describe("brainstormKeepers persist (serialize/parse)", () => {
  it("extractKeepersForPersist keeps only thumbs-up / pinned brainstorm ideas", () => {
    const cards = [
      idea({ id: "a", thumbs: "up", pinned: true }),
      idea({ id: "b", thumbs: "down" }),
      idea({ id: "c" }),
      idea({ id: "d", tool: "write", content: "prose", thumbs: "up" }),
      idea({ id: "e", pinned: true, thumbs: null }),
    ];
    expect(extractKeepersForPersist(cards).map((k) => k.id)).toEqual([
      "a",
      "e",
    ]);
  });

  it("serializeKeepers wraps versioned envelope; empty when no keepers", () => {
    const empty = JSON.parse(serializeKeepers([]));
    expect(empty).toEqual({ v: KEEPERS_PERSIST_VERSION, keepers: [] });

    const withNoise = JSON.parse(
      serializeKeepers([
        idea({ id: "x", thumbs: "down" }),
        idea({ id: "y", tool: "rewrite", content: "z" }),
      ]),
    );
    expect(withNoise.keepers).toEqual([]);
  });

  it("serialize/parse round-trips keeper thumbs and pin", () => {
    const cards = [
      idea({
        id: "k1",
        thumbs: "up",
        pinned: true,
        content: "Dragon in the library",
        brainstormCategory: "characters",
        label: "Brainstorm · Characters",
      }),
      idea({ id: "k2", pinned: true, thumbs: null, content: "Clock tower" }),
    ];
    const raw = serializeKeepers(cards);
    const parsed = parseKeepers(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      id: "k1",
      thumbs: "up",
      pinned: true,
      content: "Dragon in the library",
      brainstormCategory: "characters",
      tool: "brainstorm",
      status: "complete",
      projectId: "proj-1",
    });
    expect(parsed[1]).toMatchObject({
      id: "k2",
      pinned: true,
      content: "Clock tower",
    });
  });

  it("parseKeepers migrates gracefully on empty/invalid input", () => {
    expect(parseKeepers(null)).toEqual([]);
    expect(parseKeepers(undefined)).toEqual([]);
    expect(parseKeepers("")).toEqual([]);
    expect(parseKeepers("not-json")).toEqual([]);
    expect(parseKeepers("null")).toEqual([]);
    expect(parseKeepers("[]")).toEqual([]);
    expect(parseKeepers("{}")).toEqual([]);
    expect(parseKeepers(JSON.stringify({ v: 1, keepers: "nope" }))).toEqual(
      [],
    );
  });

  it("normalizeKeepersPayload accepts envelope, {cards}, or bare array", () => {
    const snap = {
      id: "z",
      projectId: null,
      tool: "brainstorm",
      label: "Brainstorm",
      promptSummary: "",
      content: "idea text",
      status: "complete",
      createdAt: "2026-02-01T00:00:00.000Z",
      thumbs: "up",
      pinned: true,
      kind: "text",
    };
    expect(normalizeKeepersPayload({ v: 1, keepers: [snap] }).map((k) => k.id)).toEqual(
      ["z"],
    );
    expect(normalizeKeepersPayload({ cards: [snap] }).map((k) => k.id)).toEqual(
      ["z"],
    );
    expect(normalizeKeepersPayload([snap]).map((k) => k.id)).toEqual(["z"]);
  });

  it("normalize drops non-keepers, blank content, and non-brainstorm tools", () => {
    const rows = [
      {
        id: "ok",
        content: "kept",
        thumbs: "up",
        pinned: true,
        tool: "brainstorm",
      },
      { id: "blank", content: "   ", thumbs: "up", pinned: true },
      { id: "down", content: "nope", thumbs: "down", pinned: false },
      { id: "write", content: "x", thumbs: "up", tool: "write" },
      { id: 99, content: "bad id", thumbs: "up" },
    ];
    expect(normalizeKeepersPayload({ keepers: rows }).map((k) => k.id)).toEqual(
      ["ok"],
    );
  });

  it("extractKeepersForPersist caps at MAX_PERSISTED_KEEPERS", () => {
    const many = Array.from({ length: MAX_PERSISTED_KEEPERS + 25 }, (_, i) =>
      idea({ id: `k${i}`, thumbs: "up", content: `idea ${i}` }),
    );
    expect(extractKeepersForPersist(many)).toHaveLength(MAX_PERSISTED_KEEPERS);
  });

  it("persistedKeeperToHistoryCard restores usable history card shape", () => {
    const [snap] = extractKeepersForPersist([
      idea({ id: "h1", thumbs: "up", pinned: true, content: "Moon bridge" }),
    ]);
    const card = persistedKeeperToHistoryCard(snap);
    expect(card).toMatchObject({
      id: "h1",
      tool: "brainstorm",
      status: "complete",
      content: "Moon bridge",
      thumbs: "up",
      pinned: true,
      chiclets: [],
      removedChicletIds: [],
      kind: "text",
    });
    expect(isBrainstormKeeper(card)).toBe(true);
  });

  it("mergePersistedKeepersIntoCards prefers session cards and appends missing keepers", () => {
    const session = [
      idea({
        id: "live",
        thumbs: "up",
        pinned: true,
        content: "session version",
        label: "Live",
      }),
      idea({ id: "ephemeral", content: "not a keeper" }),
    ];
    const persisted = extractKeepersForPersist([
      idea({
        id: "live",
        thumbs: "up",
        pinned: true,
        content: "stale persisted",
        label: "Stale",
      }),
      idea({
        id: "restored",
        thumbs: "up",
        pinned: true,
        content: "from last session",
      }),
    ]);
    const merged = mergePersistedKeepersIntoCards(session, persisted);
    expect(merged.map((c) => c.id)).toEqual(["live", "ephemeral", "restored"]);
    expect(merged.find((c) => c.id === "live")?.content).toBe("session version");
    expect(merged.find((c) => c.id === "restored")?.content).toBe(
      "from last session",
    );
  });

  it("serialized payload does not include secret-like fields", () => {
    const raw = serializeKeepers([
      idea({
        id: "safe",
        thumbs: "up",
        pinned: true,
        content: "Plot twist",
      }),
    ]);
    expect(raw.toLowerCase()).not.toMatch(/api[_-]?key|password|secret|token/);
    const parsed = JSON.parse(raw) as { keepers: Array<Record<string, unknown>> };
    const keys = Object.keys(parsed.keepers[0] ?? {}).sort();
    expect(keys).not.toContain("apiKey");
    expect(keys).not.toContain("authorization");
  });
});


describe("live-pass 6648a8a: History is scoped to the open project", () => {
  // A pinned Brainstorm keeper from "Vortex Builders" showed (with Use in
  // scene / Add to Bible) inside "The Lanterns of Port Ashen".
  const other = {
    id: "k-other",
    projectId: "vortex",
    tool: "brainstorm",
    status: "complete",
    content: "Plot beat: rival engineer sabotages the prototype",
    thumbs: "up" as const,
    pinned: true,
  };
  const mine = { ...other, id: "k-mine", projectId: "lanterns", content: "Mara keeps the charts" };
  const loose = { id: "c-loose", projectId: null, tool: "rewrite", status: "complete", content: "x" };

  it("filterHistoryForView drops cards from other projects (All and Keepers)", () => {
    const cards = [other, mine, loose];
    expect(
      filterHistoryForView(cards, { filter: "all", hideDismissed: false, projectId: "lanterns" }).map((c) => c.id),
    ).toEqual(["k-mine", "c-loose"]);
    expect(
      filterHistoryForView(cards, { filter: "keepers", projectId: "lanterns" }).map((c) => c.id),
    ).toEqual(["k-mine"]);
  });

  it("countBrainstormKeepers counts only the open project's keepers", () => {
    expect(countBrainstormKeepers([other, mine], "lanterns")).toBe(1);
    expect(countBrainstormKeepers([other, mine])).toBe(2);
  });
});
