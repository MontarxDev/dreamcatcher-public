import { describe, expect, it } from "vitest";
import {
  HISTORY_RETENTION_DAYS,
  MAX_PERSISTED_HISTORY_BYTES,
  MAX_PERSISTED_HISTORY_CARDS,
  MAX_PERSISTED_CARD_CHARS,
  extractHistoryForPersist,
  isPersistableHistoryCard,
  normalizeHistoryPayload,
} from "./historyPersist";
import type { HistoryCard } from "./types";

const NOW = Date.parse("2026-10-01T12:00:00.000Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

const card = (over: Partial<HistoryCard> = {}): HistoryCard => ({
  id: "c1",
  projectId: "p1",
  tool: "rewrite",
  label: "Rewrite",
  promptSummary: "tighten",
  content: "She crossed the marsh at dusk.",
  status: "complete",
  chiclets: [],
  removedChicletIds: [],
  createdAt: daysAgo(1),
  beforeSnippet: "She walked across the marsh.",
  sourceFrom: 10,
  sourceTo: 38,
  sourceDocumentId: "d1",
  thumbs: null,
  pinned: false,
  kind: "text",
  ...over,
});

describe("isPersistableHistoryCard", () => {
  it("keeps complete text cards", () => {
    expect(isPersistableHistoryCard(card())).toBe(true);
  });
  it("never persists pending / error / cancelled / empty / image cards", () => {
    expect(isPersistableHistoryCard(card({ status: "pending" }))).toBe(false);
    expect(isPersistableHistoryCard(card({ status: "error", error: "x" }))).toBe(false);
    expect(isPersistableHistoryCard(card({ status: "cancelled" }))).toBe(false);
    expect(isPersistableHistoryCard(card({ content: "  " }))).toBe(false);
    expect(
      isPersistableHistoryCard(card({ kind: "image", imageUrl: "data:image/png;base64,AAAA", content: "" })),
    ).toBe(false);
  });
  it("skips dismissed (thumbs-down) brainstorm ideas", () => {
    expect(isPersistableHistoryCard(card({ tool: "brainstorm", thumbs: "down" }))).toBe(false);
  });
  it("skips cards whose content is over the per-card cap (never truncates)", () => {
    expect(
      isPersistableHistoryCard(card({ content: "x".repeat(MAX_PERSISTED_CARD_CHARS + 1) })),
    ).toBe(false);
  });
});

describe("extractHistoryForPersist", () => {
  it("persists un-kept cards with their action fields (snippet, range, document)", () => {
    const out = extractHistoryForPersist([card()], NOW);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      id: "c1",
      tool: "rewrite",
      content: "She crossed the marsh at dusk.",
      beforeSnippet: "She walked across the marsh.",
      sourceFrom: 10,
      sourceTo: 38,
      sourceDocumentId: "d1",
      projectId: "p1",
    });
  });

  it("whitelists fields: nothing Preview-related or unknown is saved", () => {
    const dirty = {
      ...card(),
      previewDecoration: { from: 1, to: 5, text: "PREVIEW TEXT" },
      activeAbort: new AbortController(),
      secret: "sk-should-not-persist",
    } as unknown as HistoryCard;
    const json = JSON.stringify(extractHistoryForPersist([dirty], NOW));
    expect(json).not.toContain("PREVIEW TEXT");
    expect(json).not.toContain("previewDecoration");
    expect(json).not.toContain("sk-should-not-persist");
    expect(json).not.toContain("activeAbort");
  });

  it("drops non-keepers older than the retention window but never keepers", () => {
    const old = daysAgo(HISTORY_RETENTION_DAYS + 1);
    const out = extractHistoryForPersist(
      [
        card({ id: "old", createdAt: old }),
        card({ id: "fresh", createdAt: daysAgo(2) }),
        card({ id: "old-keeper", tool: "brainstorm", thumbs: "up", pinned: true, createdAt: old }),
      ],
      NOW,
    );
    expect(out.map((c) => c.id).sort()).toEqual(["fresh", "old-keeper"]);
  });

  it("caps non-keepers (newest kept) and keeps every keeper on top of the cap", () => {
    const many: HistoryCard[] = [];
    for (let i = 0; i < MAX_PERSISTED_HISTORY_CARDS + 25; i++) {
      many.push(card({ id: `n${i}`, createdAt: new Date(NOW - i * 1000).toISOString() }));
    }
    many.push(card({ id: "k1", tool: "brainstorm", pinned: true, thumbs: "up", createdAt: daysAgo(20) }));
    const out = extractHistoryForPersist(many, NOW);
    const nonKeepers = out.filter((c) => c.id !== "k1");
    expect(nonKeepers).toHaveLength(MAX_PERSISTED_HISTORY_CARDS);
    expect(nonKeepers[0]!.id).toBe("n0");
    expect(nonKeepers.some((c) => c.id === `n${MAX_PERSISTED_HISTORY_CARDS + 24}`)).toBe(false);
    expect(out.some((c) => c.id === "k1")).toBe(true);
  });

  it("enforces a byte budget by dropping the OLDEST non-keepers first", () => {
    const big = "y".repeat(30_000);
    const cards = Array.from({ length: 60 }, (_, i) =>
      card({ id: `b${i}`, content: big, createdAt: new Date(NOW - i * 1000).toISOString() }),
    );
    const out = extractHistoryForPersist(cards, NOW);
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(MAX_PERSISTED_HISTORY_BYTES);
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThan(60);
    expect(out[0]!.id).toBe("b0");
  });
});

describe("normalizeHistoryPayload (load + migration)", () => {
  it("round-trips what extractHistoryForPersist wrote", () => {
    const saved = extractHistoryForPersist([card(), card({ id: "c2", tool: "expand" })], NOW);
    const back = normalizeHistoryPayload({ cards: JSON.parse(JSON.stringify(saved)) }, NOW);
    expect(back.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(back[0]).toMatchObject({ beforeSnippet: "She walked across the marsh.", sourceFrom: 10 });
    expect(back[0]!.chiclets).toEqual([]);
    expect(back[0]!.removedChicletIds).toEqual([]);
  });

  it("migrates the legacy keepers-only payload without losing a keeper", () => {
    const legacy = {
      cards: [
        {
          id: "k-old",
          projectId: "p1",
          tool: "brainstorm",
          label: "Brainstorm",
          promptSummary: "ideas",
          content: "A river under the city",
          status: "complete",
          createdAt: "1970-01-01T00:00:00.000Z", // epoch default — must NOT expire a keeper
          thumbs: "up",
          pinned: true,
          kind: "text",
        },
      ],
    };
    const back = normalizeHistoryPayload(legacy, NOW);
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ id: "k-old", pinned: true, thumbs: "up", tool: "brainstorm" });
  });

  it("also accepts the older {v, keepers} envelope and bare arrays", () => {
    const row = { id: "k", tool: "brainstorm", status: "complete", content: "x", thumbs: "up", pinned: true };
    expect(normalizeHistoryPayload({ v: 1, keepers: [row] }, NOW)).toHaveLength(1);
    expect(normalizeHistoryPayload([row], NOW)).toHaveLength(1);
  });

  it("drops junk rows, pending rows, expired non-keepers; never throws", () => {
    const rows = [
      null,
      42,
      { id: "" },
      { id: "p", tool: "rewrite", status: "pending", content: "x" },
      { id: "e", tool: "rewrite", status: "complete", content: "x", createdAt: daysAgo(400) },
      { id: "ok", tool: "rewrite", status: "complete", content: "fine", createdAt: daysAgo(1) },
    ];
    expect(normalizeHistoryPayload({ cards: rows }, NOW).map((c) => c.id)).toEqual(["ok"]);
    expect(normalizeHistoryPayload("garbage", NOW)).toEqual([]);
    expect(normalizeHistoryPayload(undefined, NOW)).toEqual([]);
  });

  it("a loaded status is always 'complete' even if storage was tampered", () => {
    const back = normalizeHistoryPayload(
      { cards: [{ id: "x", tool: "rewrite", status: "pending", content: "z", createdAt: daysAgo(1) }] },
      NOW,
    );
    expect(back).toEqual([]);
  });
});
