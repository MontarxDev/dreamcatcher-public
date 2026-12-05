import { describe, expect, it } from "vitest";
import { placeBeside, placeFloating, type FloatRect } from "@/lib/floatingPosition";

const vp = { width: 1280, height: 800 };
const rect = (left: number, top: number, w = 60, h = 20): FloatRect => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});

describe("placeFloating (collision on both axes)", () => {
  it("sits below the anchor, centred, when there is room", () => {
    const p = placeFloating(rect(600, 200), { width: 400, height: 40 }, vp);
    expect(p.side).toBe("below");
    expect(p.top).toBe(200 + 20 + 8);
    expect(p.left).toBe(630 - 200);
    expect(p.maxHeight).toBeUndefined();
  });

  it("flips above when the anchor is near the bottom edge", () => {
    const p = placeFloating(rect(600, 770), { width: 400, height: 40 }, vp);
    expect(p.side).toBe("above");
    expect(p.top).toBe(770 - 8 - 40);
    expect(p.top + 40).toBeLessThanOrEqual(vp.height - 8);
  });

  it("stays below when the anchor is at the very top", () => {
    const p = placeFloating(rect(600, 0), { width: 400, height: 40 }, vp);
    expect(p.side).toBe("below");
    expect(p.top).toBeGreaterThanOrEqual(8);
  });

  it("shifts right at the left edge and left at the right edge", () => {
    const l = placeFloating(rect(0, 300, 30), { width: 500, height: 40 }, vp);
    expect(l.left).toBe(8);
    const r = placeFloating(rect(1250, 300, 30), { width: 500, height: 40 }, vp);
    expect(r.left).toBe(1280 - 8 - 500);
  });

  it("uses the roomier side with a max-height when neither side fits", () => {
    const p = placeFloating(rect(600, 300), { width: 416, height: 512 }, vp);
    // 800 - 8 - 328 = 464 below vs 300 - 8 - 8 = 284 above
    expect(p.side).toBe("below");
    expect(p.maxHeight).toBe(800 - 8 - (320 + 8));
    expect(p.top + (p.maxHeight ?? 0)).toBeLessThanOrEqual(vp.height - 8);
  });

  it("prefers above when asked and it fits", () => {
    const p = placeFloating(rect(600, 400), { width: 300, height: 100 }, vp, {
      prefer: "above",
    });
    expect(p.side).toBe("above");
    expect(p.top).toBe(400 - 8 - 100);
  });

  it("falls back to overlapping the anchor with a viewport-high scroller when both sides are tiny", () => {
    const tiny = { width: 800, height: 300 };
    const p = placeFloating(rect(300, 140, 60, 20), { width: 416, height: 512 }, tiny);
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.top + (p.maxHeight ?? 512)).toBeLessThanOrEqual(300 - 8);
    expect(p.maxHeight).toBeGreaterThanOrEqual(120);
  });

  it("caps width to the viewport", () => {
    const p = placeFloating(rect(100, 100), { width: 900, height: 40 }, { width: 600, height: 400 });
    expect(p.left).toBe(8);
    expect(p.maxWidth).toBe(600 - 16);
  });

  it("start alignment lines the left edge up with the anchor", () => {
    const p = placeFloating(rect(300, 100), { width: 200, height: 40 }, vp, { align: "start" });
    expect(p.left).toBe(300);
  });

  it("end alignment lines the right edge up with the anchor", () => {
    const p = placeFloating(rect(1000, 100, 80, 20), { width: 200, height: 40 }, vp, {
      align: "end",
    });
    expect(p.left).toBe(1080 - 200);
    expect(p.left + 200).toBeLessThanOrEqual(vp.width - 8);
  });

  it("a menu taller than the viewport keeps a scroller inside the margins", () => {
    const p = placeFloating(rect(100, 40, 80, 20), { width: 240, height: 2000 }, {
      width: 800,
      height: 500,
    });
    expect(p.maxHeight).toBeGreaterThan(0);
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.top + (p.maxHeight ?? 0)).toBeLessThanOrEqual(500 - 8);
  });
});

describe("placeBeside (submenus)", () => {
  it("opens to the right of the anchor", () => {
    const p = placeBeside(rect(400, 200, 120, 28), { width: 160, height: 80 }, vp);
    expect(p.side).toBe("right");
    expect(p.left).toBe(400 + 120 + 8);
    expect(p.top).toBe(200 + 28 + 8);
    expect(p.maxHeight).toBeUndefined();
  });

  it("flips left when there is no room on the right", () => {
    const p = placeBeside(rect(1100, 200, 140, 28), { width: 200, height: 80 }, vp);
    expect(p.side).toBe("left");
    expect(p.left).toBe(1100 - 8 - 200);
    expect(p.left + 200).toBeLessThanOrEqual(1100);
    expect(p.left).toBeGreaterThanOrEqual(8);
  });

  it("flips up when the submenu would pass the bottom edge", () => {
    const p = placeBeside(rect(400, 740, 120, 28), { width: 160, height: 120 }, vp);
    expect(p.top).toBe(740 - 8 - 120);
    expect(p.top + 120).toBeLessThanOrEqual(vp.height - 8);
    expect(p.side).toBe("right");
  });

  it("scrolls inside when the submenu is taller than the viewport", () => {
    const tiny = { width: 800, height: 500 };
    const p = placeBeside(rect(200, 300, 80, 24), { width: 160, height: 2000 }, tiny);
    expect(p.maxHeight).toBe(500 - 16);
    expect(p.top).toBe(8);
    expect(p.top + (p.maxHeight ?? 0)).toBeLessThanOrEqual(500 - 8);
  });
});
