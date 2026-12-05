import { describe, expect, it } from "vitest";
import {
  PROSE_MODE_PREFERRED_MODELS,
  pickInstalledModelForProseMode,
} from "@/domain/prompt/proseModeModels";
import { PROSE_MODES, type ProseModeId } from "@/stores/writeSettings";

const ALL_IDS = PROSE_MODES.map((m) => m.id) as ProseModeId[];

/** Local/Ollama-style tags only — never cloud vendor model ids as prefer targets. */
const CLOUD_SKU_IN_PREFER =
  /\b(claude-sonnet|gpt-4o|gpt-4|grok-|gemini-|muse-1)/i;

describe("prose-mode-honesty: local model prefer (not cloud suite routing)", () => {
  it("every craft mode has preferred local model tags", () => {
    for (const id of ALL_IDS) {
      const prefs = PROSE_MODE_PREFERRED_MODELS[id];
      expect(Array.isArray(prefs)).toBe(true);
      expect(prefs.length).toBeGreaterThan(0);
      for (const tag of prefs) {
        expect(tag).not.toMatch(CLOUD_SKU_IN_PREFER);
        // Ollama tags are typically name:size or plain name
        expect(tag.length).toBeGreaterThan(0);
      }
    }
  });

  it("picks first preferred model that is installed (exact)", () => {
    const pick = pickInstalledModelForProseMode("muse-1.5", [
      "phi3:mini",
      "llama3.1:8b",
      "mistral:7b",
    ]);
    expect(pick).toBe("llama3.1:8b");
  });

  it("picks by family prefix when exact tag missing", () => {
    const pick = pickInstalledModelForProseMode("gpt-4o", [
      "llama3.2:latest",
      "other:1b",
    ]);
    // gpt-4o prefers llama3.2:3b first → family llama3.2:
    expect(pick).toBe("llama3.2:latest");
  });

  it("returns null when nothing preferred is installed", () => {
    expect(
      pickInstalledModelForProseMode("experimental", ["tinyllama:1.1b"]),
    ).toBeNull();
  });

  it("does not invent cloud provider routing — only selects from installed list", () => {
    const installed = ["mistral:7b"];
    for (const id of ALL_IDS) {
      const pick = pickInstalledModelForProseMode(id, installed);
      if (pick != null) {
        expect(installed).toContain(pick);
        expect(pick).not.toMatch(CLOUD_SKU_IN_PREFER);
      }
    }
  });
});
