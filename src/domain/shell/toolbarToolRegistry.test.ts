import { describe, expect, it } from "vitest";
import {
  ALL_TOOLBAR_TOOL_IDS,
  getToolbarTool,
  isKnownToolbarToolId,
  moreToolsIntent,
  moreToolsMenuGroups,
  MORE_TOOLS_GROUP_ORDER,
  resolveUnpinnedHost,
  shellDismissableOpenTools,
  toolbarToolLabel,
  toolbarToolMoreLabel,
  TOOLBAR_TOOL_DEFS,
  TOOLBAR_TOOL_LABELS,
  toolRequiresAi,
  toolsInGroup,
  type ToolbarToolId,
} from "@/domain/shell/toolbarToolRegistry";

describe("toolbarToolRegistry", () => {
  it("lists every pin-able tool exactly once", () => {
    const ids = TOOLBAR_TOOL_DEFS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ALL_TOOLBAR_TOOL_IDS).toEqual(ids);
    expect(ALL_TOOLBAR_TOOL_IDS).toEqual(
      expect.arrayContaining([
        "write",
        "rewrite",
        "describe",
        "brainstorm",
        "analyze",
        "feedback",
        "visualize",
        "firstDraft",
        "canvas",
        "worldMap",
        "expand",
        "quickEdit",
        "shrinkRay",
        "sensoryRewrite",
        "continuity",
        "promiseTracker",
        "plugins",
        "changePov",
      ]),
    );
  });

  it("exposes labels for every tool id", () => {
    for (const id of ALL_TOOLBAR_TOOL_IDS) {
      expect(TOOLBAR_TOOL_LABELS[id]).toBeTruthy();
      expect(toolbarToolLabel(id)).toBe(TOOLBAR_TOOL_LABELS[id]);
    }
  });

  it("uses a longer More label for Analyze", () => {
    expect(toolbarToolMoreLabel("analyze")).toBe("Analyze this chapter");
    expect(toolbarToolLabel("analyze")).toBe("Analyze");
    expect(toolbarToolMoreLabel("write")).toBe("Write");
  });

  it("groups More Tools in product order without dropping tools", () => {
    const groups = moreToolsMenuGroups();
    expect(groups.map((g) => g.group)).toEqual(MORE_TOOLS_GROUP_ORDER);
    expect(groups.find((g) => g.group === "writing")?.label).toBe("Writing");
    expect(groups.find((g) => g.group === "storyMap")?.label).toBe(
      "Story & map",
    );

    const listed = groups.flatMap((g) => g.tools.map((t) => t.id));
    expect(listed.sort()).toEqual([...ALL_TOOLBAR_TOOL_IDS].sort());
  });

  it("writing group is the four primary drafting tools", () => {
    expect(toolsInGroup("writing").map((t) => t.id)).toEqual([
      "write",
      "rewrite",
      "describe",
      "brainstorm",
    ]);
  });

  it("maps More intents: shell tools defer openTool", () => {
    for (const id of ["write", "rewrite", "describe", "brainstorm"] as const) {
      expect(moreToolsIntent(id)).toEqual({
        kind: "shellTool",
        tool: id,
      });
    }
  });

  it("maps More intents: store panels, sections, runAi, analyze, expand", () => {
    expect(moreToolsIntent("firstDraft")).toEqual({
      kind: "storePanel",
      panel: "draft",
    });
    expect(moreToolsIntent("canvas")).toEqual({
      kind: "storePanel",
      panel: "canvas",
    });
    expect(moreToolsIntent("worldMap")).toEqual({
      kind: "storePanel",
      panel: "worldMap",
    });
    expect(moreToolsIntent("plugins")).toEqual({
      kind: "storePanel",
      panel: "plugins",
    });
    expect(moreToolsIntent("promiseTracker")).toEqual({
      kind: "storePanel",
      panel: "promiseTracker",
    });
    expect(moreToolsIntent("continuity")).toEqual({
      kind: "storePanel",
      panel: "continuityCoach",
    });
    expect(moreToolsIntent("feedback")).toEqual({
      kind: "moreSection",
      section: "feedback",
    });
    expect(moreToolsIntent("quickEdit")).toEqual({
      kind: "moreSection",
      section: "quickEdit",
    });
    expect(moreToolsIntent("visualize")).toEqual({
      kind: "moreSection",
      section: "visualize",
    });
    expect(moreToolsIntent("analyze")).toEqual({ kind: "analyzeInMore" });
    expect(moreToolsIntent("expand")).toEqual({ kind: "expandMore" });
    expect(moreToolsIntent("shrinkRay")).toEqual({
      kind: "runAi",
      run: "shrinkRay",
    });
    expect(moreToolsIntent("sensoryRewrite")).toEqual({
      kind: "runAi",
      run: "sensoryRewrite",
    });
  });

  it("marks run-only tools as requiring AI", () => {
    expect(toolRequiresAi("shrinkRay")).toBe(true);
    expect(toolRequiresAi("sensoryRewrite")).toBe(true);
    expect(toolRequiresAi("continuity")).toBe(false);
    expect(toolRequiresAi("write")).toBe(false);
    expect(toolRequiresAi("analyze")).toBe(false);
  });

  it("resolveUnpinnedHost prefers real panels when unpinned", () => {
    const empty: ToolbarToolId[] = [];
    expect(resolveUnpinnedHost("write", empty)).toEqual({
      toolId: "write",
      host: "writePanel",
    });
    expect(resolveUnpinnedHost("rewrite", empty)).toEqual({
      toolId: "rewrite",
      host: "rewritePanel",
    });
    expect(resolveUnpinnedHost("describe", empty)).toEqual({
      toolId: "describe",
      host: "describePanel",
    });
    expect(resolveUnpinnedHost("brainstorm", empty)).toEqual({
      toolId: "brainstorm",
      host: "brainstormPanel",
    });
    expect(resolveUnpinnedHost("analyze", empty)).toEqual({
      toolId: "analyze",
      host: "analyzePanel",
    });
    expect(resolveUnpinnedHost("feedback", empty)).toEqual({
      toolId: "feedback",
      host: "feedbackPanel",
    });
    expect(resolveUnpinnedHost("visualize", empty)).toEqual({
      toolId: "visualize",
      host: "visualizePanel",
    });
    expect(resolveUnpinnedHost("quickEdit", empty)).toEqual({
      toolId: "quickEdit",
      host: "quickEditPanel",
    });
  });

  it("resolveUnpinnedHost returns null when pinned or no host", () => {
    expect(resolveUnpinnedHost("write", ["write"])).toBeNull();
    expect(resolveUnpinnedHost("rewrite", ["rewrite", "describe"])).toBeNull();
    expect(resolveUnpinnedHost(null, [])).toBeNull();
    expect(resolveUnpinnedHost("more", [])).toBeNull();
    expect(resolveUnpinnedHost("expand-more", [])).toBeNull();
    // Store-owned / run tools have no unpinned shell host
    expect(resolveUnpinnedHost("draft", [])).toBeNull();
    expect(getToolbarTool("firstDraft").unpinnedHost).toBe("none");
    expect(getToolbarTool("shrinkRay").unpinnedHost).toBe("none");
  });

  it("shellDismissableOpenTools covers flyouts and panel hosts", () => {
    const keys = shellDismissableOpenTools();
    expect(keys).toEqual(
      expect.arrayContaining([
        "more",
        "expand-more",
        "write",
        "rewrite",
        "describe",
        "brainstorm",
        "analyze",
        "feedback",
        "visualize",
        "quickEdit",
      ]),
    );
    expect(keys).not.toContain("firstDraft");
  });

  it("isKnownToolbarToolId guards pin allowlist", () => {
    expect(isKnownToolbarToolId("write")).toBe(true);
    expect(isKnownToolbarToolId("bogus")).toBe(false);
  });

  it("getToolbarTool throws on unknown id", () => {
    expect(() => getToolbarTool("nope" as ToolbarToolId)).toThrow(/Unknown/);
  });
});
