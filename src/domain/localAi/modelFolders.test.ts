/** @vitest-environment happy-dom */
/**
 * Model folders (owner, Nov 15): DreamCatcher looks where LM Studio and
 * Ollama keep downloaded models on Linux and Windows, even with both closed,
 * and the writer can point it at another folder.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));

import {
  detectLmStudio,
  foundModelsLine,
  lmStudioState,
  openLmStudioApp,
  pickModelsFolder,
  scanOllamaDisk,
} from "@/domain/localAi/hubStatus";

beforeEach(() => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  invoke.mockReset();
  invoke.mockResolvedValue(null);
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe("foundModelsLine", () => {
  it("Linux folder", () => {
    expect(foundModelsLine(1, ["/home/davis/.lmstudio/models"])).toBe(
      "Found 1 model in /home/davis/.lmstudio/models",
    );
  });
  it("Windows folders", () => {
    expect(
      foundModelsLine(3, ["D:\\AI\\models", "C:\\Users\\Ann\\.lmstudio\\models"]),
    ).toBe("Found 3 models in D:\\AI\\models and C:\\Users\\Ann\\.lmstudio\\models");
  });
  it("nothing found", () => {
    expect(foundModelsLine(0, [])).toBe("No models folder found yet.");
  });
});

describe("desktop calls", () => {
  it("passes the writer's folder, or null for the usual places", async () => {
    await detectLmStudio("  /mnt/big/models ");
    expect(invoke).toHaveBeenLastCalledWith("lmstudio_detect", { modelsDir: "/mnt/big/models" });
    await detectLmStudio("");
    expect(invoke).toHaveBeenLastCalledWith("lmstudio_detect", { modelsDir: null });
    await scanOllamaDisk("C:\\Users\\Ann\\.ollama\\models");
    expect(invoke).toHaveBeenLastCalledWith("ollama_disk_models_scan", {
      modelsDir: "C:\\Users\\Ann\\.ollama\\models",
    });
    await scanOllamaDisk();
    expect(invoke).toHaveBeenLastCalledWith("ollama_disk_models_scan", { modelsDir: null });
  });

  it("opens the app and the folder chooser through the desktop side", async () => {
    invoke.mockResolvedValueOnce({ ok: true, message: "Opening LM Studio." });
    expect(await openLmStudioApp()).toEqual({ ok: true, message: "Opening LM Studio." });
    expect(invoke).toHaveBeenLastCalledWith("lmstudio_open_app");
    invoke.mockResolvedValueOnce("/home/u/models");
    expect(await pickModelsFolder()).toBe("/home/u/models");
    expect(invoke).toHaveBeenLastCalledWith("backup_pick_directory");
  });

  it("browser preview: nothing is called", async () => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    expect(await detectLmStudio("/x")).toBeNull();
    expect(await scanOllamaDisk()).toBeNull();
    expect((await openLmStudioApp()).ok).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe("app found but closed counts as installed", () => {
  it("Windows .exe with no ~/.lmstudio yet", () => {
    expect(
      lmStudioState(
        {
          cliPath: null,
          installed: true,
          appPath: "C:\\Users\\Ann\\AppData\\Local\\Programs\\LM Studio\\LM Studio.exe",
          modelDirs: [],
          diskModels: [],
        },
        false,
      ),
    ).toBe("installed");
  });
});
