/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { PromiseTrackerPanel } from "@/components/continuity/PromiseTrackerPanel";
import {
  EMPTY_PROMISE_ITEMS,
  usePromiseTrackerStore,
} from "@/stores/promiseTrackerStore";

describe("PromiseTrackerPanel", () => {
  it("does not throw when closed (stable empty items)", () => {
    usePromiseTrackerStore.setState({ panelOpen: false, byProject: {} });
    expect(() => render(<PromiseTrackerPanel />)).not.toThrow();
  });

  it("EMPTY_PROMISE_ITEMS is referentially stable", () => {
    const a = usePromiseTrackerStore.getState().getItems(null);
    const b = usePromiseTrackerStore.getState().getItems("missing");
    expect(a).toBe(EMPTY_PROMISE_ITEMS);
    expect(b).toBe(EMPTY_PROMISE_ITEMS);
  });
});
