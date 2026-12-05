/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncBibleAfterAcceptedChange } from "@/domain/bibleSync/afterAcceptedChange";
import type { DocumentNode } from "@/domain/projects/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";

const doc = (patch: Partial<DocumentNode> = {}) =>
  ({ id: "ch3", projectId: "p", kind: "document", title: "Harvest", body: "<p>Tom took the speedo.</p>", sortOrder: 3, deletedAt: null, ...patch }) as unknown as DocumentNode;

describe("Bible update after an accepted AI change (tester round, item 18)", () => {
  beforeEach(() => {
    useBibleStore.setState({ enabled: true });
    useProjectStore.setState({ documents: [doc()] });
  });

  it("syncs only the changed chapter, with its saved text, in the background", async () => {
    const sync = vi.fn(async () => ({ status: "synced" as const, result: {} as never }));
    const r = await syncBibleAfterAcceptedChange("ch3", { delayMs: 0, sync, aiReady: () => true });
    expect(r).toBe("synced");
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: "ch3", bodyHtmlOrPlain: "<p>Tom took the speedo.</p>", manual: false, background: true }),
    );
  });

  it("does nothing with no AI, the Bible off, or a chapter hidden from AI", async () => {
    const sync = vi.fn();
    expect(await syncBibleAfterAcceptedChange("ch3", { delayMs: 0, sync, aiReady: () => false })).toBe("skipped");
    useBibleStore.setState({ enabled: false });
    expect(await syncBibleAfterAcceptedChange("ch3", { delayMs: 0, sync, aiReady: () => true })).toBe("skipped");
    useBibleStore.setState({ enabled: true });
    useProjectStore.setState({ documents: [doc({ excludeFromAi: true })] });
    expect(await syncBibleAfterAcceptedChange("ch3", { delayMs: 0, sync, aiReady: () => true })).toBe("skipped");
    expect(sync).not.toHaveBeenCalled();
  });
});
