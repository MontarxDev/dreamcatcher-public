/** @vitest-environment happy-dom */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecyclingBinPanel } from "@/components/recycle/RecyclingBinPanel";
import { useRecycleStore } from "@/stores/recycleStore";

describe("no per-item 'Delete forever' action (never-delete rule)", () => {
  afterEach(() => {
    cleanup();
    useRecycleStore.setState({ panelOpen: false, rows: [] } as never);
  });

  it("a bin row offers Restore only; Empty bin stays in the footer", () => {
    useRecycleStore.setState({
      panelOpen: true,
      filter: "all",
      loading: false,
      rows: [{ id: "project:p1", kind: "project", title: "Old draft", deletedAt: new Date().toISOString(), refId: "p1", projectName: null }],
      refresh: vi.fn(async () => undefined),
      restoreRow: vi.fn(async () => undefined),
      emptyBin: vi.fn(async () => ({ attempted: 1, remaining: 0 })),
    } as never);
    render(<RecyclingBinPanel />);
    expect(screen.getByRole("button", { name: /Restore/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Delete$|Delete forever|Delete permanently/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Empty bin" })).toBeTruthy();
  });

  it("the store has no per-item purge action", () => {
    expect("purgeRow" in useRecycleStore.getState()).toBe(false);
    expect(typeof useRecycleStore.getState().emptyBin).toBe("function");
  });

  it("no source file offers a 'Delete forever' action", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(tsx?|json)$/.test(f) && !/\.test\.tsx?$/.test(f)) files.push(p);
      }
    };
    walk(join(process.cwd(), "src"));
    const hits = files.filter((f) => /delete forever|purgeRow|permanentDeleteCopy/i.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
