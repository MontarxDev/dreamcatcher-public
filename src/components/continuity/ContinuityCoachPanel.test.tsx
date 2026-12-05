/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ContinuityCoachPanel,
  useContinuityCoachStore,
} from "@/components/continuity/ContinuityCoachPanel";
import { useProjectStore } from "@/stores/projectStore";

const onlineRef = { current: false };

vi.mock("@/ai/canUseAi", () => ({
  aiOfflineHint: () => "Install Ollama or connect AI in Settings.",
  canUseAi: () => onlineRef.current,
  useCanUseAi: () => onlineRef.current,
}));

describe("ContinuityCoachPanel offline vs ready empty", () => {
  afterEach(() => {
    cleanup();
    onlineRef.current = false;
    useContinuityCoachStore.setState({
      panelOpen: false,
      phase: "idle",
      note: "",
      error: null,
    });
    useProjectStore.setState({ activeProjectId: null } as never);
  });

  it("offline shows blocked hint only — not clean-empty copy", () => {
    onlineRef.current = false;
    useContinuityCoachStore.setState({
      panelOpen: true,
      phase: "idle",
      note: "",
    });
    render(<ContinuityCoachPanel />);
    expect(
      screen.getByText("Install Ollama or connect AI in Settings."),
    ).toBeTruthy();
    expect(screen.getByText("Settings → AI")).toBeTruthy();
    expect(screen.queryByText("No continuity notes yet.")).toBeNull();
    expect(
      screen.queryByText("No continuity issues found in the checked passage."),
    ).toBeNull();
  });

  it("ready with empty note shows clean check copy", () => {
    onlineRef.current = true;
    useProjectStore.setState({ activeProjectId: "proj-1" } as never);
    useContinuityCoachStore.setState({
      panelOpen: true,
      phase: "ready",
      note: "",
      error: null,
    });
    render(<ContinuityCoachPanel />);
    expect(
      screen.getByText("No continuity issues found in the checked passage."),
    ).toBeTruthy();
    expect(screen.queryByText("No continuity notes yet.")).toBeNull();
  });
});
