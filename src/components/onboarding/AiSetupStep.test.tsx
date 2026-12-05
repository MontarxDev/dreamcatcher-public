/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AiSetupStep } from "./AiSetupStep";
import { assessLocalAi } from "@/domain/hardware/assessLocalAi";
import type { HardwareProfile } from "@/domain/hardware/probe";
import { clearAllSecrets, hasSecretKey } from "@/ai/secrets";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

const GiB = 1024 ** 3;
const hw = (ramGiB: number, vramGiB = 0): HardwareProfile => ({
  ramTotalBytes: ramGiB * GiB,
  ramAvailableBytes: ramGiB * GiB,
  cpuCores: 4,
  cpuModel: "Test CPU",
  gpus: vramGiB ? [{ name: "GPU", vendor: "nvidia", vramBytes: vramGiB * GiB }] : [],
  diskHomeFreeBytes: 100 * GiB,
  diskHomeTotalBytes: 200 * GiB,
  arch: "amd64",
  notes: [],
});

describe("assessLocalAi", () => {
  it("ready with a model, capable at 8 GB+ (recommends llama3.2:3b, never smaller), weak below", () => {
    expect(assessLocalAi(hw(4), ["gemma4:12b"]).verdict).toBe("ready");
    const cap = assessLocalAi(hw(16), []);
    expect(cap.verdict).toBe("capable");
    expect(cap.suggestModel).toBe("llama3.2:3b");
    expect(assessLocalAi(hw(4), []).verdict).toBe("weak");
    expect(assessLocalAi(null, []).verdict).toBe("weak");
  });
});

describe("AiSetupStep", () => {
  beforeEach(async () => {
    await clearAllSecrets();
    useOllamaStatusStore.setState({ connected: false, models: [], lastCheckedAt: "x" });
    useSettingsStore.setState({ aiMode: "local", cloudProvider: "grok", allowCloudFallback: false });
  });
  afterEach(() => cleanup());

  it("weak machine: asks for a key, saves it for the chosen provider, opts in without switching mode", async () => {
    render(<AiSetupStep probe={async () => hw(4)} />);
    await waitFor(() => expect(screen.getByTestId("ai-setup-verdict").textContent).toMatch(/too small/));
    fireEvent.change(screen.getByLabelText("AI provider"), { target: { value: "anthropic" } });
    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "test-fixture-not-a-real-key" } });
    fireEvent.click(screen.getByRole("button", { name: /save key/i }));
    await waitFor(() => expect(screen.getByTestId("ai-setup-saved")).toBeTruthy());
    expect(await hasSecretKey("anthropic")).toBe(true);
    const s = useSettingsStore.getState();
    expect(s.cloudProvider).toBe("anthropic");
    expect(s.allowCloudFallback).toBe(true);
    expect(s.aiMode).toBe("local");
  });

  it("a local model installed: no key form", async () => {
    useOllamaStatusStore.setState({ connected: true, models: ["gemma4:12b"], lastCheckedAt: "x" });
    render(<AiSetupStep probe={async () => hw(32)} />);
    await waitFor(() => expect(screen.getByTestId("ai-setup-verdict").textContent).toMatch(/installed/));
    expect(screen.queryByLabelText("API key")).toBeNull();
  });
});
