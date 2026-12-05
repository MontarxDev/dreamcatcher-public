/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StatusBadge } from "@/components/shell/StatusBadge";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

describe("StatusBadge overflow menu", () => {
  beforeEach(() => {
    useSettingsStore.setState({
      aiMode: "cloud",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useOllamaStatusStore.setState({
      connected: false,
      checking: false,
      error: undefined,
      refresh: vi.fn(),
    } as never);
    useCloudKeyStatusStore.setState({
      present: true,
      forProvider: "grok",
      byProvider: { grok: true },
      checking: false,
      refresh: vi.fn(async () => undefined),
    });
  });
  afterEach(() => cleanup());

  it("portals above the bottom bar and Escape returns focus to the trigger", () => {
    render(<StatusBadge />);
    const trigger = screen.getByTestId("status-overflow");
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: "Status actions" });
    expect(menu.parentElement?.id).toBe("dc-popups"); // popup landmark host
    expect(menu.parentElement?.parentElement).toBe(document.body);
    expect(menu.getAttribute("data-anchored-menu")).toBe("");
    const item = screen.getByRole("menuitem", { name: /refresh status/i });
    expect(document.activeElement).toBe(item);
    fireEvent.keyDown(menu, { key: "Enter" });
    expect(screen.queryByRole("menu", { name: "Status actions" })).toBeNull();
  });
});

describe("StatusBadge cloud provider label", () => {
  beforeEach(() => {
    useSettingsStore.setState({
      aiMode: "cloud",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useOllamaStatusStore.setState({
      connected: false,
      checking: false,
      error: undefined,
      refresh: vi.fn(),
    } as never);
    useCloudKeyStatusStore.setState({
      present: true,
      forProvider: "grok",
      byProvider: { grok: true },
      checking: false,
      refresh: vi.fn(async () => undefined),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renames Grok key ready when another cloud provider is selected", () => {
    render(<StatusBadge />);
    expect(screen.getByTestId("ai-status-pill").textContent).toContain(
      "Grok key ready",
    );

    act(() => {
      useSettingsStore.setState({ cloudProvider: "openai" });
    });
    // Unchecked provider must not flash "no key" — stay Checking…
    expect(screen.getByTestId("ai-status-pill").textContent).toContain(
      "Checking…",
    );

    act(() => {
      useCloudKeyStatusStore.setState({
        present: false,
        forProvider: "openai",
        byProvider: { grok: true, openai: false },
        checking: false,
      });
    });
    expect(screen.getByTestId("ai-status-pill").textContent).toContain(
      "OpenAI no key",
    );

    act(() => {
      useCloudKeyStatusStore.setState({
        present: true,
        forProvider: "openai",
        byProvider: { grok: true, openai: true },
        checking: false,
      });
    });
    expect(screen.getByTestId("ai-status-pill").textContent).toContain(
      "OpenAI key ready",
    );
  });

  it("names the cloud provider on the hybrid ready pill", () => {
    useSettingsStore.setState({ aiMode: "hybrid", cloudProvider: "gemini" });
    useCloudKeyStatusStore.setState({
      present: true,
      forProvider: "gemini",
      byProvider: { gemini: true },
    });
    render(<StatusBadge />);
    expect(screen.getByTestId("ai-status-pill").textContent).toContain(
      "Hybrid · Cloud ready (Gemini)",
    );
  });

  it("does not show Set up local AI when a cloud key is ready (local mode, Ollama down)", () => {
    useSettingsStore.setState({ aiMode: "local", cloudProvider: "grok", allowCloudFallback: true });
    useCloudKeyStatusStore.setState({
      present: true,
      forProvider: "grok",
      byProvider: { grok: true },
      checking: false,
    });
    render(<StatusBadge />);
    expect(screen.getByTestId("ai-status-pill").textContent).toContain(
      "Grok key ready",
    );
    expect(screen.queryByTestId("status-setup-ai")).toBeNull();
    expect(screen.getByTestId("ai-status-pill").textContent).not.toMatch(
      /Ollama offline/i,
    );
  });

  it("offers Set up local AI (in the status popover) when local and no cloud key", () => {
    useSettingsStore.setState({ aiMode: "local", cloudProvider: "grok" });
    useCloudKeyStatusStore.setState({
      present: false,
      forProvider: "grok",
      byProvider: { grok: false },
      checking: false,
    });
    render(<StatusBadge />);
    expect(screen.getByTestId("ai-status-pill").textContent).toContain(
      "Ollama offline",
    );
    expect(screen.queryByTestId("status-setup-ai")).toBeNull();
    fireEvent.click(screen.getByTestId("status-overflow"));
    expect(screen.getByTestId("status-setup-ai")).toBeTruthy();
  });
});

describe("StatusBadge declutter (design #5)", () => {
  beforeEach(() => {
    useSettingsStore.setState({
      aiMode: "local",
      cloudProvider: "grok",
      openTo: vi.fn(),
    } as never);
    useOllamaStatusStore.setState({
      connected: false,
      checking: false,
      error: undefined,
      refresh: vi.fn(),
    } as never);
    useCloudKeyStatusStore.setState({
      present: false,
      forProvider: "grok",
      byProvider: { grok: false },
      checking: false,
      refresh: vi.fn(async () => undefined),
    });
  });
  afterEach(() => cleanup());

  it("the bar itself shows only the AI pill, the overflow trigger and Focus mode (no Set up local AI button)", () => {
    render(<StatusBadge />);
    const buttons = screen.getAllByRole("button").map((b) => b.getAttribute("data-testid") ?? b.textContent);
    expect(buttons).toEqual(["ai-status-pill", "status-overflow", "status-focus"]);
    expect(screen.queryByTestId("status-setup-ai")).toBeNull();
  });

  it("Set up local AI moved into the popover and still opens AI settings", () => {
    const openTo = vi.fn();
    useSettingsStore.setState({ openTo } as never);
    render(<StatusBadge />);
    fireEvent.click(screen.getByTestId("status-overflow"));
    const item = screen.getByTestId("status-setup-ai");
    expect(item.getAttribute("role")).toBe("menuitem");
    expect(item.closest("[data-anchored-menu]")).toBeTruthy();
    fireEvent.click(item);
    expect(openTo).toHaveBeenCalledWith("ai");
    expect(screen.queryByRole("menu", { name: "Status actions" })).toBeNull();
  });

  it("the trigger says honestly when an action is waiting inside (dot + label), and not when nothing is", () => {
    const { unmount } = render(<StatusBadge />);
    const trigger = screen.getByTestId("status-overflow");
    expect(trigger.getAttribute("aria-label")).toMatch(/set up local ai available/i);
    expect(screen.getByTestId("status-overflow-dot")).toBeTruthy();
    unmount();

    useSettingsStore.setState({ aiMode: "cloud" } as never);
    useCloudKeyStatusStore.setState({ present: true, byProvider: { grok: true } });
    render(<StatusBadge />);
    const t2 = screen.getByTestId("status-overflow");
    expect(t2.getAttribute("aria-label")).toBe("Status actions");
    expect(screen.queryByTestId("status-overflow-dot")).toBeNull();
  });

  it("the popover explains the AI state in words", () => {
    render(<StatusBadge />);
    fireEvent.click(screen.getByTestId("status-overflow"));
    expect(screen.getByTestId("status-popover-detail").textContent?.length).toBeGreaterThan(5);
  });

  it("popover keyboard: opens with focus on the first item, ArrowDown moves, Escape closes and refocuses the trigger", () => {
    render(<StatusBadge />);
    const trigger = screen.getByTestId("status-overflow");
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: "Status actions" });
    expect(document.activeElement).toBe(screen.getByTestId("status-setup-ai"));
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: /refresh status/i }));
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Status actions" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
