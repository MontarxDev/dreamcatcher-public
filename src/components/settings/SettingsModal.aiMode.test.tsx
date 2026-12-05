/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { useSettingsStore } from "@/stores/settingsStore";

describe("Settings AI mode sections", () => {
  afterEach(() => {
    cleanup();
    useSettingsStore.setState({ open: false, tab: "appearance", aiMode: "local" });
  });

  // Tester (Nov 15): in Cloud mode the local-model setup was hidden, so a
  // writer on Cloud could never install or pick a local model. The setup hub
  // now shows in every mode; only the advanced Ollama URL fields stay hidden.
  it("keeps the local AI setup hub on Cloud (advanced Ollama fields hidden)", () => {
    useSettingsStore.setState({ open: true, tab: "ai", aiMode: "cloud" });
    render(<SettingsModal />);
    expect(screen.getByText("Cloud")).toBeTruthy();
    // Provider select (plus the quiet-bible model select).
    expect(screen.getAllByRole("combobox").length).toBeGreaterThan(0);
    expect(screen.getByText("Local AI on this computer")).toBeTruthy();
    expect(screen.getByTestId("lmstudio-card")).toBeTruthy();
    expect(screen.getByText("Local AI (Ollama)")).toBeTruthy();
    expect(screen.queryByText("Local (Ollama) connection")).toBeNull();
    expect(screen.queryByText(/Optional local engine/i)).toBeNull();
  });

  it("hides only the advanced Ollama fields when Cloud is clicked", () => {
    useSettingsStore.setState({ open: true, tab: "ai", aiMode: "local" });
    render(<SettingsModal />);
    expect(screen.getByText("Local AI (Ollama)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "cloud" }));
    expect(screen.getByText("Local AI on this computer")).toBeTruthy();
    expect(screen.queryByText("Local (Ollama) connection")).toBeNull();
    expect(screen.getByText("Cloud")).toBeTruthy();
  });

  it("shows Ollama on Local and Hybrid", () => {
    useSettingsStore.setState({ open: true, tab: "ai", aiMode: "local" });
    const { unmount } = render(<SettingsModal />);
    expect(screen.getByText("Local AI (Ollama)")).toBeTruthy();
    expect(screen.getByText("Local (Ollama) connection")).toBeTruthy();
    expect(screen.queryByText("Cloud")).toBeNull();
    unmount();

    useSettingsStore.setState({ open: true, tab: "ai", aiMode: "hybrid" });
    render(<SettingsModal />);
    expect(screen.getByText("Local AI (Ollama)")).toBeTruthy();
    expect(screen.getByText("Local (Ollama) connection")).toBeTruthy();
    expect(screen.getByText("Cloud")).toBeTruthy();
  });
});
