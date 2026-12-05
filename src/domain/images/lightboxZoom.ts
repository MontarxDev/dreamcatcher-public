/** Pure helpers for lightbox zoom / pan geometry. */

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 5;
export const ZOOM_STEP = 0.25;

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return ZOOM_MIN;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, scale));
}

/** Round to nearest ZOOM_STEP after clamping. */
export function snapScale(scale: number): number {
  const clamped = clampScale(scale);
  const snapped = Math.round(clamped / ZOOM_STEP) * ZOOM_STEP;
  return clampScale(Number(snapped.toFixed(2)));
}

export function zoomIn(scale: number): number {
  return snapScale(scale + ZOOM_STEP);
}

export function zoomOut(scale: number): number {
  return snapScale(scale - ZOOM_STEP);
}

export function formatZoomPercent(scale: number): string {
  return `${Math.round(clampScale(scale) * 100)}%`;
}

/**
 * Max pan offset so the scaled image cannot leave the viewport entirely.
 * Image is centered with transform-origin center; pan is translation in CSS px.
 */
export function clampPan(
  pan: Point,
  scale: number,
  viewport: Size,
  image: Size,
): Point {
  const s = clampScale(scale);
  if (s <= 1 || viewport.width <= 0 || viewport.height <= 0) {
    return { x: 0, y: 0 };
  }

  const scaledW = image.width * s;
  const scaledH = image.height * s;

  // Excess size beyond viewport on each axis (half, since centered).
  const maxX = Math.max(0, (scaledW - viewport.width) / 2);
  const maxY = Math.max(0, (scaledH - viewport.height) / 2);

  return {
    x: Math.min(maxX, Math.max(-maxX, pan.x)),
    y: Math.min(maxY, Math.max(-maxY, pan.y)),
  };
}

/**
 * Zoom toward a pointer position relative to the viewport center.
 * `pointerInViewport` is the cursor position in viewport coordinates
 * (0,0 = top-left of viewport).
 */
export function zoomAtPointer(input: {
  currentScale: number;
  nextScale: number;
  pan: Point;
  pointerInViewport: Point;
  viewport: Size;
  image: Size;
}): { scale: number; pan: Point } {
  const currentScale = clampScale(input.currentScale);
  const nextScale = snapScale(input.nextScale);
  if (nextScale === currentScale) {
    return {
      scale: currentScale,
      pan: clampPan(input.pan, currentScale, input.viewport, input.image),
    };
  }

  const cx = input.viewport.width / 2;
  const cy = input.viewport.height / 2;
  // Vector from viewport center to pointer
  const ox = input.pointerInViewport.x - cx;
  const oy = input.pointerInViewport.y - cy;

  // Keep the content point under the cursor fixed:
  // contentPoint = (pointer - center - pan) / scale
  // newPan = pointer - center - contentPoint * nextScale
  const ratio = nextScale / currentScale;
  const nextPan = {
    x: input.pan.x * ratio + ox * (1 - ratio),
    y: input.pan.y * ratio + oy * (1 - ratio),
  };

  return {
    scale: nextScale,
    pan: clampPan(nextPan, nextScale, input.viewport, input.image),
  };
}

export function resetZoom(): { scale: number; pan: Point } {
  return { scale: ZOOM_MIN, pan: { x: 0, y: 0 } };
}

/**
 * Recover the unscaled (fit) image size from a currently transformed
 * bounding rect by dividing out the active scale.
 */
export function baseImageSizeFromRendered(
  rendered: Size,
  scale: number,
): Size {
  const s = clampScale(scale);
  if (s <= 0 || rendered.width <= 0 || rendered.height <= 0) {
    return { width: 0, height: 0 };
  }
  return {
    width: rendered.width / s,
    height: rendered.height / s,
  };
}
