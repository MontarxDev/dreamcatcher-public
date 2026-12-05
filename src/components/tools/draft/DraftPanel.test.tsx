/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DraftPanel } from "@/components/tools/draft/DraftPanel";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useDraftStore } from "@/stores/draftStore";
import { useProjectStore } from "@/stores/projectStore";

const generateScenesFromOutline = vi.fn();
const generateFullChapter = vi.fn();

vi.mock("@/domain/tools/runStoryTools", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/domain/tools/runStoryTools")>();
  return {
    ...actual,
    generateScenesFromOutline: (...args: unknown[]) =>
      generateScenesFromOutline(...args),
    generateFullChapter: (...args: unknown[]) => generateFullChapter(...args),
    quickFixDraftScenes: vi.fn(() => 0),
  };
});

vi.mock("@/ai/canUseAi", () => ({
  AI_OFFLINE_HINT: "AI offline",
  aiOfflineHint: () => "AI offline",
  useCanUseAi: () => true,
}));

describe("DraftPanel chapter picker", () => {
  beforeEach(() => {
    generateScenesFromOutline.mockReset();
    generateFullChapter.mockReset();
    generateFullChapter.mockResolvedValue("card-full");
    generateScenesFromOutline.mockResolvedValue({
      cardId: "card-1",
      scenes: [
        {
          title: "Opening",
          pov: "Ava",
          tense: "Past",
          location: "",
          beat: "Arrive",
        },
      ],
      applied: true,
      needsConfirm: false,
      applyMode: "replace",
    });

    useDraftStore.setState({
      panelOpen: true,
      tab: "generate",
      byProject: {
        "proj-1": {
          scenes: [],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });
    useProjectStore.setState({ activeProjectId: "proj-1" } as never);

    const data = emptyStoryBibleData();
    data.plot.outlineChapters = [
      {
        id: "ch1",
        title: "Harbor Arrival",
        summary: "Ship docks",
        pov: "Ava",
        tense: "Past",
      },
      {
        id: "ch2",
        title: "The Betrayal",
        summary: "Marcus turns",
        pov: "Marcus",
        tense: "Present",
      },
    ];
    useBibleStore.setState({ data, enabled: true } as never);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders outline chapter picker defaulting to first chapter", () => {
    render(<DraftPanel />);
    const select = screen.getByLabelText(
      "Outline chapter for Generate Scenes",
    ) as HTMLSelectElement;
    expect(select.value).toBe("ch1");
    // Chapter titles appear in the <select> options (and possibly sticky chips).
    expect(screen.getAllByText(/Harbor Arrival/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/The Betrayal/).length).toBeGreaterThan(0);
  });

  it("passes selected chapterId to generateScenesFromOutline", async () => {
    render(<DraftPanel />);
    const select = screen.getByLabelText(
      "Outline chapter for Generate Scenes",
    ) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "ch2" } });
    expect(select.value).toBe("ch2");
    // Sticky soft bind persists per project
    expect(
      useDraftStore.getState().getDraft("proj-1").activeOutlineChapterId,
    ).toBe("ch2");

    fireEvent.click(
      screen.getByRole("button", { name: /Generate Scenes from outline/i }),
    );

    await vi.waitFor(() => {
      expect(generateScenesFromOutline).toHaveBeenCalled();
    });
    expect(generateScenesFromOutline).toHaveBeenCalledWith(
      expect.objectContaining({
        applyMode: "auto",
        chapterId: "ch2",
      }),
    );
  });

  it("restores sticky activeOutlineChapterId in the picker", () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "generate",
      byProject: {
        "proj-1": {
          scenes: [],
          extraInstructions: "",
          proseMode: "muse-1.5",
          activeOutlineChapterId: "ch2",
        },
      },
    });
    render(<DraftPanel />);
    const select = screen.getByLabelText(
      "Outline chapter for Generate Scenes",
    ) as HTMLSelectElement;
    expect(select.value).toBe("ch2");
    expect(screen.getByText(/Working on: The Betrayal/i)).toBeTruthy();
  });

  it("shows preflight chips for bible, scenes, and estimated words", () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "generate",
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Opening",
              pov: "Ava",
              tense: "Past",
              location: "",
              beat: "",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
          activeOutlineChapterId: "ch1",
        },
      },
    });
    render(<DraftPanel />);
    const chips = screen.getByLabelText("Draft preflight");
    expect(chips.textContent).toMatch(/Bible on/i);
    expect(chips.textContent).toMatch(/1 scene/i);
    expect(chips.textContent).toMatch(/~700 words/i);
  });

  it("defaults chapterId to first chapter when only one exists", async () => {
    const data = emptyStoryBibleData();
    data.plot.outlineChapters = [
      {
        id: "only",
        title: "Solo Chapter",
        summary: "One and done",
        pov: "Ava",
        tense: "Past",
      },
    ];
    useBibleStore.setState({ data, enabled: true } as never);

    render(<DraftPanel />);
    expect(
      screen.getByText(/Only one outline chapter — using it by default/i),
    ).toBeTruthy();
    const select = screen.getByLabelText(
      "Outline chapter for Generate Scenes",
    ) as HTMLSelectElement;
    expect(select.value).toBe("only");

    fireEvent.click(
      screen.getByRole("button", { name: /Generate Scenes from outline/i }),
    );
    await vi.waitFor(() => {
      expect(generateScenesFromOutline).toHaveBeenCalledWith(
        expect.objectContaining({ chapterId: "only" }),
      );
    });
  });

  it("shows empty-outline message and still calls generate without chapterId", async () => {
    const data = emptyStoryBibleData();
    data.plot.outlineChapters = [];
    data.plot.synopsis = "A lonely lighthouse";
    useBibleStore.setState({ data, enabled: true } as never);

    render(<DraftPanel />);
    expect(
      screen.getByText(/No outline chapters in Story Bible/i),
    ).toBeTruthy();
    expect(
      screen.queryByLabelText("Outline chapter for Generate Scenes"),
    ).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: /Generate Scenes from outline/i }),
    );
    await vi.waitFor(() => {
      expect(generateScenesFromOutline).toHaveBeenCalledWith(
        expect.objectContaining({
          applyMode: "auto",
          chapterId: undefined,
        }),
      );
    });
  });

  it("does not silent-apply when existing scenes need confirm", async () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "generate",
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Existing",
              pov: "Ava",
              tense: "Past",
              location: "",
              beat: "",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });
    generateScenesFromOutline.mockResolvedValue({
      cardId: "card-2",
      scenes: [
        {
          title: "New",
          pov: "Ava",
          tense: "Past",
          location: "",
          beat: "Beat",
        },
      ],
      applied: false,
      needsConfirm: true,
      applyMode: null,
    });

    render(<DraftPanel />);
    fireEvent.click(
      screen.getByRole("button", { name: /Generate Scenes from outline/i }),
    );
    await vi.waitFor(() => {
      expect(screen.getByText(/Apply generated scenes\?/i)).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: /Replace all/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Append$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Cancel$/i })).toBeTruthy();
    // Existing scene still present until confirm
    expect(useDraftStore.getState().getDraft("proj-1").scenes).toHaveLength(1);
    expect(useDraftStore.getState().getDraft("proj-1").scenes[0].title).toBe(
      "Existing",
    );
  });

  it("AI confirm Replace all replaces existing scenes", async () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "generate",
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Existing",
              pov: "Ava",
              tense: "Past",
              location: "",
              beat: "",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });
    generateScenesFromOutline.mockResolvedValue({
      cardId: "card-replace",
      scenes: [
        {
          title: "Proposed",
          pov: "Mara",
          tense: "Past",
          location: "Keep",
          beat: "Hook",
        },
      ],
      applied: false,
      needsConfirm: true,
      applyMode: null,
    });

    render(<DraftPanel />);
    fireEvent.click(
      screen.getByRole("button", { name: /Generate Scenes from outline/i }),
    );
    await vi.waitFor(() => {
      expect(screen.getByText(/Apply generated scenes\?/i)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Replace all/i }));
    const scenes = useDraftStore.getState().getDraft("proj-1").scenes;
    expect(scenes).toHaveLength(1);
    expect(scenes[0].title).toBe("Proposed");
    expect(screen.queryByText(/Apply generated scenes\?/i)).toBeNull();
  });

  it("AI confirm Append keeps existing and adds proposed", async () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "generate",
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Existing",
              pov: "Ava",
              tense: "Past",
              location: "",
              beat: "",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });
    generateScenesFromOutline.mockResolvedValue({
      cardId: "card-append",
      scenes: [
        {
          title: "Added",
          pov: "Ava",
          tense: "Past",
          location: "",
          beat: "More",
        },
      ],
      applied: false,
      needsConfirm: true,
      applyMode: null,
    });

    render(<DraftPanel />);
    fireEvent.click(
      screen.getByRole("button", { name: /Generate Scenes from outline/i }),
    );
    await vi.waitFor(() => {
      expect(screen.getByRole("button", { name: /^Append$/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /^Append$/i }));
    expect(
      useDraftStore.getState().getDraft("proj-1").scenes.map((s) => s.title),
    ).toEqual(["Existing", "Added"]);
  });

  it("AI confirm Cancel leaves draft unchanged", async () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "generate",
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Existing",
              pov: "Ava",
              tense: "Past",
              location: "",
              beat: "",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });
    generateScenesFromOutline.mockResolvedValue({
      cardId: "card-cancel",
      scenes: [
        {
          title: "Would replace",
          pov: "Ava",
          tense: "Past",
          location: "",
          beat: "",
        },
      ],
      applied: false,
      needsConfirm: true,
      applyMode: null,
    });

    render(<DraftPanel />);
    fireEvent.click(
      screen.getByRole("button", { name: /Generate Scenes from outline/i }),
    );
    await vi.waitFor(() => {
      expect(screen.getByRole("button", { name: /^Cancel$/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(useDraftStore.getState().getDraft("proj-1").scenes).toHaveLength(1);
    expect(useDraftStore.getState().getDraft("proj-1").scenes[0].title).toBe(
      "Existing",
    );
    expect(screen.queryByText(/Apply generated scenes\?/i)).toBeNull();
  });

  it("Also create chapter document is OFF by default; Full Chapter passes false", async () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "generate",
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Opening",
              pov: "Ava",
              tense: "Past",
              location: "",
              beat: "",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });

    render(<DraftPanel />);
    const checkbox = screen.getByRole("checkbox", {
      name: /Also create chapter document/i,
    }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    expect(
      screen.getByRole("button", { name: /^Generate Full Chapter$/i }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /^Generate Full Chapter$/i }),
    );
    await vi.waitFor(() => {
      expect(generateFullChapter).toHaveBeenCalled();
    });
    expect(generateFullChapter).toHaveBeenCalledWith({
      alsoCreateDocument: false,
    });
  });

  it("Also create chapter document ON labels button and passes true", async () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "generate",
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Opening",
              pov: "Ava",
              tense: "Past",
              location: "",
              beat: "",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });

    render(<DraftPanel />);
    const checkbox = screen.getByRole("checkbox", {
      name: /Also create chapter document/i,
    });
    fireEvent.click(checkbox);
    expect(
      screen.getByRole("button", {
        name: /Generate Full Chapter \(\+ document\)/i,
      }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Generate Full Chapter \(\+ document\)/i,
      }),
    );
    await vi.waitFor(() => {
      expect(generateFullChapter).toHaveBeenCalledWith({
        alsoCreateDocument: true,
      });
    });
  });

  it("Quick Start from Bible does not silent-replace existing scenes", async () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "scenes",
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Keep Me",
              pov: "Ava",
              tense: "Past",
              location: "",
              beat: "",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });
    const data = emptyStoryBibleData();
    data.plot.scenes = [
      {
        id: "bs1",
        title: "Bible Scene",
        pov: "Mara",
        tense: "Past",
        location: "Keep",
        beat: "Hook",
      },
    ];
    useBibleStore.setState({ data, enabled: true } as never);

    render(<DraftPanel />);
    fireEvent.click(
      screen.getByRole("button", { name: /Quick Start from Bible/i }),
    );
    await vi.waitFor(() => {
      expect(screen.getByText(/Apply Bible scenes\?/i)).toBeTruthy();
    });
    // Existing draft unchanged until Replace/Append
    expect(useDraftStore.getState().getDraft("proj-1").scenes).toHaveLength(1);
    expect(useDraftStore.getState().getDraft("proj-1").scenes[0].title).toBe(
      "Keep Me",
    );

    fireEvent.click(screen.getByRole("button", { name: /Replace all/i }));
    expect(useDraftStore.getState().getDraft("proj-1").scenes).toHaveLength(1);
    expect(useDraftStore.getState().getDraft("proj-1").scenes[0].title).toBe(
      "Bible Scene",
    );
  });

  it("Quick Start fills empty draft without confirm", () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "scenes",
      byProject: {
        "proj-1": {
          scenes: [],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });
    const data = emptyStoryBibleData();
    data.plot.scenes = [
      {
        id: "bs1",
        title: "Harbor",
        pov: "Ava",
        tense: "Past",
        location: "Dock",
        beat: "Arrive",
      },
    ];
    useBibleStore.setState({ data, enabled: true } as never);

    render(<DraftPanel />);
    fireEvent.click(
      screen.getByRole("button", { name: /Quick Start from Bible/i }),
    );
    expect(screen.queryByText(/Apply Bible scenes\?/i)).toBeNull();
    expect(useDraftStore.getState().getDraft("proj-1").scenes).toHaveLength(1);
    expect(useDraftStore.getState().getDraft("proj-1").scenes[0].title).toBe(
      "Harbor",
    );
  });
});

describe("DraftPanel scene Detection underlines", () => {
  afterEach(() => cleanup());

  it("underlines Bible entity names in POV and location", () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "scenes",
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Opening",
              pov: "Ava",
              tense: "Past",
              location: "Harbor",
              beat: "Annabelle arrives",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });
    useProjectStore.setState({ activeProjectId: "proj-1" } as never);
    const data = emptyStoryBibleData();
    data.characters = [
      newEmptyCharacter({ id: "c1", name: "Ava", role: "Protagonist" }),
      newEmptyCharacter({ id: "c2", name: "Anna", role: "Supporting" }),
    ];
    data.world.locations = [{ id: "l1", name: "Harbor", notes: "" }];
    useBibleStore.setState({ data, enabled: true } as never);

    render(<DraftPanel />);
    const hits = screen.getAllByTestId("bible-entity-hit");
    const texts = hits.map((h) => h.textContent);
    expect(texts).toContain("Ava");
    expect(texts).toContain("Harbor");
    expect(texts).not.toContain("Anna");
  });

  it("skips underlines when Story Bible is off", () => {
    useDraftStore.setState({
      panelOpen: true,
      tab: "scenes",
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Opening",
              pov: "Ava",
              tense: "Past",
              location: "Harbor",
              beat: "",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });
    useProjectStore.setState({ activeProjectId: "proj-1" } as never);
    const data = emptyStoryBibleData();
    data.characters = [
      newEmptyCharacter({ id: "c1", name: "Ava", role: "Protagonist" }),
    ];
    data.world.locations = [{ id: "l1", name: "Harbor", notes: "" }];
    useBibleStore.setState({ data, enabled: false } as never);

    render(<DraftPanel />);
    expect(screen.queryByTestId("bible-entity-hit")).toBeNull();
  });
});
