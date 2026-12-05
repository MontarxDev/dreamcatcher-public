import { beforeEach, describe, expect, it } from "vitest";
import {
  chatBibleFormatOptions,
  contentHash,
  getCachedFormattedBible,
  resolveChatBibleBlock,
  resetChatBibleCachesForTests,
} from "@/domain/chat/chatBibleContext";

describe("chatBibleContext", () => {
  beforeEach(() => {
    resetChatBibleCachesForTests();
  });

  it("defaults to slim format options", () => {
    expect(chatBibleFormatOptions()).toEqual({
      mode: "slim",
      maxWords: 900,
    });
    expect(chatBibleFormatOptions({ fullBible: true })).toEqual({
      mode: "full",
      maxWords: 1500,
    });
  });

  it("contentHash is stable for same text", () => {
    expect(contentHash("hello bible")).toBe(contentHash("hello bible"));
    expect(contentHash("a")).not.toBe(contentHash("b"));
  });

  it("includes full bible block on first turn", () => {
    const block = "Current characters: Ada";
    const r = resolveChatBibleBlock({
      enabled: true,
      formattedBlock: block,
      blockHash: contentHash(block),
      previousThreadHash: null,
      hasPriorTurns: false,
    });
    expect(r.reused).toBe(false);
    expect(r.systemBibleSection).toContain(block);
    expect(r.systemBibleSection).toMatch(/^Story Bible:\n/);
    expect(r.nextThreadHash).toBe(contentHash(block));
  });

  it("always injects full bible even when hash matches prior turn", () => {
    const block = "Current characters: Ada";
    const hash = contentHash(block);
    const r = resolveChatBibleBlock({
      enabled: true,
      formattedBlock: block,
      blockHash: hash,
      previousThreadHash: hash,
      hasPriorTurns: true,
    });
    expect(r.reused).toBe(false);
    expect(r.systemBibleSection).toContain("Ada");
    expect(r.systemBibleSection).toBe(`Story Bible:\n${block}`);
    expect(r.systemBibleSection).not.toMatch(/unchanged/i);
    expect(r.nextThreadHash).toBe(hash);
  });

  it("injects full bible when content changes", () => {
    const block = "Current characters: Bob";
    const r = resolveChatBibleBlock({
      enabled: true,
      formattedBlock: block,
      blockHash: contentHash(block),
      previousThreadHash: contentHash("old"),
      hasPriorTurns: true,
    });
    expect(r.reused).toBe(false);
    expect(r.systemBibleSection).toContain("Bob");
    expect(r.nextThreadHash).toBe(contentHash(block));
  });

  it("returns off/empty section when disabled or empty", () => {
    expect(
      resolveChatBibleBlock({
        enabled: false,
        formattedBlock: "x",
        blockHash: "h",
        hasPriorTurns: false,
      }).systemBibleSection,
    ).toBe("Story Bible: (off or empty)");
    expect(
      resolveChatBibleBlock({
        enabled: true,
        formattedBlock: "   ",
        blockHash: "h",
        hasPriorTurns: false,
      }).reused,
    ).toBe(false);
  });

  it("caches formatted bible by key", () => {
    let calls = 0;
    const a = getCachedFormattedBible("k1", () => {
      calls += 1;
      return "block-a";
    });
    const b = getCachedFormattedBible("k1", () => {
      calls += 1;
      return "block-b-should-not-run";
    });
    expect(a).toBe("block-a");
    expect(b).toBe("block-a");
    expect(calls).toBe(1);
  });
});
