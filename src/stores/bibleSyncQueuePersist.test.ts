/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/bible/api", () => ({
  bibleApi: {
    saveStoryBible: vi.fn(async () => undefined),
    getStoryBible: vi.fn(),
    parse: vi.fn(),
  },
}));

import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import type { SyncAction } from "@/domain/bibleSync/applyPolicy";
import { syncActionsToReviewItems } from "@/domain/bibleSync/reviewQueue";
import { projectsApi } from "@/domain/projects/api";
import { loadPendingQuiet, savePendingQuiet } from "@/domain/bibleSync/idlePendingPersist";
import {
  IDLE_SYNC_STORAGE_KEY,
  loadIdleDocState,
  saveIdleDocState,
} from "@/domain/bibleSync/idleSyncPersist";
import { useProjectStore } from "@/stores/projectStore";
import { DISMISSED_STORAGE_PREFIX } from "@/stores/bibleSyncStore";
import {
  QUEUE_MAX,
  QUEUE_MAX_BYTES,
  QUEUE_MAX_PROJECTS,
  QUEUE_STORAGE_PREFIX,
  hydrateReviewQueue,
  installReviewQueuePersistence,
  __resetReviewQueuePersistenceForTests,
} from "@/stores/bibleSyncQueuePersist";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";

function data() {
  const d = emptyStoryBibleData();
  d.characters.push(newEmptyCharacter({ id: "c-mara", name: "Mara Voss", role: "Protagonist" }));
  return d;
}
const item = (a: SyncAction, projectId = "p1") =>
  syncActionsToReviewItems([a], { documentId: "d1", projectId })[0]!;

let uninstall: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  __resetReviewQueuePersistenceForTests();
  useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {}, reviewPanelOpen: false });
  useBibleStore.setState({ projectId: null, hydrated: false, data: emptyStoryBibleData() });
});
afterEach(() => {
  uninstall?.();
  uninstall = null;
});

describe("review queue persistence (item 4)", () => {
  it("writes the queue per project and restores it on project load", () => {
    uninstall = installReviewQueuePersistence();
    useBibleStore.setState({ projectId: "p1", hydrated: true, data: data() });
    const upd = item({ type: "update", entity: "character", id: "c-mara", patch: { appearance: "scar" } });
    const other = item({ type: "other", reason: "world rule" }, "p2");
    useBibleSyncStore.getState().enqueue([upd, other]);
    expect(JSON.parse(localStorage.getItem(`${QUEUE_STORAGE_PREFIX}p1`)!)).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(`${QUEUE_STORAGE_PREFIX}p2`)!)).toHaveLength(1);

    // "Restart": memory gone, storage kept.
    uninstall();
    __resetReviewQueuePersistenceForTests();
    useBibleSyncStore.setState({ reviewQueue: [] });
    useBibleStore.setState({ projectId: null, hydrated: false });
    uninstall = installReviewQueuePersistence();
    useBibleStore.setState({ projectId: "p1", hydrated: true, data: data() });
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual([upd.id]);
  });

  it("Factions items (create + move-to-Factions) survive a restart", () => {
    uninstall = installReviewQueuePersistence();
    const d = data();
    d.characters.push(newEmptyCharacter({ id: "c-guild", name: "Old Guild", role: "Supporting" }));
    useBibleStore.setState({ projectId: "p1", hydrated: true, data: d });
    const create = item({ type: "create", entity: "faction", name: "Salt Crew", reviewReason: "weak" });
    const move = item({ type: "moveToFaction", id: "c-guild", name: "Old Guild" });
    expect([create.kind, move.kind]).toEqual(["faction", "faction"]);
    useBibleSyncStore.getState().enqueue([create, move]);

    uninstall();
    __resetReviewQueuePersistenceForTests();
    useBibleSyncStore.setState({ reviewQueue: [] });
    useBibleStore.setState({ projectId: null, hydrated: false });
    uninstall = installReviewQueuePersistence();
    useBibleStore.setState({ projectId: "p1", hydrated: true, data: d });
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id).sort()).toEqual(
      [create.id, move.id].sort(),
    );
  });

  it("dismiss / apply removes the item from storage", () => {
    uninstall = installReviewQueuePersistence();
    useBibleStore.setState({ projectId: "p1", hydrated: true, data: data() });
    const upd = item({ type: "update", entity: "character", id: "c-mara", patch: { appearance: "scar" } });
    useBibleSyncStore.getState().enqueue([upd]);
    useBibleSyncStore.getState().dismiss(upd.id);
    expect(localStorage.getItem(`${QUEUE_STORAGE_PREFIX}p1`)).toBeNull();
  });

  it("on load drops items whose target card is gone and creates already in the Bible", () => {
    const gone = item({ type: "update", entity: "character", id: "c-deleted", patch: { appearance: "x" } });
    const done = item({ type: "create", entity: "character", role: "Mentor", name: "Mara Voss" });
    const keep = item({ type: "create", entity: "character", role: "Mentor", name: "Iven" });
    localStorage.setItem(`${QUEUE_STORAGE_PREFIX}p1`, JSON.stringify([gone, done, keep, { junk: true }]));
    hydrateReviewQueue("p1", data());
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual([keep.id]);
  });

  it("caps stored items per project", () => {
    uninstall = installReviewQueuePersistence();
    useBibleStore.setState({ projectId: "p1", hydrated: true, data: data() });
    const many = Array.from({ length: QUEUE_MAX + 20 }, (_, i) =>
      item({ type: "other", reason: `note ${i}` }),
    );
    useBibleSyncStore.getState().enqueue(many);
    const stored = JSON.parse(localStorage.getItem(`${QUEUE_STORAGE_PREFIX}p1`)!);
    expect(stored).toHaveLength(QUEUE_MAX);
    expect(stored[stored.length - 1].id).toBe(many[many.length - 1]!.id);
  });

  it("closing the Bible modal collapses the review section (nit)", () => {
    useBibleSyncStore.getState().setReviewPanelOpen(true);
    useBibleStore.setState({ modalOpen: true });
    useBibleStore.getState().closeModal();
    expect(useBibleSyncStore.getState().reviewPanelOpen).toBe(false);
  });
});

describe("review queue storage bounds and project delete (review I4)", () => {
  const big = (i: number, projectId = "p1") =>
    item({ type: "other", reason: `note ${i} ${"x".repeat(2_000)}` }, projectId);

  it("caps a project's stored queue by bytes, keeping the newest", () => {
    uninstall = installReviewQueuePersistence();
    useBibleStore.setState({ projectId: "p1", hydrated: true, data: data() });
    useBibleSyncStore.getState().enqueue(Array.from({ length: 60 }, (_, i) => big(i)));
    const raw = localStorage.getItem(`${QUEUE_STORAGE_PREFIX}p1`)!;
    expect(raw.length).toBeLessThanOrEqual(QUEUE_MAX_BYTES);
    const stored = JSON.parse(raw) as { detail: string; title: string }[];
    expect(stored.length).toBeGreaterThan(0);
    expect(stored.length).toBeLessThan(60);
    expect(JSON.stringify(stored[stored.length - 1])).toContain("note 59");
  });

  it(`keeps queues for at most QUEUE_MAX_PROJECTS projects (least recent dropped)`, () => {
    uninstall = installReviewQueuePersistence();
    for (let i = 0; i <= QUEUE_MAX_PROJECTS; i++) {
      useBibleSyncStore
        .getState()
        .enqueue([item({ type: "other", reason: `r${i}` }, `proj${i}`)]);
    }
    expect(localStorage.getItem(`${QUEUE_STORAGE_PREFIX}proj0`)).toBeNull();
    expect(localStorage.getItem(`${QUEUE_STORAGE_PREFIX}proj${QUEUE_MAX_PROJECTS}`)).not.toBeNull();
    const slots = Object.keys(localStorage).filter((k) => k.startsWith(QUEUE_STORAGE_PREFIX));
    expect(slots.length).toBeLessThanOrEqual(QUEUE_MAX_PROJECTS);
  });

  it("deleting a project forgets its queue, dismissed keys and idle state", async () => {
    uninstall = installReviewQueuePersistence();
    const doomed = await projectsApi.createProject("Doomed");
    const kept = await projectsApi.createProject("Kept");
    useProjectStore.setState({ projects: [doomed, kept] as never, activeProjectId: null });
    const a = item({ type: "other", reason: "a" }, doomed.id);
    const b = item({ type: "other", reason: "b" }, kept.id);
    useBibleSyncStore.getState().enqueue([a, b]);
    const d = item({ type: "other", reason: "dismiss me" }, doomed.id);
    useBibleSyncStore.getState().enqueue([d]);
    useBibleSyncStore.getState().dismiss(d.id);
    saveIdleDocState("doc-doomed", { hash: "h", projectId: doomed.id });
    saveIdleDocState("doc-kept", { hash: "h", projectId: kept.id });
    savePendingQuiet("doc-doomed", { projectId: doomed.id, dueAt: 1 });
    savePendingQuiet("doc-kept", { projectId: kept.id, dueAt: 1 });
    expect(localStorage.getItem(`${DISMISSED_STORAGE_PREFIX}${doomed.id}`)).not.toBeNull();

    await useProjectStore.getState().deleteProject(doomed.id);

    expect(localStorage.getItem(`${QUEUE_STORAGE_PREFIX}${doomed.id}`)).toBeNull();
    expect(localStorage.getItem(`${DISMISSED_STORAGE_PREFIX}${doomed.id}`)).toBeNull();
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.projectId)).toEqual([kept.id]);
    expect(useBibleSyncStore.getState().dismissedKeysFor(doomed.id)).toEqual([]);
    expect(loadIdleDocState("doc-doomed")).toBeNull();
    // Pending quiet updates of the deleted project are forgotten too.
    expect(Object.keys(loadPendingQuiet())).toEqual(["doc-kept"]);
    expect(loadIdleDocState("doc-kept")?.hash).toBe("h");
    expect(localStorage.getItem(`${QUEUE_STORAGE_PREFIX}${kept.id}`)).not.toBeNull();
    expect(localStorage.getItem(IDLE_SYNC_STORAGE_KEY)).not.toBeNull();
  });
});
