import { describe, expect, it } from "vitest";
import type { AiProviderMode } from "@/ai/types";
import { historyEmptyContent } from "@/domain/history/historyEmptyOfflineNudge";

describe("historyEmptyContent", () => {
  it("says local AI is off when Ollama is stopped, and stays an inbox when it is running", () => {
    const modes: AiProviderMode[] = ["local", "cloud", "hybrid"];
    for (const mode of modes) {
      for (const cloudKeyPresent of [false, true]) {
        const off = historyEmptyContent({
          mode,
          ollamaConnected: false,
          cloudKeyPresent,
        });
        expect(off.offlineNudge).toBe(false);
        expect(off.actionLabel).toBeUndefined();
        expect(off.title).toBe("No AI results yet");
        expect(off.body).toMatch(/land here/i);
        expect(off.body).toMatch(/Local AI is off/);
        expect(off.body).not.toMatch(/install Ollama/i);

        const on = historyEmptyContent({
          mode,
          ollamaConnected: true,
          cloudKeyPresent,
        });
        expect(on.body).toMatch(/land here/i);
        expect(on.body).not.toMatch(/Local AI is off/);
        expect(on.offlineNudge).toBe(false);
      }
    }
  });
});
