/** @vitest-environment happy-dom */
import { cleanup, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { EditorTopBar } from "@/components/shell/EditorTopBar";
import { useProjectStore } from "@/stores/projectStore";

afterEach(cleanup);

describe("merged editor header (design #1)", () => {
  it("hosts the AI tool pills inside the single header, between title and actions", () => {
    useProjectStore.setState({ projects: [], activeProjectId: null } as never);
    render(
      <EditorTopBar
        tools={
          <div data-testid="ai-toolbar">
            <button type="button">Write</button>
          </div>
        }
      />,
    );
    const header = screen.getByTestId("editor-header");
    const tools = within(header).getByTestId("editor-header-tools");
    expect(within(tools).getByRole("button", { name: "Write" })).toBeTruthy();
    // Right-hand actions live in the same header row.
    for (const n of ["Open Story Bible", "Shortcuts", "Help", "Settings", "Back to home"]) {
      expect(within(header).getByRole("button", { name: n })).toBeTruthy();
    }
    // The tool slot is before the action cluster in DOM order.
    const settings = within(header).getByRole("button", { name: "Settings" });
    expect(
      tools.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("renders without tools and keeps the header landmark", () => {
    render(<EditorTopBar />);
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.queryByTestId("editor-header-tools")).toBeNull();
  });
});

describe("workspace wiring", () => {
  it("passes ToolBar into EditorTopBar; no separate stacked ToolBar row", () => {
    const src = readFileSync("src/components/shell/EditorWorkspace.tsx", "utf8");
    expect(src).toMatch(/<EditorTopBar tools=\{<ToolBar \/>\} \/>/);
    expect(src.match(/<ToolBar/g)?.length).toBe(1);
  });
  it("ToolBar no longer draws its own bordered full-width row", () => {
    const src = readFileSync("src/components/shell/ToolBar.tsx", "utf8");
    expect(src).not.toMatch(/border-b border-\[var\(--dc-border\)\] bg-\[var\(--dc-surface\)\] px-3 py-2/);
    expect(src).toContain('data-testid="ai-toolbar"');
  });
});

describe("editor header project name (audit F21)", () => {
  it("is the one editable project name", () => {
    useProjectStore.setState({
      projects: [{ id: "p1", name: "The Lanterns of Port Ashen", createdAt: "", updatedAt: "", wordCount: 0 }],
      activeProjectId: "p1",
    } as never);
    render(<EditorTopBar />);
    const input = screen.getByRole("textbox", { name: "Project name" });
    expect((input as HTMLInputElement).value).toBe("The Lanterns of Port Ashen");
    expect(input.getAttribute("title")).toBe("The Lanterns of Port Ashen");
  });
});
