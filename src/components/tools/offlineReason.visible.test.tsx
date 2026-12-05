/** @vitest-environment happy-dom */
/**
 * Offline Local mode: a disabled control's title tooltip never appears
 * (the button does not receive hover). The reason has to be visible text.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { aiOfflineHint } from "@/ai/canUseAi";
import { BrainstormButton } from "@/components/tools/brainstorm/BrainstormButton";
import { DescribePanel } from "@/components/tools/describe/DescribeButton";
import { ExpandPanel } from "@/components/tools/expand/ExpandPanel";
import { MoreToolsMenu } from "@/components/tools/extra/ExtraTools";
import { RewritePanel } from "@/components/tools/rewrite/RewriteButton";
import { WriteButton } from "@/components/tools/write/WriteButton";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

const HINT = aiOfflineHint("local");

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ aiMode: "local" });
  useOllamaStatusStore.setState({ connected: false });
  useShellStore.setState({ openTool: null, moreToolsSection: "menu" });
});

function visibleHint() {
  const node = screen.getByText(HINT);
  expect(node.className).not.toContain("sr-only");
  return node;
}

function modeButton(label: string) {
  const node = screen.getByText(label);
  const button = node.closest("button");
  if (!button) throw new Error(`no button for ${label}`);
  return button as HTMLButtonElement;
}

describe("offline AI tools say why in the panel", () => {
  it("opens Brainstorm while Ollama is stopped and shows the reason", () => {
    render(<BrainstormButton />);
    const open = screen.getByRole("button", { name: "Brainstorm" });
    expect((open as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(open);
    expect(screen.getByRole("heading", { name: /brainstorm/i })).toBeTruthy();
    visibleHint();
    expect((screen.getByRole("button", { name: "Dialogue" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("shows the reason in the Write menu without hiding the modes", () => {
    useShellStore.setState({ openTool: "write" });
    render(<WriteButton />);
    visibleHint();
    expect(screen.getByTestId("style-toggle-write")).toBeTruthy();
    expect(modeButton("Auto").disabled).toBe(true);
  });

  it("hides the offline note once local AI is connected", () => {
    useOllamaStatusStore.setState({ connected: true });
    useShellStore.setState({ openTool: "write" });
    render(<WriteButton />);
    expect(screen.queryByText(HINT)).toBeNull();
    expect(modeButton("Auto").disabled).toBe(false);
  });

  it("shows the reason on Rewrite, Describe, Expand, and More Tools", () => {
    const { unmount } = render(<RewritePanel />);
    visibleHint();
    unmount();

    render(<DescribePanel />);
    visibleHint();
    expect(modeButton("Visual Only").disabled).toBe(true);
    cleanup();

    render(<ExpandPanel />);
    visibleHint();
    cleanup();

    render(<MoreToolsMenu />);
    visibleHint();
  });
});
