/** @vitest-environment happy-dom */
/**
 * Crash-recovery journal: unsaved bodies are written locally (debounced) so a
 * force-quit / kill / crash can't lose them; cleared once the DB confirms.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  JOURNAL_DEBOUNCE_MS,
  JOURNAL_MAX_WAIT_MS,
  bodyHash,
  decideRecovery,
  editJournal,
  journalSlot,
  journalStateSizeForTests,
  type JournalEntry,
} from "@/lib/editJournal";

function entry(patch: Partial<JournalEntry> = {}): JournalEntry {
  return {
    v: 1,
    projectId: "p",
    docId: "d",
    rev: 5,
    writtenAt: Date.parse("2026-09-24T12:00:00Z"),
    baseHash: bodyHash("<p>old</p>"),
    body: "<p>journal</p>",
    ...patch,
  };
}

describe("decideRecovery", () => {
  const db = (body: string, updatedAt = "2026-09-24T11:00:00Z") => ({ body, updatedAt });

  it("discards when the DB already has the journal text", () => {
    expect(decideRecovery(entry(), db("<p>journal</p>"))).toBe("discard");
  });
  it("restores when the DB still holds the body the edits were based on", () => {
    expect(decideRecovery(entry(), db("<p>old</p>", "2026-09-24T13:00:00Z"))).toBe(
      "restore",
    );
  });
  it("restores when the journal was written after the DB copy", () => {
    expect(decideRecovery(entry(), db("<p>other</p>", "2026-09-24T11:59:00Z"))).toBe(
      "restore",
    );
  });
  it("asks when the DB changed elsewhere after the journal was written", () => {
    expect(decideRecovery(entry(), db("<p>other</p>", "2026-09-24T12:30:00Z"))).toBe(
      "ask",
    );
  });
  it("reports a missing document", () => {
    expect(decideRecovery(entry(), null)).toBe("missing");
  });
});

describe("editJournal manager", () => {
  let n = 0;
  let d = "d0";
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    d = `doc${++n}`;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const listed = async () =>
    (await editJournal.list("p")).filter((e) => e.docId === d);

  it("writes the newest body after the debounce", async () => {
    editJournal.noteConfirmedBody(d, "<p>old</p>");
    editJournal.noteLocalBody("p", d, 1, "<p>a</p>");
    editJournal.noteLocalBody("p", d, 2, "<p>ab</p>");
    expect(await listed()).toEqual([]);
    await vi.advanceTimersByTimeAsync(JOURNAL_DEBOUNCE_MS);
    const [e] = await listed();
    expect(e).toMatchObject({ docId: d, rev: 2, body: "<p>ab</p>" });
    expect(e!.baseHash).toBe(bodyHash("<p>old</p>"));
  });

  it("continuous typing still writes by the max wait", async () => {
    for (let i = 0; i < 20; i++) {
      editJournal.noteLocalBody("p", d, i + 1, `<p>${"x".repeat(i)}</p>`);
      await vi.advanceTimersByTimeAsync(100);
      if (i * 100 >= JOURNAL_MAX_WAIT_MS) break;
    }
    expect((await listed()).length).toBe(1);
  });

  it("a confirmed save of that revision clears the entry (and a pending write)", async () => {
    editJournal.noteLocalBody("p", d, 3, "<p>abc</p>");
    await vi.advanceTimersByTimeAsync(JOURNAL_DEBOUNCE_MS);
    expect((await listed()).length).toBe(1);
    editJournal.noteLocalBody("p", d, 4, "<p>abcd</p>");
    await editJournal.noteSaved(d, 4, "<p>abcd</p>");
    await vi.advanceTimersByTimeAsync(JOURNAL_MAX_WAIT_MS);
    expect(await listed()).toEqual([]);
  });

  it("a save of an older revision keeps the newer entry and re-bases it", async () => {
    editJournal.noteLocalBody("p", d, 7, "<p>newest</p>");
    await vi.advanceTimersByTimeAsync(JOURNAL_DEBOUNCE_MS);
    await editJournal.noteSaved(d, 6, "<p>older saved</p>");
    await vi.advanceTimersByTimeAsync(JOURNAL_DEBOUNCE_MS);
    const [e] = await listed();
    expect(e).toMatchObject({ rev: 7, body: "<p>newest</p>" });
    expect(e!.baseHash).toBe(bodyHash("<p>older saved</p>"));
  });

  it("flushWrites writes pending entries immediately", async () => {
    editJournal.noteLocalBody("p", d, 1, "<p>now</p>");
    await editJournal.flushWrites();
    expect((await listed())[0]?.body).toBe("<p>now</p>");
  });

  it("forget removes a document's entry", async () => {
    editJournal.noteLocalBody("p", d, 1, "<p>x</p>");
    await editJournal.flushWrites();
    await editJournal.forget("p", d);
    expect(await listed()).toEqual([]);
  });

  it("a held entry survives later edits and saves of that document (C1)", async () => {
    const crash = entry({ projectId: "p", docId: d, body: "<p>crash text</p>", rev: 9 });
    await editJournal.hold(crash, { dropMain: true });
    editJournal.noteLocalBody("p", d, 1, "<p>new typing</p>");
    await editJournal.flushWrites();
    await editJournal.noteSaved(d, 1, "<p>new typing</p>");
    await vi.advanceTimersByTimeAsync(JOURNAL_MAX_WAIT_MS);
    const all = await listed();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ held: true, body: "<p>crash text</p>" });
  });

  it("hold with dropMain removes the main entry; several held entries coexist", async () => {
    editJournal.noteLocalBody("p", d, 1, "<p>main</p>");
    await editJournal.flushWrites();
    const [main] = await listed();
    // Session record is gone (the text is only in the held copy now).
    await editJournal.noteSaved(d, 1, "<p>main</p>");
    await editJournal.hold({ ...main!, writtenAt: 1 }, { dropMain: true });
    await editJournal.hold({ ...main!, writtenAt: 2, body: "<p>other</p>" }, { dropMain: false });
    const all = await listed();
    expect(all.every((e) => e.held)).toBe(true);
    expect(all.map((e) => e.body).sort()).toEqual(["<p>main</p>", "<p>other</p>"]);
  });

  it("discard removes exactly one held entry; forget removes main and held", async () => {
    const h1 = await editJournal.hold(entry({ docId: d, writtenAt: 10 }), { dropMain: false });
    await editJournal.hold(entry({ docId: d, writtenAt: 11, body: "<p>h2</p>" }), {
      dropMain: false,
    });
    await editJournal.discard(h1);
    expect((await listed()).map((e) => e.body)).toEqual(["<p>h2</p>"]);
    editJournal.noteLocalBody("p", d, 1, "<p>main</p>");
    await editJournal.flushWrites();
    await editJournal.forget("p", d);
    expect(await listed()).toEqual([]);
  });

  it("held slots are distinct from the main slot", () => {
    expect(journalSlot({ docId: "x", writtenAt: 5 })).toBe("x");
    expect(journalSlot({ docId: "x", writtenAt: 5, held: true })).toBe("x__held_5");
  });

  it("a lazy body is only built when the entry is written", async () => {
    let calls = 0;
    const build = () => {
      calls += 1;
      return `{"n":${calls}}`;
    };
    editJournal.noteLocalBody("p", d, 1, build, "bible");
    editJournal.noteLocalBody("p", d, 2, build, "bible");
    expect(calls).toBe(0);
    await vi.advanceTimersByTimeAsync(JOURNAL_DEBOUNCE_MS);
    expect(calls).toBe(1);
    const [e] = await listed();
    expect(e).toMatchObject({ kind: "bible", rev: 2, body: '{"n":1}' });
  });

  it("bookkeeping maps don't grow for other projects' documents (M4)", async () => {
    for (let i = 0; i < 5; i++) {
      editJournal.noteConfirmedBody(`other-${n}-${i}`, "<p>x</p>", "other-project");
      editJournal.noteLocalBody("other-project", `other-${n}-${i}`, i + 1, "<p>y</p>");
      await editJournal.flushWrites();
      await editJournal.noteSaved(`other-${n}-${i}`, i + 1, "<p>y</p>");
    }
    editJournal.pruneExcept("p");
    const sizes = journalStateSizeForTests();
    expect(sizes.chains).toBe(0);
    expect(sizes.confirmedFor("other-project")).toBe(0);
  });
});
