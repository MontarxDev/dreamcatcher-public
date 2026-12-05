/** @vitest-environment happy-dom */
/**
 * I7: Story Bible edits are crash-journaled like chapters (the 500 ms Bible
 * save debounce, or a failing save, can't lose an edit) and restored when
 * the project's Bible loads. M1: an older Bible load can't win.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bibleApi } from "@/domain/bible/api";
import { emptyStoryBibleData, type StoryBibleData } from "@/domain/bible/types";
import {
  bibleJournalId,
  bodyHash,
  editJournal,
  type JournalEntry,
} from "@/lib/editJournal";
import { flushPendingBiblePersist, useBibleStore } from "@/stores/bibleStore";
import { useToastStore } from "@/stores/toastStore";

let n = 0;
const newProjectId = () => `bible-journal-${++n}-${Date.now()}`;

function withBraindump(text: string): StoryBibleData {
  const d = emptyStoryBibleData();
  d.overview.braindump = text;
  return d;
}

async function dbData(projectId: string): Promise<StoryBibleData> {
  return bibleApi.parse(await bibleApi.getStoryBible(projectId));
}

async function bibleEntries(projectId: string): Promise<JournalEntry[]> {
  return (await editJournal.list(projectId)).filter((e) => e.kind === "bible");
}

function writeEntry(projectId: string, patch: Partial<JournalEntry>): void {
  const entry: JournalEntry = {
    v: 1,
    projectId,
    docId: bibleJournalId(projectId),
    kind: "bible",
    rev: 4,
    writtenAt: Date.parse("2000-01-01T00:00:00Z"),
    baseHash: "",
    body: "{}",
    ...patch,
  };
  localStorage.setItem(
    `dc.journal.v1.${projectId}.${bibleJournalId(projectId)}`,
    JSON.stringify(entry),
  );
}

const toasts = () => useToastStore.getState().toasts;

beforeEach(async () => {
  localStorage.clear();
  useToastStore.setState({ toasts: [] });
  await useBibleStore.getState().loadForProject(null);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Story Bible crash journal (I7)", () => {
  it("an edit is journaled before its debounced save and cleared once saved", async () => {
    const p = newProjectId();
    await useBibleStore.getState().loadForProject(p);
    vi.useFakeTimers();
    useBibleStore.getState().setData(withBraindump("idea"));
    await vi.advanceTimersByTimeAsync(300);
    const [e] = await bibleEntries(p);
    expect(e?.docId).toBe(bibleJournalId(p));
    expect(JSON.parse(e!.body).overview.braindump).toBe("idea");
    await vi.advanceTimersByTimeAsync(600);
    vi.useRealTimers();
    await vi.waitFor(async () => expect(await bibleEntries(p)).toEqual([]));
    expect((await dbData(p)).overview.braindump).toBe("idea");
  });

  it("a hard crash inside the debounce is recovered, saved and announced at the next load", async () => {
    const p = newProjectId();
    const base = JSON.stringify(await dbData(p));
    writeEntry(p, {
      baseHash: bodyHash(base),
      body: JSON.stringify(withBraindump("lost idea")),
    });
    await useBibleStore.getState().loadForProject(p);
    expect(useBibleStore.getState().data.overview.braindump).toBe("lost idea");
    expect((await dbData(p)).overview.braindump).toBe("lost idea");
    expect(toasts().some((t) => /Recovered unsaved Story Bible/.test(t.message))).toBe(true);
    await vi.waitFor(async () => expect(await bibleEntries(p)).toEqual([]));
  });

  it("an entry the DB already has is dropped silently", async () => {
    const p = newProjectId();
    writeEntry(p, { body: JSON.stringify(await dbData(p)) });
    await useBibleStore.getState().loadForProject(p);
    expect(await bibleEntries(p)).toEqual([]);
    expect(toasts()).toEqual([]);
  });

  it("asks (held) when the saved Bible changed after the entry; Restore applies it", async () => {
    const p = newProjectId();
    await bibleApi.saveStoryBible(p, true, withBraindump("saved later"));
    writeEntry(p, {
      baseHash: bodyHash("something else"),
      body: JSON.stringify(withBraindump("older unsaved")),
    });
    await useBibleStore.getState().loadForProject(p);
    expect(useBibleStore.getState().data.overview.braindump).toBe("saved later");
    expect((await bibleEntries(p)).map((e) => e.held)).toEqual([true]);
    const t = toasts().find((x) => x.action?.label === "Restore");
    expect(t?.message).toMatch(/Story Bible/);
    expect(t?.secondaryAction?.label).toBe("Discard");
    t!.action!.onClick();
    await vi.waitFor(async () =>
      expect((await dbData(p)).overview.braindump).toBe("older unsaved"),
    );
    expect(useBibleStore.getState().data.overview.braindump).toBe("older unsaved");
    await vi.waitFor(async () => expect(await bibleEntries(p)).toEqual([]));
  });

  it("an ignored ask survives later Bible edits and saves", async () => {
    const p = newProjectId();
    await bibleApi.saveStoryBible(p, true, withBraindump("saved later"));
    writeEntry(p, {
      baseHash: bodyHash("something else"),
      body: JSON.stringify(withBraindump("older unsaved")),
    });
    await useBibleStore.getState().loadForProject(p);
    useBibleStore.getState().setData(withBraindump("new edit"));
    await flushPendingBiblePersist();
    await editJournal.flushWrites();
    const left = await bibleEntries(p);
    expect(left.map((e) => [e.held, JSON.parse(e.body).overview.braindump])).toEqual([
      [true, "older unsaved"],
    ]);
  });

  it("switching projects while the Bible save fails keeps the edit and restores it on return", async () => {
    const p1 = newProjectId();
    const p2 = newProjectId();
    await useBibleStore.getState().loadForProject(p1);
    const spy = vi.spyOn(bibleApi, "saveStoryBible").mockRejectedValue(new Error("disk"));
    useBibleStore.getState().setData(withBraindump("unsaved while failing"));
    expect(await flushPendingBiblePersist()).toBe(false);
    await useBibleStore.getState().loadForProject(p2);
    expect(useBibleStore.getState().projectId).toBe(p2);
    spy.mockRestore();
    await useBibleStore.getState().loadForProject(p1);
    expect(useBibleStore.getState().data.overview.braindump).toBe("unsaved while failing");
    expect((await dbData(p1)).overview.braindump).toBe("unsaved while failing");
  });
});

describe("Bible load is last-wins (M1)", () => {
  it("a slow load of an older project can't replace the newer one", async () => {
    const p1 = newProjectId();
    const p2 = newProjectId();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const real = bibleApi.getStoryBible.bind(bibleApi);
    vi.spyOn(bibleApi, "getStoryBible").mockImplementation(async (id: string) => {
      if (id === p1) await gate;
      return real(id);
    });
    const slow = useBibleStore.getState().loadForProject(p1);
    await useBibleStore.getState().loadForProject(p2);
    release();
    await slow;
    expect(useBibleStore.getState().projectId).toBe(p2);
  });
});
