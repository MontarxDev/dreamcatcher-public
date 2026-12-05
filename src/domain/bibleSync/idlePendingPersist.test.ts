/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it } from "vitest";
import {
  PENDING_QUIET_MAX,
  PENDING_QUIET_STORAGE_KEY,
  clearPendingQuietStorage,
  forgetPendingQuiet,
  forgetPendingQuietProject,
  loadPendingQuiet,
  pendingQuietFor,
  savePendingQuiet,
} from "@/domain/bibleSync/idlePendingPersist";

beforeEach(() => localStorage.clear());

describe("pending quiet update storage", () => {
  it("round-trips an entry per chapter (latest write wins)", () => {
    savePendingQuiet("d1", { projectId: "p1", dueAt: 100 });
    savePendingQuiet("d1", { projectId: "p1", dueAt: 200, hash: "h1" });
    savePendingQuiet("d2", { projectId: "p2", dueAt: 300 });
    const all = loadPendingQuiet();
    expect(Object.keys(all).sort()).toEqual(["d1", "d2"]);
    expect(all.d1).toMatchObject({ projectId: "p1", dueAt: 200, hash: "h1" });
    expect(pendingQuietFor("p1").map((e) => e.docId)).toEqual(["d1"]);
  });

  it("keeps a known hash when a later write doesn't carry one", () => {
    savePendingQuiet("d1", { projectId: "p1", dueAt: 100, hash: "h1" });
    savePendingQuiet("d1", { projectId: "p1", dueAt: 150 });
    expect(loadPendingQuiet().d1).toMatchObject({ dueAt: 150, hash: "h1" });
    // An explicit null clears it (text changed and nobody stamped it yet).
    savePendingQuiet("d1", { projectId: "p1", dueAt: 160, hash: null });
    expect(loadPendingQuiet().d1?.hash).toBeUndefined();
  });

  it("forgets one chapter or a whole project", () => {
    savePendingQuiet("d1", { projectId: "p1", dueAt: 1 });
    savePendingQuiet("d2", { projectId: "p1", dueAt: 2 });
    savePendingQuiet("d3", { projectId: "p2", dueAt: 3 });
    forgetPendingQuiet("d1");
    expect(Object.keys(loadPendingQuiet()).sort()).toEqual(["d2", "d3"]);
    forgetPendingQuietProject("p1");
    expect(Object.keys(loadPendingQuiet())).toEqual(["d3"]);
    forgetPendingQuiet("d3");
    expect(localStorage.getItem(PENDING_QUIET_STORAGE_KEY)).toBeNull();
  });

  it("keeps only the newest entries", () => {
    for (let i = 0; i < PENDING_QUIET_MAX + 5; i += 1) {
      savePendingQuiet(`d${i}`, { projectId: "p1", dueAt: i, savedAt: 1000 + i });
    }
    const all = loadPendingQuiet();
    expect(Object.keys(all)).toHaveLength(PENDING_QUIET_MAX);
    expect(all.d0).toBeUndefined();
    expect(all[`d${PENDING_QUIET_MAX + 4}`]).toBeDefined();
  });

  it("ignores malformed storage and malformed entries", () => {
    localStorage.setItem(PENDING_QUIET_STORAGE_KEY, "{nope");
    expect(loadPendingQuiet()).toEqual({});
    localStorage.setItem(
      PENDING_QUIET_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        entries: {
          ok: { projectId: "p1", dueAt: 5, savedAt: 1 },
          noProject: { dueAt: 5, savedAt: 1 },
          badDue: { projectId: "p1", dueAt: "soon", savedAt: 1 },
        },
      }),
    );
    expect(Object.keys(loadPendingQuiet())).toEqual(["ok"]);
    clearPendingQuietStorage();
    expect(localStorage.getItem(PENDING_QUIET_STORAGE_KEY)).toBeNull();
  });
});
