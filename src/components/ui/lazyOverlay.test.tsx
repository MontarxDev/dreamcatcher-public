/** @vitest-environment happy-dom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lazyOverlay } from "./lazyOverlay";

afterEach(cleanup);

describe("lazyOverlay (code-split dialogs)", () => {
  it("does not load the dialog until it is wanted, then keeps it mounted", async () => {
    const load = vi.fn(async () => ({ default: () => <p>dialog body</p> }));
    let setWanted: (v: boolean) => void = () => {};
    const Overlay = lazyOverlay(load, () => {
      const [w, set] = useState(false);
      setWanted = set;
      return w;
    });
    render(<Overlay />);
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByText("dialog body")).toBeNull();
    await act(async () => setWanted(true));
    expect(await screen.findByText("dialog body")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => setWanted(false));
    expect(screen.queryByText("dialog body")).toBeTruthy(); // stays mounted; the dialog hides itself
  });
});
