/** @vitest-environment happy-dom */
/**
 * AI setup hub (tester, Nov 15): finds LM Studio models already on the PC,
 * explains how to start its server, and lets the writer pick and test any
 * Ollama or LM Studio model.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lmsHealth = vi.fn();
const ollamaHealth = vi.fn();
const lmsDetect = vi.fn();
const localChatMock = vi.fn();
const ollamaDisk = vi.fn();
const openApp = vi.fn();
const pickFolder = vi.fn();

vi.mock("@/ai/lmstudio", () => ({ checkLmStudioHealth: (...a: unknown[]) => lmsHealth(...a) }));
vi.mock("@/ai/ollama", () => ({ checkOllamaHealth: (...a: unknown[]) => ollamaHealth(...a) }));
vi.mock("@/ai/localEngine", () => ({ localChat: (...a: unknown[]) => localChatMock(...a) }));
vi.mock("@/components/settings/OllamaSetupPanel", () => ({
  OllamaSetupPanel: () => <div>Ollama one-stop setup</div>,
}));
vi.mock("@/domain/ollama/installOllama", () => ({
  detectOllama: vi.fn(async () => ({ binaryPath: null })),
}));
vi.mock("@/domain/hardware/probe", () => ({
  probeHardware: vi.fn(async () => Promise.reject(new Error("browser"))),
  formatHardwareSummary: () => "",
}));
vi.mock("@/domain/localAi/hubStatus", async (orig) => ({
  ...(await orig<typeof import("@/domain/localAi/hubStatus")>()),
  detectLmStudio: (...a: unknown[]) => lmsDetect(...a),
  scanOllamaDisk: (...a: unknown[]) => ollamaDisk(...a),
  openLmStudioApp: (...a: unknown[]) => openApp(...a),
  pickModelsFolder: (...a: unknown[]) => pickFolder(...a),
}));

import { LocalAiHub } from "@/components/settings/LocalAiHub";
import { useAiSetupFocusStore } from "@/stores/aiSetupFocusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

const DISK = {
  cliPath: "/home/u/.lmstudio/bin/lms",
  installed: true,
  appPath: "/home/u/Applications/Bionic-1.1.7-7-x64.AppImage",
  customFolder: "/home/u/.lmstudio/models",
  modelDirs: ["/home/u/.lmstudio/models"],
  diskModels: [
    { id: "lmstudio-community/gemma-4-12B-it-QAT-GGUF", file: "gemma.gguf", sizeBytes: 7_000_000_000 },
  ],
};

beforeEach(() => {
  ollamaHealth.mockResolvedValue({ ok: false, baseUrl: "", models: [], error: "refused" });
  lmsDetect.mockResolvedValue(DISK);
  ollamaDisk.mockResolvedValue({ modelDirs: [], models: [] });
  openApp.mockResolvedValue({ ok: true, message: "Opening LM Studio." });
  pickFolder.mockResolvedValue(null);
  lmsHealth.mockResolvedValue({ ok: false, baseUrl: "", models: [], error: "refused" });
  localChatMock.mockResolvedValue({ kind: "text", text: "Ready to write." });
  useOllamaStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
  useSettingsStore.setState({
    aiMode: "cloud",
    localEngine: "ollama",
    lmstudioModel: "",
    ollamaModel: "llama3.1",
    lmstudioModelsDir: "",
    ollamaModelsDir: "",
  });
});
afterEach(() => cleanup());

describe("LocalAiHub", () => {
  it("LM Studio installed, server off: lists models on disk and how to start the server", async () => {
    render(<LocalAiHub />);
    await waitFor(() => expect(screen.getByTestId("lmstudio-disk-models")).toBeTruthy());
    expect(screen.getByText(/gemma-4-12B-it-QAT-GGUF/)).toBeTruthy();
    expect(screen.getByText("Start LM Studio server")).toBeTruthy();
    expect(screen.getByText(/\/home\/u\/\.lmstudio\/bin\/lms server start/)).toBeTruthy();
    expect(screen.getAllByText("Installed, not running").length).toBe(1);
    expect(screen.getAllByText("Not installed").length).toBe(1); // Ollama
  });

  it("LM Studio running: pick its model, switch to local, and test it", async () => {
    lmsHealth.mockResolvedValue({
      ok: true,
      baseUrl: "http://127.0.0.1:1234/v1",
      models: ["gemma-4-12b-it-qat"],
    });
    render(<LocalAiHub />);
    const picker = (await screen.findByTestId("local-model-picker")) as HTMLSelectElement;
    await waitFor(() => expect(picker.disabled).toBe(false));
    fireEvent.change(picker, { target: { value: "lmstudio::gemma-4-12b-it-qat" } });
    expect(useSettingsStore.getState().localEngine).toBe("lmstudio");
    expect(useSettingsStore.getState().lmstudioModel).toBe("gemma-4-12b-it-qat");
    fireEvent.click(screen.getByTestId("use-local-mode"));
    expect(useSettingsStore.getState().aiMode).toBe("local");
    fireEvent.click(screen.getByTestId("local-model-test"));
    await waitFor(() => expect(screen.getByTestId("local-test-note").textContent).toMatch(/Ready to write/));
    expect(localChatMock.mock.calls[0]![1]).toBe("gemma-4-12b-it-qat");
  });

  it("every control has hover help", async () => {
    lmsHealth.mockResolvedValue({ ok: true, baseUrl: "x", models: ["m"] });
    const { container } = render(<LocalAiHub />);
    await screen.findByText(/Server is on/);
    for (const el of container.querySelectorAll("button, select, input")) {
      expect(el.getAttribute("data-tooltip") ?? el.getAttribute("aria-label")).toBeTruthy();
    }
  });

  it("the AI menu's test request runs the model test", async () => {
    useSettingsStore.setState({ localEngine: "lmstudio", lmstudioModel: "m" });
    render(<LocalAiHub />);
    act(() => useAiSetupFocusStore.getState().ask("test"));
    await waitFor(() => expect(localChatMock).toHaveBeenCalled());
    expect(useAiSetupFocusStore.getState().request).toBeNull();
  });

  it("Linux, LM Studio closed: says where its models are and opens the AppImage", async () => {
    render(<LocalAiHub />);
    await waitFor(() =>
      expect(screen.getByTestId("lmstudio-found-line").textContent).toBe(
        "Found 1 model in /home/u/.lmstudio/models",
      ),
    );
    fireEvent.click(screen.getByTestId("lmstudio-open-app"));
    await waitFor(() => expect(openApp).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("lmstudio-open-app").getAttribute("data-tooltip")).toMatch(/Bionic-1\.1\.7/);
  });

  it("Windows paths: LM Studio .exe and Ollama models found with both apps closed", async () => {
    lmsDetect.mockResolvedValue({
      cliPath: "C:\\Users\\Ann\\.lmstudio\\bin\\lms.exe",
      installed: true,
      appPath: "C:\\Users\\Ann\\AppData\\Local\\Programs\\LM Studio\\LM Studio.exe",
      customFolder: null,
      modelDirs: ["C:\\Users\\Ann\\.lmstudio\\models"],
      diskModels: [{ id: "lmstudio-community/Qwen3-8B-GGUF", file: "q.gguf", sizeBytes: 5e9 }],
    });
    ollamaDisk.mockResolvedValue({
      modelDirs: ["C:\\Users\\Ann\\.ollama\\models"],
      models: [{ id: "gemma4:12b", folder: "C:\\Users\\Ann\\.ollama\\models" }],
    });
    render(<LocalAiHub />);
    await waitFor(() =>
      expect(screen.getByTestId("ollama-found-line").textContent).toBe(
        "Found 1 model in C:\\Users\\Ann\\.ollama\\models",
      ),
    );
    expect(screen.getByTestId("lmstudio-found-line").textContent).toBe(
      "Found 1 model in C:\\Users\\Ann\\.lmstudio\\models",
    );
    expect(screen.getByText("Open LM Studio")).toBeTruthy();
    expect(screen.getByTestId("ollama-disk-models").textContent).toContain("gemma4:12b");
    // Ollama app missing but its models are here: no re-download needed.
    expect(screen.getByTestId("ollama-models-without-app").textContent).toMatch(/Nothing needs downloading again/);
  });

  it("Choose models folder… saves the folder and looks there", async () => {
    pickFolder.mockResolvedValue("/mnt/big/lm-models");
    render(<LocalAiHub />);
    fireEvent.click(await screen.findByTestId("lmstudio-choose-folder"));
    await waitFor(() => expect(useSettingsStore.getState().lmstudioModelsDir).toBe("/mnt/big/lm-models"));
    await waitFor(() => expect(lmsDetect).toHaveBeenLastCalledWith("/mnt/big/lm-models"));
    fireEvent.click(await screen.findByTestId("lmstudio-reset-folder"));
    expect(useSettingsStore.getState().lmstudioModelsDir).toBe("");
  });

  it("typed Ollama folder is saved", async () => {
    render(<LocalAiHub />);
    const input = (await screen.findByTestId("ollama-folder-input")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: " /data/ollama/models " } });
    fireEvent.blur(input);
    expect(useSettingsStore.getState().ollamaModelsDir).toBe("/data/ollama/models");
    await waitFor(() => expect(ollamaDisk).toHaveBeenLastCalledWith("/data/ollama/models"));
  });

  it("new folder controls have hover help (server off)", async () => {
    ollamaDisk.mockResolvedValue({ modelDirs: ["/home/u/.ollama/models"], models: [{ id: "gemma4:12b", folder: "x" }] });
    const { container } = render(<LocalAiHub />);
    await screen.findByTestId("lmstudio-open-app");
    await screen.findByTestId("ollama-found-line");
    for (const el of container.querySelectorAll("button, select, input")) {
      expect(el.getAttribute("data-tooltip") ?? el.getAttribute("aria-label")).toBeTruthy();
    }
  });
});
