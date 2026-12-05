/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FloatingRewritePanel } from "@/components/tools/rewrite/RewriteButton";
import { WriteButton } from "@/components/tools/write/WriteButton";
import { useShellStore } from "@/stores/shellStore";

describe("writing menus sit under their toggles", () => {
  afterEach(() => {
    cleanup();
    useShellStore.setState({ openTool: null });
  });

  it("highlights Write only while its menu is open, and anchors that menu", () => {
    useShellStore.setState({ openTool: null });
    render(<WriteButton />);
    const resting = screen.getByText("Write").closest(".dc-tool");
    expect(resting?.className ?? "").not.toContain("dc-tool-primary");
    expect(resting?.getAttribute("data-open")).toBeNull();
    expect(screen.queryByText("Auto")).toBeNull();

    act(() => {
      useShellStore.setState({ openTool: "write" });
    });
    const open = screen.getByText("Write").closest(".dc-tool");
    expect(open?.getAttribute("data-open")).toBe("true");
    const menu = screen.getByText("Auto").closest(".dc-anchored-menu");
    expect(menu).toBeTruthy();
    expect(menu?.className ?? "").not.toContain("dc-desk-panel");
  });

  it("places the selection rewrite menu at the editor coordinates", () => {
    render(<FloatingRewritePanel top={180} left={40} onClose={() => {}} />);
    const panel = document.querySelector("[data-rewrite-panel]") as HTMLElement;
    expect(panel.className).toContain("dc-float-menu");
    expect(panel.className).not.toContain("dc-desk-panel");
    expect(panel.style.top).toBe("180px");
    expect(panel.style.left).toBe("40px");
  });

  it("places Match My Style under Style / Bible, not generation peers", () => {
    useShellStore.setState({ openTool: "write" });
    render(<WriteButton />);
    expect(screen.getByText("Style / Bible")).toBeTruthy();
    expect(
      screen.getByText(/Set cards first, then choose Auto \(runs now\) or Guided \/ Tone/),
    ).toBeTruthy();
    const tip = screen.getByText(
      /Set cards first, then choose Auto \(runs now\) or Guided \/ Tone/,
    ).textContent ?? "";
    expect(tip.toLowerCase()).not.toContain("match my style");

    const menu = screen.getByText("Auto").closest(".dc-anchored-menu");
    expect(menu).toBeTruthy();
    const labels = Array.from(menu!.querySelectorAll("button")).map(
      (b) => b.querySelector(".font-semibold")?.textContent?.trim() ?? "",
    ).filter(Boolean);
    const auto = labels.indexOf("Auto");
    const guided = labels.indexOf("Guided");
    const tone = labels.indexOf("Tone Shift");
    const match = labels.indexOf("Match My Style");
    const settings = labels.indexOf("Write settings");
    expect(auto).toBeGreaterThanOrEqual(0);
    expect(guided).toBe(auto + 1);
    expect(tone).toBe(guided + 1);
    expect(match).toBeGreaterThan(tone);
    expect(settings).toBeGreaterThan(match);
  });

  it("portals the Write menu and a press inside it does not dismiss it", () => {
    useShellStore.setState({ openTool: "write" });
    const { container } = render(
      <div style={{ overflow: "hidden", height: 8 }}>
        <WriteButton />
      </div>,
    );
    const auto = screen.getByText("Auto");
    const menu = auto.closest("[data-anchored-menu]");
    expect(menu).toBeTruthy();
    expect(container.contains(menu!)).toBe(false);
    expect(menu?.parentElement?.id).toBe("dc-popups"); // popup landmark host
    expect(menu?.parentElement?.parentElement).toBe(document.body);
    fireEvent.pointerDown(auto);
    expect(useShellStore.getState().openTool).toBe("write");
    expect(screen.getByText("Auto")).toBeTruthy();
  });
});
