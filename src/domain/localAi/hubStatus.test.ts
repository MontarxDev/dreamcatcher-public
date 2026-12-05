import { describe, expect, it } from "vitest";
import {
  decodePick,
  encodePick,
  lmStudioStartSteps,
  lmStudioState,
  ollamaState,
} from "@/domain/localAi/hubStatus";

describe("local AI provider detection", () => {
  it("Ollama: running / installed but not running / missing", () => {
    expect(ollamaState(null, true)).toBe("running");
    expect(ollamaState({ binaryPath: "/usr/local/bin/ollama" }, false)).toBe("installed");
    expect(ollamaState({ binaryPath: null }, false)).toBe("missing");
    expect(ollamaState(null, false)).toBe("missing");
  });

  it("LM Studio: server on / installed with models on disk / missing", () => {
    const disk = {
      cliPath: "/home/u/.lmstudio/bin/lms",
      installed: true,
      modelDirs: ["/home/u/.lmstudio/models"],
      diskModels: [{ id: "lmstudio-community/gemma-4-12B-it-QAT-GGUF", file: "x.gguf", sizeBytes: 1 }],
    };
    expect(lmStudioState(disk, true)).toBe("running");
    expect(lmStudioState(disk, false)).toBe("installed");
    expect(lmStudioState({ cliPath: null, installed: false, modelDirs: [], diskModels: [] }, false)).toBe(
      "missing",
    );
    expect(lmStudioState(null, false)).toBe("missing");
  });

  it("model picks round-trip across engines", () => {
    const v = encodePick({ engine: "lmstudio", model: "gemma-4-12b-it-qat" });
    expect(decodePick(v)).toEqual({ engine: "lmstudio", model: "gemma-4-12b-it-qat" });
    expect(decodePick("ollama::gemma4:12b")).toEqual({ engine: "ollama", model: "gemma4:12b" });
    expect(decodePick("grok::grok-3")).toBeNull();
    expect(decodePick("nonsense")).toBeNull();
  });

  it("start-server steps name the real lms path when known", () => {
    expect(lmStudioStartSteps("/home/u/.lmstudio/bin/lms").join(" ")).toContain(
      "/home/u/.lmstudio/bin/lms server start",
    );
  });
});
