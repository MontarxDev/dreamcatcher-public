import { describe, expect, it } from "vitest";
import {
  baseImageSizeFromRendered,
  clampPan,
  clampScale,
  formatZoomPercent,
  resetZoom,
  snapScale,
  zoomAtPointer,
  zoomIn,
  zoomOut,
  ZOOM_MAX,
  ZOOM_MIN,
} from "@/domain/images/lightboxZoom";

describe("lightboxZoom scale", () => {
  it("clamps to 1–5", () => {
    expect(clampScale(0.5)).toBe(ZOOM_MIN);
    expect(clampScale(9)).toBe(ZOOM_MAX);
    expect(clampScale(2.3)).toBe(2.3);
  });

  it("steps by 0.25", () => {
    expect(zoomIn(1)).toBe(1.25);
    expect(zoomOut(1.25)).toBe(1);
    expect(zoomOut(1)).toBe(1);
    expect(zoomIn(5)).toBe(5);
    expect(snapScale(1.13)).toBe(1.25);
  });

  it("formats percent", () => {
    expect(formatZoomPercent(1)).toBe("100%");
    expect(formatZoomPercent(1.25)).toBe("125%");
  });

  it("resets to fit", () => {
    expect(resetZoom()).toEqual({ scale: 1, pan: { x: 0, y: 0 } });
  });
});

describe("lightboxZoom pan clamp", () => {
  const viewport = { width: 400, height: 300 };
  const image = { width: 400, height: 300 };

  it("zeros pan at scale 1", () => {
    expect(clampPan({ x: 50, y: 50 }, 1, viewport, image)).toEqual({
      x: 0,
      y: 0,
    });
  });

  it("limits pan when zoomed", () => {
    // At 2x, scaled is 800x600; excess half = 200 x 150
    const clamped = clampPan({ x: 999, y: -999 }, 2, viewport, image);
    expect(clamped.x).toBe(200);
    expect(clamped.y).toBe(-150);
  });
});

describe("baseImageSizeFromRendered", () => {
  it("divides out current scale", () => {
    expect(baseImageSizeFromRendered({ width: 400, height: 200 }, 2)).toEqual({
      width: 200,
      height: 100,
    });
  });

  it("returns zeros for empty rects", () => {
    expect(baseImageSizeFromRendered({ width: 0, height: 100 }, 1)).toEqual({
      width: 0,
      height: 0,
    });
  });
});

describe("lightboxZoom zoomAtPointer", () => {
  const viewport = { width: 400, height: 300 };
  const image = { width: 400, height: 300 };

  it("zooms toward pointer and keeps it stable", () => {
    // Pointer at right edge of viewport
    const result = zoomAtPointer({
      currentScale: 1,
      nextScale: 2,
      pan: { x: 0, y: 0 },
      pointerInViewport: { x: 400, y: 150 },
      viewport,
      image,
    });
    expect(result.scale).toBe(2);
    // ox = 200; nextPan.x = 0*2 + 200*(1-2) = -200
    expect(result.pan.x).toBe(-200);
    expect(result.pan.y).toBe(0);
  });

  it("clamps after cursor zoom", () => {
    const result = zoomAtPointer({
      currentScale: 1,
      nextScale: 2,
      pan: { x: 0, y: 0 },
      pointerInViewport: { x: 10000, y: 10000 },
      viewport,
      image,
    });
    expect(result.scale).toBe(2);
    expect(Math.abs(result.pan.x)).toBeLessThanOrEqual(200);
    expect(Math.abs(result.pan.y)).toBeLessThanOrEqual(150);
  });
});
