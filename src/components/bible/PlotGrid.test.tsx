/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import { PlotGrid } from "./PlotGrid";
import { emptyStoryBibleData, parseBibleData, type StoryBibleData } from "@/domain/bible/types";
import { quietPlotlines } from "@/domain/bible/plotGrid";

function Host({ init, onData }: { init: StoryBibleData; onData: (d: StoryBibleData) => void }) {
  const [d, setD] = useState(init);
  return <PlotGrid data={d} onChange={(n) => { setD(n); onData(n); }} />;
}

describe("plot grid", () => {
  afterEach(() => cleanup());

  it("adds a plotline, ticks chapters, flags a thread gone quiet, and round-trips through save/load", () => {
    const init = emptyStoryBibleData();
    init.plot.outlineChapters = ["A", "B", "C", "D", "E"].map((t, i) => ({ id: `o${i}`, title: t, summary: "", pov: "", tense: "Past" }));
    let last = init;
    render(<Host init={init} onData={(d) => (last = d)} />);
    fireEvent.change(screen.getByLabelText("New plotline"), { target: { value: "Romance" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "Romance in A" }));
    expect(screen.getByRole("button", { name: "Romance in A" }).getAttribute("aria-pressed")).toBe("true");
    const id = last.plot.plotlines![0]!.id;
    expect(screen.getByTestId(`quiet-${id}`).textContent).toMatch(/quiet since ch 1/);
    fireEvent.click(screen.getByRole("button", { name: "Romance in E" }));
    expect(screen.queryByTestId(`quiet-${id}`)).toBeNull();

    last.plot.outlineChapters[1] = { ...last.plot.outlineChapters[1]!, goal: "Steal the key" };
    const back = parseBibleData(JSON.stringify(last));
    expect(back.plot.plotlines?.[0]?.name).toBe("Romance");
    expect(back.plot.outlineChapters[0]!.plotlines).toEqual([id]);
    expect(back.plot.outlineChapters[1]!.goal).toBe("Steal the key");
  });

  it("quietPlotlines ignores unused threads", () => {
    expect(quietPlotlines([], [{ id: "x", name: "x", color: "#000" }]).size).toBe(0);
  });
});
