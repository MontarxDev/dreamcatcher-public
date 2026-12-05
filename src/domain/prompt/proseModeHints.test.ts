import { describe, expect, it } from "vitest";
import {
  PROSE_MODE_AUTO_MODEL_NOTE,
  PROSE_MODE_CRAFT_SUFFIX,
  PROSE_MODE_FORBIDDEN_UI_CLAIMS,
  PROSE_MODE_HINTS,
  PROSE_MODE_HONESTY_LEAD,
  PROSE_MODE_UI_BLURBS,
  PROSE_MODE_WILL_RUN_PREFIX,
  isHonestProseModeUiCopy,
  proseModeInstruction,
} from "@/domain/prompt/proseModeHints";
import { PROSE_MODES, type ProseModeId } from "@/stores/writeSettings";

const ALL_IDS = PROSE_MODES.map((m) => m.id) as ProseModeId[];

describe("prose-mode-honesty: craft labels (not model suites)", () => {
  it("PROSE_MODES labels are craft names, not cloud SKUs", () => {
    const labels = PROSE_MODES.map((m) => m.label);
    expect(labels).toEqual([
      "Literary",
      "Commercial Excellent",
      "Clear & Direct",
      "Experimental",
    ]);
    for (const label of labels) {
      expect(isHonestProseModeUiCopy(label)).toBe(true);
      expect(label).not.toMatch(PROSE_MODE_FORBIDDEN_UI_CLAIMS);
    }
  });

  it("UI blurbs describe craft, never brand/SKU claims", () => {
    for (const id of ALL_IDS) {
      const blurb = PROSE_MODE_UI_BLURBS[id];
      expect(blurb?.length).toBeGreaterThan(0);
      expect(isHonestProseModeUiCopy(blurb)).toBe(true);
      expect(blurb).not.toMatch(PROSE_MODE_FORBIDDEN_UI_CLAIMS);
    }
  });

  it("every PROSE_MODES id has matching hint + blurb", () => {
    for (const mode of PROSE_MODES) {
      expect(PROSE_MODE_HINTS[mode.id]).toBeTruthy();
      expect(PROSE_MODE_UI_BLURBS[mode.id]).toBeTruthy();
    }
    expect(Object.keys(PROSE_MODE_HINTS).sort()).toEqual(
      [...ALL_IDS].sort(),
    );
    expect(Object.keys(PROSE_MODE_UI_BLURBS).sort()).toEqual(
      [...ALL_IDS].sort(),
    );
  });

  it("prompt instructions are craft profiles, not “run on Claude/GPT” claims", () => {
    for (const id of ALL_IDS) {
      const hint = proseModeInstruction(id);
      expect(hint.toLowerCase()).toMatch(/craft/);
      // Must not claim a specific hosted model is executing
      expect(hint).not.toMatch(
        /\b(using|via|powered by|running on|calls?)\s+(claude|gpt|muse|openai|anthropic)\b/i,
      );
      expect(hint).not.toMatch(/\bmodel suite\b/i);
    }
    // Known craft names appear in the corresponding hints
    expect(proseModeInstruction("muse-1.5")).toMatch(/Literary craft/i);
    expect(proseModeInstruction("claude-sonnet-4.5")).toMatch(
      /Commercial Excellent craft/i,
    );
    expect(proseModeInstruction("gpt-4o")).toMatch(/Clear & Direct craft/i);
    expect(proseModeInstruction("experimental")).toMatch(/Experimental craft/i);
  });

  it("unknown id falls back to generic craft profile wording", () => {
    const fallback = proseModeInstruction("totally-unknown-mode");
    expect(fallback).toMatch(/craft profile/i);
    expect(fallback).toContain("totally-unknown-mode");
  });

  it("shared honesty copy does not claim suite switching", () => {
    expect(PROSE_MODE_CRAFT_SUFFIX).toMatch(/craft profile/i);
    expect(PROSE_MODE_HONESTY_LEAD).toMatch(/craft guidance/i);
    expect(PROSE_MODE_HONESTY_LEAD).toMatch(/not a separate cloud model/i);
    expect(PROSE_MODE_WILL_RUN_PREFIX).toMatch(/^Will run:/i);
    expect(PROSE_MODE_AUTO_MODEL_NOTE).toMatch(/local Ollama/i);
    expect(PROSE_MODE_AUTO_MODEL_NOTE).not.toMatch(/cloud model suite/i);
    for (const s of [
      PROSE_MODE_CRAFT_SUFFIX,
      PROSE_MODE_HONESTY_LEAD,
      PROSE_MODE_WILL_RUN_PREFIX,
      PROSE_MODE_AUTO_MODEL_NOTE,
    ]) {
      expect(isHonestProseModeUiCopy(s)).toBe(true);
    }
  });

  it("forbidden-claim helper flags brand SKU strings", () => {
    expect(isHonestProseModeUiCopy("Muse 1.5")).toBe(false);
    expect(isHonestProseModeUiCopy("Claude Sonnet 4.5")).toBe(false);
    expect(isHonestProseModeUiCopy("GPT-4o model suite")).toBe(false);
    expect(isHonestProseModeUiCopy("Literary")).toBe(true);
  });
});
