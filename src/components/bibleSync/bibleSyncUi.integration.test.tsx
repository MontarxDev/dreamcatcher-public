/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/bible/api", () => ({
  bibleApi: {
    saveStoryBible: vi.fn(async () => undefined),
    getStoryBible: vi.fn(),
    parse: vi.fn(),
  },
}));
vi.mock("@/ai/canUseAi", () => ({
  canUseAi: () => true,
  useCanUseAi: () => true,
  aiOfflineHint: () => "AI offline",
}));
const callAIMock = vi.fn();
vi.mock("@/ai/router", () => ({
  callAI: (...args: unknown[]) => callAIMock(...args),
  routeInfoOf: () => undefined,
}));

import { BibleSyncReviewQueue } from "@/components/bibleSync/BibleSyncReviewQueue";
import { UpdateBibleFromChapterButton } from "@/components/bibleSync/UpdateBibleFromChapterButton";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import { __resetIdleBibleSyncForTests, getLastSyncHash } from "@/domain/bibleSync/idleChapterSync";
import { chapterSyncHash } from "@/domain/bibleSync/chapterSyncText";
import { useBibleStore } from "@/stores/bibleStore";
import { DISMISSED_STORAGE_PREFIX, useBibleSyncStore } from "@/stores/bibleSyncStore";
import { useProjectStore } from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";

const BODY =
  "<p>Mara Voss met Tobias at the dock before dawn. Tobias waved and Mara smiled.</p>";

function seed() {
  const data = emptyStoryBibleData();
  data.characters.push(
    newEmptyCharacter({
      id: "c-mara",
      name: "Mara Voss",
      role: "Protagonist",
      appearance: "Tall.",
    }),
  );
  useBibleStore.setState({ projectId: "p1", hydrated: true, enabled: true, data });
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [
      {
        id: "d1",
        projectId: "p1",
        title: "Chapter One",
        kind: "document",
        body: BODY,
        sortOrder: 0,
        createdAt: "",
        updatedAt: "",
      },
    ],
  } as never);
}

function aiReplies() {
  callAIMock.mockImplementation(async () => ({
    kind: "text",
    text: JSON.stringify({
      actions: [
        { type: "create", entity: "character", role: "Supporting", name: "Tobias", note: "Dock hand" },
        {
          type: "update",
          entity: "character",
          id: "C1",
          name: "Mara Voss",
          patch: { appearance: "Scar on her cheek" },
        },
      ],
    }),
  }));
}

function Harness() {
  return (
    <>
      <UpdateBibleFromChapterButton />
      <BibleSyncReviewQueue />
    </>
  );
}

const toastMessages = () => useToastStore.getState().toasts.map((t) => t.message);

beforeEach(() => {
  localStorage.clear();
  __resetIdleBibleSyncForTests();
  useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {} });
  useToastStore.setState({ toasts: [] });
  callAIMock.mockReset();
  seed();
  aiReplies();
});

afterEach(() => {
  cleanup();
});

describe("button → single-flight → Bible → review queue → dismiss (integration)", () => {
  it("auto-adds the safe create, queues the update, and a dismissal survives a re-sync", async () => {
    render(<Harness />);
    const btn = screen.getByRole("button", { name: /Update Bible from this chapter/i });
    fireEvent.click(btn);
    // Busy while running.
    expect(screen.getByRole("button", { name: /Updating…/ }).getAttribute("aria-disabled")).toBe(
      "true",
    );

    await screen.findByText("Update character");
    expect(callAIMock).toHaveBeenCalledTimes(1);
    // Only this chapter went to the AI.
    const prompt: string = callAIMock.mock.calls[0][0].prompt;
    expect(prompt).toContain("Mara Voss met Tobias");

    // Safe Supporting create applied to the live Bible.
    const chars = useBibleStore.getState().data.characters;
    expect(chars.map((c) => c.name)).toEqual(["Mara Voss", "Tobias"]);
    expect(chars.find((c) => c.name === "Tobias")?.role).toBe("Supporting");
    // Update was NOT applied silently.
    expect(chars[0]!.appearance).toBe("Tall.");
    // Single-flight recorded the capped-text hash.
    expect(getLastSyncHash("d1")).toBe(chapterSyncHash(BODY));
    // One result toast (from the sync), no double toast.
    expect(toastMessages()).toEqual(["Added 1 · 1 need review."]);
    expect(
      screen.getByRole("button", { name: /Update Bible from this chapter/i }).getAttribute(
        "aria-disabled",
      ),
    ).toBeNull();

    // Review item shows target name and reason.
    expect(screen.getByText(/appearance → “Scar on her cheek”/)).toBeTruthy();
    expect(screen.getByText(/Matches: Mara Voss/)).toBeTruthy();

    // Dismiss → gone and remembered for the project.
    const key = useBibleSyncStore.getState().reviewQueue[0]!.key!;
    fireEvent.click(screen.getByRole("button", { name: "Dismiss: Mara Voss — appearance" }));
    expect(useBibleSyncStore.getState().reviewQueue).toHaveLength(0);
    expect(localStorage.getItem(`${DISMISSED_STORAGE_PREFIX}p1`)).toContain(key);
    expect(screen.getByText(/Nothing to review/)).toBeTruthy();

    // Re-sync the same chapter; Tobias is now in the seed, so the AI only
    // repeats the update — which stays dismissed.
    callAIMock.mockImplementation(async () => ({
      kind: "text",
      text: JSON.stringify({
        actions: [
          {
            type: "update",
            entity: "character",
            id: "C1",
            name: "Mara Voss",
            patch: { appearance: "Scar on her cheek" },
          },
        ],
      }),
    }));
    useToastStore.setState({ toasts: [] });
    fireEvent.click(screen.getByRole("button", { name: /Update Bible from this chapter/i }));
    await waitFor(() => expect(toastMessages()).toEqual(["Added 0 · 0 need review."]));
    expect(callAIMock).toHaveBeenCalledTimes(2);
    expect(useBibleSyncStore.getState().reviewQueue).toHaveLength(0);
    expect(useBibleStore.getState().data.characters).toHaveLength(2);
  });

  it("Apply writes only that update into the live Bible", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /Update Bible from this chapter/i }));
    await screen.findByText("Update character");
    // Unrelated edit after the sync; Apply must not clobber it.
    act(() => {
      const live = useBibleStore.getState();
      live.setData({ ...live.data, keyDetails: "Set after sync" });
    });
    fireEvent.click(screen.getByRole("button", { name: /^Apply: Mara Voss — appearance/ }));
    const data = useBibleStore.getState().data;
    expect(data.characters[0]!.appearance).toBe("Tall.\nScar on her cheek");
    expect(data.keyDetails).toBe("Set after sync");
    expect(data.characters).toHaveLength(2);
    expect(useBibleSyncStore.getState().reviewQueue).toHaveLength(0);
  });

  it("double-click shares one run (single-flight)", async () => {
    render(<Harness />);
    const btn = screen.getByRole("button", { name: /Update Bible from this chapter/i });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await screen.findByText("Update character");
    expect(callAIMock).toHaveBeenCalledTimes(1);
  });
});

describe("two Update buttons share the in-flight state (item 6)", () => {
  it("both show the spinner while one manual run is in flight", async () => {
    let release!: () => void;
    callAIMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ kind: "text", text: '{"actions":[]}' });
        }),
    );
    render(
      <>
        <div data-testid="bible">
          <UpdateBibleFromChapterButton />
        </div>
        <div data-testid="analyze">
          <UpdateBibleFromChapterButton />
        </div>
      </>,
    );
    const [first] = screen.getAllByRole("button", { name: /Update Bible from this chapter/i });
    fireEvent.click(first!);
    await waitFor(() => expect(callAIMock).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: /Updating…/ })).toHaveLength(2),
    );
    for (const b of screen.getAllByRole("button", { name: /Updating…/ })) {
      expect(b.getAttribute("aria-busy")).toBe("true");
    }
    await act(async () => {
      release();
    });
    await waitFor(() =>
      expect(
        screen.getAllByRole("button", { name: /Update Bible from this chapter/i }),
      ).toHaveLength(2),
    );
    expect(callAIMock).toHaveBeenCalledTimes(1);
  });
});
