import { describe, expect, it } from "vitest";
import {
  buildContinuityPrompt,
  CONTINUITY_SYSTEM,
  sanitizeContinuityNotes,
  windowPassage,
} from "@/domain/tools/buildContinuityPrompt";

describe("buildContinuityPrompt", () => {
  it("windows long passages", () => {
    const words = Array.from({ length: 2000 }, (_, i) => `w${i}`).join(" ");
    const w = windowPassage(words, 100);
    expect(w.split(" ")).toHaveLength(100);
    expect(w.startsWith("w1900")).toBe(true);
  });

  it("builds user prompt with check-only instruction", () => {
    const p = buildContinuityPrompt("Ada walked into London.", {
      hasBibleHint: true,
    });
    expect(p).toContain("Do not rewrite");
    expect(p).toContain("Ada walked into London.");
    expect(p).toContain("Story Bible");
    expect(CONTINUITY_SYSTEM).toContain("Do not rewrite the passage");
  });

  it("CONTINUITY_SYSTEM requires None found and forbids inventing ids", () => {
    expect(CONTINUITY_SYSTEM).toContain("None found.");
    expect(CONTINUITY_SYSTEM).toContain("No continuity issues found.");
    expect(CONTINUITY_SYSTEM.toLowerCase()).toMatch(/uuid|raw document ids|internal metadata/);
    expect(CONTINUITY_SYSTEM).toMatch(/[Nn]ever invent/);
  });

  it("CONTINUITY_SYSTEM allows clean lead only when every section is None found (SS-CONT-001)", () => {
    expect(CONTINUITY_SYSTEM).toMatch(
      /No continuity issues found[\s\S]*ONLY|ONLY[\s\S]*No continuity issues found/i,
    );
    expect(CONTINUITY_SYSTEM.toLowerCase()).toMatch(
      /every section|all sections|each section/,
    );
    expect(CONTINUITY_SYSTEM.toLowerCase()).toMatch(
      /do not (use|lead with)|must not|never (use|lead)/,
    );
  });
});

describe("sanitizeContinuityNotes (SS-CONT-001)", () => {
  const dirtyLead = [
    "No continuity issues found.",
    "",
    "## Contradictions",
    "Bible says 1847; passage has men-in-black in modern year.",
    "",
    "## Continuity flags",
    'Bolt box vanishes after chapter 2 — still "in the attic" here.',
    "",
    "## Open questions",
    "None found.",
    "",
    "## Author asks",
    "None found.",
  ].join("\n");

  it("strips false-clean lead when any section has real issues", () => {
    const out = sanitizeContinuityNotes(dirtyLead);
    expect(out.toLowerCase()).not.toMatch(/^no continuity issues found/);
    expect(out).toContain("## Contradictions");
    expect(out).toContain("men-in-black");
    expect(out).toContain("## Continuity flags");
    expect(out).toContain("Bolt box");
  });

  it("keeps clean lead when every section is None found", () => {
    const clean = [
      "No continuity issues found.",
      "",
      "## Contradictions",
      "None found.",
      "",
      "## Continuity flags",
      "None found.",
      "",
      "## Open questions",
      "None found.",
      "",
      "## Author asks",
      "None found.",
    ].join("\n");
    expect(sanitizeContinuityNotes(clean)).toBe(clean);
  });

  it("strips similar lead variants when body has real content", () => {
    const variant = [
      "No continuity issues found",
      "",
      "## Continuity flags",
      "Name flips from Ada to Adele mid-scene.",
      "",
      "## Contradictions",
      "None found.",
    ].join("\n");
    const out = sanitizeContinuityNotes(variant);
    expect(out.toLowerCase()).not.toMatch(/^no continuity issues found/);
    expect(out).toContain("Ada to Adele");
  });

  it("leaves notes unchanged when there is no false-clean lead", () => {
    const honest = [
      "## Contradictions",
      "Timeline conflict with Bible.",
      "",
      "## Continuity flags",
      "None found.",
    ].join("\n");
    expect(sanitizeContinuityNotes(honest)).toBe(honest);
  });

  it("treats blank / whitespace-only section bodies as clean", () => {
    const blankSections = [
      "No continuity issues found.",
      "",
      "## Contradictions",
      "",
      "## Continuity flags",
      "   ",
      "## Open questions",
      "None found.",
    ].join("\n");
    expect(sanitizeContinuityNotes(blankSections)).toBe(blankSections);
  });
});
