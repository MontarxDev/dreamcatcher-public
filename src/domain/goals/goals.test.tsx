/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dailyTarget, daysLeft, formatClock, localDate, streak } from "./goals";
import { GoalsControl } from "@/components/shell/GoalsControl";
import { useGoalsStore } from "@/stores/goalsStore";
import { useProjectStore } from "@/stores/projectStore";

describe("goals (pure)", () => {
  it("daily target from words at the start of today, deadline inclusive", () => {
    expect(daysLeft("2026-10-26", "2026-10-30")).toBe(5);
    expect(dailyTarget({ targetWords: 10_000 }, 5000, "2026-10-26")).toBeNull();
    expect(dailyTarget({ targetWords: 10_000, deadline: "2026-10-30" }, 5000, "2026-10-26")).toBe(1000);
    expect(dailyTarget({ targetWords: 10_000, deadline: "2026-10-01" }, 5000, "2026-10-26")).toBe(5000);
    expect(dailyTarget({ targetWords: 100, deadline: "2026-10-30" }, 500, "2026-10-26")).toBe(0);
  });
  it("streak counts up only; a gap just ends it (no missed-day badge)", () => {
    const h = { "2026-10-23": 10, "2026-10-24": 50, "2026-10-25": 5 };
    expect(streak(h, "2026-10-26")).toBe(3);
    expect(streak({ ...h, "2026-10-26": 1 }, "2026-10-26")).toBe(4);
    expect(streak({ "2026-10-20": 3 }, "2026-10-26")).toBe(0);
    expect(formatClock(61_000)).toBe("1:01");
  });
});

describe("GoalsControl", () => {
  beforeEach(() => {
    useGoalsStore.setState({ byProject: {}, sprint: null });
    useProjectStore.setState({
      activeProjectId: "p",
      activeDocumentId: "a",
      liveWordCount: 100,
      unsavedBodies: {},
      documents: [
        { id: "a", projectId: "p", title: "A", kind: "document", body: "", sortOrder: 0, createdAt: "", updatedAt: "" },
        { id: "b", projectId: "p", title: "B", kind: "document", body: "<p>one two three</p>", sortOrder: 1, createdAt: "", updatedAt: "" },
      ],
    } as never);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("is just the word count until a goal is set; then shows today's progress; sprint counts down", () => {
    render(<GoalsControl liveWordCount={100} />);
    expect(screen.queryByTestId("goal-today")).toBeNull();
    fireEvent.click(screen.getByTestId("word-count"));
    expect(screen.getByText(/Whole story: 103 words/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Goal words"), { target: { value: "1103" } });
    const d = new Date();
    d.setDate(d.getDate() + 9);
    fireEvent.change(screen.getByLabelText("Deadline"), { target: { value: localDate(d) } });
    fireEvent.click(screen.getByRole("button", { name: "Save goal" }));
    expect(screen.getByTestId("goal-today").textContent).toMatch(/0\/100 today/);

    act(() => useProjectStore.setState({ liveWordCount: 140 }));
    expect(screen.getByTestId("goal-today").textContent).toMatch(/40\/100 today/);

    fireEvent.click(screen.getByRole("button", { name: "15 min" }));
    expect(screen.getByTestId("sprint-clock").textContent).toMatch(/15:00|14:5/);
  });
});
