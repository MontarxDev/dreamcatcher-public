/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ai/canUseAi", () => ({ canUseAi: vi.fn(() => true) }));
vi.mock("@/stores/toastStore", () => ({ toast: vi.fn() }));
vi.mock("@/ai/router", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/ai/router")>();
  return {
    ...orig,
    callAI: vi.fn(),
    routeInfoOf: vi.fn(() => ({ provider: "grok", model: "grok-3-mini", retried: false })),
    aiCallsInFlight: vi.fn(() => ({ foreground: 0, background: 0 })),
  };
});

import { canUseAi } from "@/ai/canUseAi";
import { aiCallsInFlight, callAI, routeInfoOf, setAiSettings } from "@/ai/router";
import { DEFAULT_AI_SETTINGS } from "@/ai/types";
import { emptyStoryBibleData, newEmptyCharacter, type StoryBibleData } from "@/domain/bible/types";
import {
  BG_ACTIVE_QUIET_MS,
  BG_CLOUD_GAP_MS,
  BG_OLLAMA_GAP_MS,
  __resetBibleScanEngineForTests,
  __tickBibleScanForTests,
  bibleScanEngine,
  estimateRecheckAll,
  installBibleScanEngine,
} from "@/domain/bibleScan/engine";
import { __resetEngineFlightForTests } from "@/domain/bibleScan/flight";
import { __setScanStateForTests, createMemoryScanState, scanStateApi } from "@/domain/bibleScan/scanState";
import { localDay } from "@/domain/bibleScan/budget";
import { savePendingQuiet, clearPendingQuietStorage } from "@/domain/bibleSync/idlePendingPersist";
import { IDLE_BIBLE_SYNC_MS, __resetIdleBibleSyncForTests, getLastSyncHash } from "@/domain/bibleSync/idleChapterSync";
import { useBibleScanStore } from "@/stores/bibleScanStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore, BACKGROUND_BIBLE_DEFAULTS } from "@/stores/settingsStore";

const strong = (name: string, tag: string) =>
  `<p>${tag} Later that night, said ${name} to the crowd. Everyone listened to ${name} carefully.</p>`;
const known = (tag: string) => `<p>${tag} Mara Voss climbed the pier. Mara Voss waved at the gulls.</p>`;

type Doc = { id: string; title: string; body: string; excludeFromAi?: boolean; sortOrder: number };
function docs(list: Doc[]) {
  return list.map((d) => ({
    projectId: "p1",
    parentId: null,
    kind: "document",
    createdAt: "x",
    updatedAt: "x",
    deletedAt: null,
    ...d,
  }));
}
function seed(): StoryBibleData {
  const data = emptyStoryBibleData();
  data.characters = [newEmptyCharacter({ id: "char-mara", name: "Mara Voss", role: "Protagonist", personality: "keep me" })];
  return data;
}

let replies: Array<unknown | Error> = [];
const prompts: string[] = [];
function aiReplies(...r: Array<unknown | Error>) {
  replies = r;
}

async function drain(max = 30) {
  for (let i = 0; i < max; i++) {
    const before = prompts.length;
    const rowsBefore = JSON.stringify(await scanStateApi().load("p1"));
    await __tickBibleScanForTests();
    const rowsAfter = JSON.stringify(await scanStateApi().load("p1"));
    if (rowsBefore === rowsAfter && prompts.length === before) return;
  }
}
const rows = () => scanStateApi().load("p1");
const rowFor = async (docId: string) => (await rows()).filter((r) => r.documentId === docId);

function setup(list: Doc[], data = seed()) {
  useProjectStore.setState({ activeProjectId: "p1", activeDocumentId: null, documents: docs(list) as never, navInFlight: 0 });
  useBibleStore.setState({ projectId: "p1", enabled: true, hydrated: true, data });
  installBibleScanEngine();
  bibleScanEngine.scanNow();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-25T15:00:00Z"));
  localStorage.clear();
  clearPendingQuietStorage();
  __resetIdleBibleSyncForTests();
  __resetBibleScanEngineForTests();
  __resetEngineFlightForTests();
  __setScanStateForTests(createMemoryScanState());
  useSettingsStore.setState({ ...BACKGROUND_BIBLE_DEFAULTS, aiMode: "cloud" });
  setAiSettings({ ...DEFAULT_AI_SETTINGS, mode: "cloud", cloudProvider: "grok" });
  useOllamaStatusStore.setState({ connected: false });
  useBibleSyncStore.setState({ reviewQueue: [] });
  vi.mocked(canUseAi).mockReturnValue(true);
  vi.mocked(aiCallsInFlight).mockReturnValue({ foreground: 0, background: 0 });
  vi.mocked(routeInfoOf).mockImplementation(() => ({ provider: "grok", model: "grok-3-mini", retried: false }));
  prompts.length = 0;
  replies = [];
  vi.mocked(callAI).mockReset().mockImplementation(async (input) => {
    prompts.push(input.prompt);
    const next = replies.length ? replies.shift() : { actions: [] };
    if (next instanceof Error) throw next;
    return { kind: "text", text: JSON.stringify(next) };
  });
});

afterEach(() => {
  __resetBibleScanEngineForTests();
  vi.useRealTimers();
});

/** Let every AI gap elapse. */
function afterGap(ms = BG_CLOUD_GAP_MS + 1) {
  vi.setSystemTime(Date.now() + ms);
}

async function drainWithGaps(max = 20) {
  for (let i = 0; i < max; i++) {
    await drain();
    afterGap();
  }
}

describe("background Bible sync engine", () => {
  it("offline: local tier only — honest statuses, strong names added, hidden chapter never read", async () => {
    vi.mocked(canUseAi).mockReturnValue(false);
    useSettingsStore.setState({ backgroundBibleDailyAutoCreates: 1 });
    setup([
      { id: "c1", title: "Ch 1", body: strong("Tobias Crane", "S1"), sortOrder: 0 },
      { id: "c2", title: "Ch 2", body: known("S2"), sortOrder: 1 },
      { id: "h", title: "Secret", body: strong("Hidden Harrow", "SH"), excludeFromAi: true, sortOrder: 2 },
      { id: "c3", title: "Ch 3", body: strong("Oona Pell", "S3"), sortOrder: 3 },
    ]);
    await drain();
    expect(callAI).not.toHaveBeenCalled();
    expect(await rowFor("c1")).toMatchObject([{ status: "local", reason: "offline" }]);
    expect(await rowFor("c2")).toMatchObject([{ status: "ai_not_needed", reason: "gate_clear" }]);
    expect(await rowFor("h")).toEqual([]);
    const names = useBibleStore.getState().data.characters.map((c) => c.name);
    expect(names).toContain("Tobias Crane");
    expect(names).not.toContain("Hidden Harrow");
    const s = useBibleScanStore.getState();
    expect(names).not.toContain("Oona Pell"); // over today's auto-create limit → review
    expect(s.aiReason).toBe("offline");
    expect(s.counts).toMatchObject({ chapters: 4, hidden: 1, localOnly: 2, upToDate: 1 });

    // AI comes back → local parts are re-gated: c1's name is now in the
    // Bible (no AI needed); c3's is still unlisted → one AI check.
    vi.mocked(canUseAi).mockReturnValue(true);
    await drainWithGaps(3);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("S3");
    expect(await rowFor("c1")).toMatchObject([{ status: "ai_not_needed", reason: "gate_clear" }]);
    expect(await rowFor("c3")).toMatchObject([{ status: "ai" }]);
  });

  it("AI only when unclear; each prompt carries exactly one chapter part (never hidden text), bounded size", async () => {
    setup([
      { id: "c1", title: "Ch 1", body: strong("Tobias Crane", "SENT1"), sortOrder: 0 },
      { id: "c2", title: "Ch 2", body: known("SENT2"), sortOrder: 1 },
      { id: "c3", title: "Ch 3", body: strong("Oona Pell", "SENT3"), sortOrder: 2 },
      { id: "h", title: "Hidden", body: strong("Hidden Harrow", "SENTH"), excludeFromAi: true, sortOrder: 3 },
    ]);
    aiReplies(
      { actions: [{ type: "create", entity: "character", role: "Supporting", name: "Tobias Crane" }] },
      { actions: [{ type: "create", entity: "character", role: "Supporting", name: "Oona Pell" }] },
    );
    await drainWithGaps();
    expect(prompts).toHaveLength(2);
    for (const p of prompts) {
      const hits = ["SENT1", "SENT2", "SENT3", "SENTH"].filter((t) => p.includes(t));
      expect(hits).toHaveLength(1);
      expect(p).not.toContain("SENTH");
      expect(p.length / 4).toBeLessThan(255 + 470 + 3500 * 2);
    }
    expect(await rowFor("c1")).toMatchObject([{ status: "ai", aiModel: "grok-3-mini" }]);
    expect(await rowFor("c2")).toMatchObject([{ status: "ai_not_needed" }]);
    const ledger = await scanStateApi().ledgerGet("p1", localDay());
    expect(ledger.aiCalls).toBe(2);
    expect(ledger.estInTokens).toBeGreaterThan(0);
    expect(ledger.autoCreates).toBe(2);
    // Chunk runs never touch the idle path's per-chapter hash.
    expect(getLastSyncHash("c1")).toBeNull();
  });

  it("one background call at a time: the cloud gap is respected and foreground calls go first", async () => {
    setup([
      { id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 },
      { id: "c2", title: "Ch 2", body: strong("Oona Pell", "B"), sortOrder: 1 },
    ]);
    await drain();
    expect(prompts).toHaveLength(1);
    expect(useBibleScanStore.getState().aiWaiting).toBe(true);
    vi.setSystemTime(Date.now() + BG_CLOUD_GAP_MS - 1_000);
    await drain();
    expect(prompts).toHaveLength(1);
    vi.mocked(aiCallsInFlight).mockReturnValue({ foreground: 1, background: 0 });
    afterGap();
    await drain();
    expect(prompts).toHaveLength(1);
    vi.mocked(aiCallsInFlight).mockReturnValue({ foreground: 0, background: 0 });
    await drain();
    expect(prompts).toHaveLength(2);
  });

  it("Ollama slow pace: ≥ 3 min between checks and 2 min after the last keystroke", async () => {
    setAiSettings({ ...DEFAULT_AI_SETTINGS, mode: "local" });
    useSettingsStore.setState({ aiMode: "local" });
    useOllamaStatusStore.setState({ connected: true });
    setup([
      { id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 },
      { id: "c2", title: "Ch 2", body: strong("Oona Pell", "B"), sortOrder: 1 },
    ]);
    await drain();
    expect(prompts).toHaveLength(1);
    afterGap(BG_CLOUD_GAP_MS + 1);
    await drain();
    expect(prompts).toHaveLength(1);
    afterGap(BG_OLLAMA_GAP_MS);
    await drain();
    expect(prompts).toHaveLength(2);
  });

  it("daily limit: 30/day by default; here 2 — then the AI tier pauses and the local tier continues", async () => {
    // No auto-creates: local-tier names stay unlisted (in review), so they still owe an AI check.
    useSettingsStore.setState({ backgroundBibleDailyCalls: 2, backgroundBibleDailyAutoCreates: 0 });
    setup(["A", "B", "C", "D"].map((t, i) => ({ id: `c${i}`, title: `Ch ${i}`, body: strong(["Tobias Crane", "Oona Pell", "Corwin Dale", "Wren Adair"][i]!, t), sortOrder: i })));
    await drainWithGaps();
    expect(prompts).toHaveLength(2);
    expect(useBibleScanStore.getState().aiReason).toBe("budget");
    expect(useBibleScanStore.getState().today).toMatchObject({ aiCalls: 2, cap: 2 });
    const all = await rows();
    expect(all.filter((r) => r.status === "local" && r.reason === "budget")).toHaveLength(2);
    // Next local day: the limit resets and the owed parts get their check.
    vi.setSystemTime(new Date("2026-09-26T15:00:00Z"));
    await drainWithGaps();
    expect(prompts).toHaveLength(4);
  });

  it("pauses at 50 pending review items: name parts wait (no queue flooding), clear parts settle", async () => {
    useSettingsStore.setState({ backgroundBibleDailyAutoCreates: 0 });
    useBibleSyncStore.setState({
      reviewQueue: Array.from({ length: 50 }, (_, i) => ({ id: `r${i}`, key: `k${i}`, projectId: "p1", kind: "update", title: "t", detail: "d", payload: {}, createdAt: 0 })) as never,
    });
    setup([
      { id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 },
      { id: "c2", title: "Ch 2", body: known("B"), sortOrder: 1 },
    ]);
    await drain();
    expect(prompts).toHaveLength(0);
    expect(useBibleScanStore.getState().aiReason).toBe("queue_full");
    expect(await rowFor("c1")).toMatchObject([{ status: "pending" }]);
    expect(await rowFor("c2")).toMatchObject([{ status: "ai_not_needed" }]);
    expect(useBibleSyncStore.getState().reviewQueue).toHaveLength(50);
    useBibleSyncStore.setState({ reviewQueue: [] });
    await drain();
    expect(prompts).toHaveLength(1);
  });

  it("20 auto-creates per day (here 1): overflow goes to review", async () => {
    vi.mocked(canUseAi).mockReturnValue(false);
    useSettingsStore.setState({ backgroundBibleDailyAutoCreates: 1 });
    setup([{ id: "c1", title: "Ch 1", body: `${strong("Tobias Crane", "A")}${strong("Oona Pell", "B")}${strong("Corwin Dale", "C")}`, sortOrder: 0 }]);
    await drain();
    expect(useBibleStore.getState().data.characters).toHaveLength(2);
    expect(useBibleSyncStore.getState().reviewQueue.filter((i) => /daily background auto-create limit/.test(JSON.stringify(i)))).toHaveLength(2);
    expect((await scanStateApi().ledgerGet("p1", localDay())).autoCreates).toBe(1);
  });

  it("groups go to Factions; existing cards are never changed (updates → review)", async () => {
    const before = seed();
    setup([{ id: "c1", title: "Ch 1", body: `${strong("Tobias Crane", "A")}<p>The Iron Guild met.</p>`, sortOrder: 0 }]);
    aiReplies({
      actions: [
        { type: "create", entity: "faction", name: "Iron Guild", note: "smiths" },
        { type: "create", entity: "character", role: "Supporting", name: "Harbor Council" },
        { type: "update", entity: "character", id: "C1", name: "Mara Voss", patch: { personality: "changed!" } },
      ],
    });
    await drain();
    const data = useBibleStore.getState().data;
    expect(data.factions.map((f) => f.name).sort()).toEqual(["Harbor Council", "Iron Guild"]);
    expect(data.characters.some((c) => /Council|Guild/.test(c.name))).toBe(false);
    expect(data.characters.find((c) => c.id === "char-mara")).toEqual(before.characters[0]);
    expect(useBibleSyncStore.getState().reviewQueue.some((i) => i.kind === "update")).toBe(true);
    // Provenance for Undo batch.
    expect(data.factions.every((f) => f.syncOrigin?.batchId === bibleScanEngine.batchId())).toBe(true);
  });

  it("Re-check all asks the AI again for every part (within the daily limit)", async () => {
    setup([
      { id: "c1", title: "Ch 1", body: known("A"), sortOrder: 0 },
      { id: "c2", title: "Ch 2", body: known("B"), sortOrder: 1 },
    ]);
    await drainWithGaps();
    expect(prompts).toHaveLength(0);
    const est = await estimateRecheckAll();
    expect(est).toMatchObject({ parts: 2, callsLeftToday: 30, hidden: 0 });
    expect(est.estInTokens).toBeGreaterThan(0);
    expect(est.maxOutTokens).toBe(1600);
    expect(await bibleScanEngine.recheckAll()).toBe(2);
    await drainWithGaps();
    expect(prompts).toHaveLength(2);
    expect((await rows()).every((r) => r.status === "ai")).toBe(true);
  });

  it("failures back off per part and 3 in a row pause the AI tier until Resume", async () => {
    useSettingsStore.setState({ backgroundBibleDailyAutoCreates: 0 });
    setup(["A", "B", "C", "D"].map((t, i) => ({ id: `c${i}`, title: `Ch ${i}`, body: strong(["Tobias Crane", "Oona Pell", "Corwin Dale", "Wren Adair"][i]!, t), sortOrder: i })));
    aiReplies(new Error("HTTP 500"), new Error("HTTP 500"), new Error("HTTP 500"));
    await drainWithGaps(6);
    expect(prompts).toHaveLength(3);
    const failed = (await rows()).filter((r) => r.status === "failed");
    expect(failed).toHaveLength(3);
    expect(failed[0]!.reason).toMatch(/^error:/);
    expect(Date.parse(failed[0]!.nextRetryAt!) - Date.now()).toBeGreaterThan(5 * 60_000);
    expect(useBibleScanStore.getState().aiReason).toBe("breaker");
    await bibleScanEngine.resume();
    await drain();
    expect(prompts).toHaveLength(4);
  });

  it("background and main model both failing count as 2 requests (daily limit + input estimate)", async () => {
    const both = new Error("HTTP 500 main");
    vi.mocked(routeInfoOf).mockImplementation((x) =>
      x === both ? { provider: "grok", model: "grok-4", retried: true } : { provider: "grok", model: "grok-3-mini", retried: false },
    );
    setup([
      { id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 },
      { id: "c2", title: "Ch 2", body: strong("Oona Pell", "B"), sortOrder: 1 },
    ]);
    aiReplies(both, new Error("HTTP 500 single"));
    await drainWithGaps(3);
    expect(prompts).toHaveLength(2);
    expect((await rows()).filter((r) => r.status === "failed")).toHaveLength(2);
    const ledger = await scanStateApi().ledgerGet("p1", localDay());
    expect(ledger.aiCalls).toBe(3); // 2 (bg + main) + 1
    const perPrompt = prompts.map((p) => Math.ceil(p.length / 4));
    expect(ledger.estInTokens).toBeGreaterThan(perPrompt[0]! * 2 + perPrompt[1]!);
  });

  it("aborted while the main-model retry runs: both requests still count", async () => {
    let release!: () => void;
    const both = new Error("aborted");
    vi.mocked(routeInfoOf).mockImplementation((x) =>
      x === both ? { provider: "grok", model: "grok-4", retried: true } : undefined,
    );
    vi.mocked(callAI).mockImplementationOnce(async (input) => {
      prompts.push(input.prompt);
      await new Promise<void>((r) => (release = r));
      throw both;
    });
    setup([{ id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 }]);
    const t = __tickBibleScanForTests();
    await vi.waitFor(() => expect(prompts).toHaveLength(1));
    useProjectStore.setState({ documents: docs([{ id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), excludeFromAi: true, sortOrder: 0 }]) as never });
    release();
    await t;
    expect((await scanStateApi().ledgerGet("p1", localDay())).aiCalls).toBe(2);
  });

  it("hiding a chapter mid-check aborts it: no card, no AI-checked row", async () => {
    let release!: () => void;
    vi.mocked(callAI).mockImplementationOnce(async (input) => {
      prompts.push(input.prompt);
      await new Promise<void>((r) => (release = r));
      return { kind: "text", text: JSON.stringify({ actions: [{ type: "create", entity: "character", role: "Supporting", name: "Tobias Crane" }] }) };
    });
    setup([{ id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 }]);
    const t = __tickBibleScanForTests();
    await vi.waitFor(() => expect(prompts).toHaveLength(1));
    useProjectStore.setState({ documents: docs([{ id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), excludeFromAi: true, sortOrder: 0 }]) as never });
    release();
    await t;
    expect(useBibleStore.getState().data.characters.map((c) => c.name)).not.toContain("Tobias Crane");
    expect((await rowFor("c1")).some((r) => r.status === "ai")).toBe(false);
    // The request was sent, so it still counts toward today's limit.
    expect((await scanStateApi().ledgerGet("p1", localDay())).aiCalls).toBe(1);
  });

  it("a chapter with a pending quiet update (#57) is left to the idle path", async () => {
    savePendingQuiet("c1", { projectId: "p1", dueAt: Date.now() + 30_000, hash: null });
    setup([
      { id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 },
      { id: "c2", title: "Ch 2", body: known("B"), sortOrder: 1 },
    ]);
    await drain();
    expect(prompts).toHaveLength(0);
    expect(await rowFor("c1")).toEqual([]);
    expect(useBibleScanStore.getState().chapters.find((c) => c.docId === "c1")!.kind).toBe("waiting_edit");
  });

  it("mode 'local names only' never calls the AI; Pause stops everything", async () => {
    useSettingsStore.setState({ backgroundBibleScan: "local" });
    setup([{ id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 }]);
    await drain();
    expect(prompts).toHaveLength(0);
    expect(await rowFor("c1")).toMatchObject([{ status: "local", reason: "mode_local" }]);
    await bibleScanEngine.pause();
    useProjectStore.setState({ documents: docs([{ id: "c1", title: "Ch 1", body: strong("Oona Pell", "Z"), sortOrder: 0 }]) as never });
    await drain();
    expect(useBibleScanStore.getState().state).toBe("paused");
    expect(useBibleStore.getState().data.characters.map((c) => c.name)).not.toContain("Oona Pell");
    expect((await scanStateApi().prefsGet("p1")).paused).toBe(true);
  });

  it("Story Bible off or setting off → engine off, nothing runs", async () => {
    setup([{ id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 }]);
    useBibleStore.setState({ enabled: false });
    await drain();
    expect(useBibleScanStore.getState().state).toBe("off");
    expect(await rows()).toEqual([]);
    useBibleStore.setState({ enabled: true });
    useSettingsStore.setState({ backgroundBibleScan: "off" });
    await drain();
    expect(useBibleScanStore.getState().state).toBe("off");
    expect(await rows()).toEqual([]);
  });

  it("waits out the 60 s warm-up after a project opens (unless Scan now)", async () => {
    useProjectStore.setState({ activeProjectId: "p1", activeDocumentId: null, documents: docs([{ id: "c1", title: "Ch 1", body: known("A"), sortOrder: 0 }]) as never, navInFlight: 0 });
    useBibleStore.setState({ projectId: "p1", enabled: true, hydrated: true, data: seed() });
    installBibleScanEngine();
    await __tickBibleScanForTests();
    expect(useBibleScanStore.getState().state).toBe("starting");
    expect(await rows()).toEqual([]);
    vi.setSystemTime(Date.now() + 61_000);
    await drain();
    expect(await rowFor("c1")).toMatchObject([{ status: "ai_not_needed" }]);
  });

  it("the chapter being typed waits for the idle path, then the engine picks it up by itself", async () => {
    vi.mocked(canUseAi).mockReturnValue(false);
    setup([{ id: "c1", title: "Ch 1", body: known("A"), sortOrder: 0 }]);
    useProjectStore.setState({ activeDocumentId: "c1" });
    await drain();
    const typed = `${known("A")}${strong("Tobias Crane", "T")}`;
    useProjectStore.setState({ documents: docs([{ id: "c1", title: "Ch 1", body: typed, sortOrder: 0 }]) as never });
    await drain();
    expect(useBibleScanStore.getState().chapters[0]!.kind).toBe("waiting_edit");
    expect(useBibleStore.getState().data.characters.map((c) => c.name)).not.toContain("Tobias Crane");
    // No manual tick: the engine's own timer wakes it after the 45 s typing quiet.
    await vi.advanceTimersByTimeAsync(47_000);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(useBibleStore.getState().data.characters.map((c) => c.name)).toContain("Tobias Crane");
    expect((await rowFor("c1")).map((r) => r.status)).toEqual(["local"]);
  });

  it("restart: stored scan state resumes — checked parts aren't asked again, today's usage and Pause survive", async () => {
    setup([
      { id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 },
      { id: "c2", title: "Ch 2", body: strong("Oona Pell", "B"), sortOrder: 1 },
    ]);
    await drain();
    expect(prompts).toHaveLength(1);
    // "Quit" mid-project: the engine's memory is gone, the scan state (SQLite in the app) stays.
    __resetBibleScanEngineForTests();
    setup([
      { id: "c1", title: "Ch 1", body: strong("Tobias Crane", "A"), sortOrder: 0 },
      { id: "c2", title: "Ch 2", body: strong("Oona Pell", "B"), sortOrder: 1 },
    ]);
    await drainWithGaps(3);
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain("B");
    expect((await scanStateApi().ledgerGet("p1", localDay())).aiCalls).toBe(2);
    await bibleScanEngine.pause();
    __resetBibleScanEngineForTests();
    installBibleScanEngine();
    await vi.advanceTimersByTimeAsync(0);
    await __tickBibleScanForTests();
    expect(useBibleScanStore.getState().state).toBe("paused");
    expect(bibleScanEngine.isPaused()).toBe(true);
  });

  it("typing quiet matches the idle path's delay", () => {
    expect(BG_ACTIVE_QUIET_MS).toBe(IDLE_BIBLE_SYNC_MS);
  });
});

describe("import hold (cloud AI only after you agree)", () => {
  it("aiHold: names are still checked locally, no cloud call; allowAi releases it", async () => {
    await scanStateApi().prefsSet("p1", { paused: false, aiHold: true });
    useSettingsStore.setState({ backgroundBibleDailyAutoCreates: 1 });
    setup([
      { id: "c1", title: "Ch 1", body: strong("Tobias Crane", "S1"), sortOrder: 0 },
      { id: "c3", title: "Ch 3", body: strong("Oona Pell", "S3"), sortOrder: 1 },
    ]);
    await vi.waitFor(async () => expect((await scanStateApi().prefsGet("p1")).aiHold).toBe(true));
    await drainWithGaps(3);
    expect(callAI).not.toHaveBeenCalled();
    expect(useBibleScanStore.getState().aiReason).toBe("import_hold");
    expect(await rowFor("c3")).toMatchObject([{ status: "local", reason: "import_hold" }]);
    expect(useBibleStore.getState().data.characters.map((c) => c.name)).toContain("Tobias Crane");

    aiReplies({ actions: [] });
    await bibleScanEngine.allowAi("p1");
    expect((await scanStateApi().prefsGet("p1")).aiHold).toBeFalsy();
    afterGap();
    await drainWithGaps(3);
    expect(callAI).toHaveBeenCalled();
    expect(useBibleScanStore.getState().aiReason).toBeNull();
  });

  it("pause/resume keep the hold", async () => {
    await scanStateApi().prefsSet("p1", { paused: false, aiHold: true });
    setup([{ id: "c1", title: "Ch 1", body: known("S"), sortOrder: 0 }]);
    await vi.waitFor(async () => expect((await scanStateApi().prefsGet("p1")).aiHold).toBe(true));
    await drain();
    await bibleScanEngine.pause();
    expect(await scanStateApi().prefsGet("p1")).toEqual({ paused: true, aiHold: true });
    await bibleScanEngine.resume();
    expect(await scanStateApi().prefsGet("p1")).toEqual({ paused: false, aiHold: true });
  });
});
