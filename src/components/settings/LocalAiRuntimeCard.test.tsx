/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));

import { LocalAiRuntimeCard } from "@/components/settings/LocalAiRuntimeCard";
import { useLocalAiStore } from "@/stores/localAiStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

const stopped = {
  installed: true,
  running: false,
  baseUrl: null,
  pid: null,
  modelsDir: null,
  installDir: "/x/local-ai/ollama",
  version: "v0.40.17",
  message: "",
};
const running = { ...stopped, running: true, baseUrl: "http://127.0.0.1:40123", pid: 7, modelsDir: "/home/u/.ollama/models" };

describe("LocalAiRuntimeCard", () => {
  beforeEach(() => {
    invoke.mockReset();
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    useLocalAiStore.setState({ status: null, busy: null, error: null });
    useSettingsStore.setState({ localAiOnlyWhileOpen: true });
    useOllamaStatusStore.setState({ refresh: vi.fn(async () => {}) });
  });
  afterEach(() => cleanup());

  it("is hidden until DreamCatcher's own copy is installed", async () => {
    invoke.mockResolvedValue({ ...stopped, installed: false });
    const { container } = render(<LocalAiRuntimeCard />);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("local_ai_status"));
    expect(container.textContent).toBe("");
  });

  it("shows the running line and the setting, and Stop stops it", async () => {
    invoke.mockImplementation(async (cmd: string) => (cmd === "local_ai_stop" ? stopped : running));
    render(<LocalAiRuntimeCard />);
    expect(await screen.findByText("Local AI: running (stops when you close DreamCatcher)")).toBeTruthy();
    const box = screen.getByLabelText("Run local AI only while DreamCatcher is open") as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(screen.getByText(/never keeps running after you close DreamCatcher/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Stop local AI/ }));
    expect(await screen.findByText("Local AI: stopped")).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith("local_ai_stop");
  });

  it("turning the setting on starts it; off explains Start", async () => {
    useSettingsStore.setState({ localAiOnlyWhileOpen: false });
    invoke.mockImplementation(async (cmd: string) => (cmd === "local_ai_start" ? running : stopped));
    render(<LocalAiRuntimeCard />);
    expect(await screen.findByText(/press Start local AI when you want it/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Run local AI only while DreamCatcher is open"));
    expect(await screen.findByText("Local AI: running (stops when you close DreamCatcher)")).toBeTruthy();
    expect(useSettingsStore.getState().localAiOnlyWhileOpen).toBe(true);
  });
});
