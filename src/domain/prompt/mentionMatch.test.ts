import { describe, expect, it } from "vitest";
import {
  isEntityMentioned,
  isNameMentioned,
} from "@/domain/prompt/mentionMatch";

describe("isNameMentioned", () => {
  it("matches whole-token name case-insensitively", () => {
    expect(isNameMentioned("Barbara walked in.", "Barbara")).toBe(true);
    expect(isNameMentioned("barbara walked in.", "Barbara")).toBe(true);
  });

  it("matches multi-word names", () => {
    expect(
      isNameMentioned("Then Barbara Helm arrived.", "Barbara Helm"),
    ).toBe(true);
  });

  it("does not match mid-word", () => {
    expect(isNameMentioned("The cabin was dark.", "cab")).toBe(false);
    expect(isNameMentioned("Annabelle smiled.", "Anna")).toBe(false);
  });

  it("ignores short needles", () => {
    expect(isNameMentioned("I am here.", "I")).toBe(false);
    expect(isNameMentioned("ab test", "ab")).toBe(true);
  });

  it("returns false on empty context", () => {
    expect(isNameMentioned("", "Barbara")).toBe(false);
    expect(isNameMentioned("   ", "Barbara")).toBe(false);
  });
});

describe("isEntityMentioned", () => {
  it("matches name or alias", () => {
    expect(
      isEntityMentioned("Barb slipped away.", "Barbara Helm", ["Barb", "Helm"]),
    ).toBe(true);
    expect(
      isEntityMentioned("Nobody here.", "Barbara Helm", ["Barb"]),
    ).toBe(false);
  });
});
