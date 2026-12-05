/**
 * Collision-aware placement for menus and popovers that open at a text
 * selection or click point (selection toolbar, floating Rewrite / Describe /
 * Expand / Brainstorm panels). Pure: viewport coordinates in, viewport
 * coordinates out, so it is unit-tested without a browser.
 *
 * Vertical: below the anchor when it fits, else above, else whichever side is
 * roomier with a max-height (the surface scrolls inside). Horizontal: centred
 * on (or start-aligned with) the anchor, then shifted to stay inside the
 * viewport; never wider than the viewport.
 */
export type FloatRect = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

export type FloatSize = { width: number; height: number };
export type FloatViewport = { width: number; height: number };

export type FloatOptions = {
  /** Gap between the viewport edge and the surface. */
  margin?: number;
  /** Gap between the anchor and the surface. */
  gap?: number;
  prefer?: "below" | "above";
  align?: "center" | "start" | "end";
  /** Smallest useful scroll height before we give up on "beside the anchor". */
  minHeight?: number;
};

export type FloatPlacement = {
  top: number;
  left: number;
  side: "below" | "above" | "over" | "left" | "right";
  /** Set when the surface must scroll internally to stay on screen. */
  maxHeight?: number;
  /** Set when the surface is wider than the viewport allows. */
  maxWidth?: number;
};

export function placeFloating(
  anchor: FloatRect,
  size: FloatSize,
  viewport: FloatViewport,
  options: FloatOptions = {},
): FloatPlacement {
  const margin = options.margin ?? 8;
  const gap = options.gap ?? 8;
  const prefer = options.prefer ?? "below";
  const minHeight = options.minHeight ?? 120;
  const vw = viewport.width;
  const vh = viewport.height;

  // ----- horizontal -----
  const availW = Math.max(0, vw - margin * 2);
  const width = Math.min(size.width, availW);
  const maxWidth = size.width > availW ? availW : undefined;
  const wanted =
    options.align === "start"
      ? anchor.left
      : options.align === "end"
        ? anchor.right - width
        : (anchor.left + anchor.right) / 2 - width / 2;
  const left = Math.round(
    Math.min(Math.max(margin, wanted), Math.max(margin, vw - margin - width)),
  );

  // ----- vertical -----
  const below = vh - margin - (anchor.bottom + gap);
  const above = anchor.top - gap - margin;
  const h = size.height;
  const fitsBelow = h <= below;
  const fitsAbove = h <= above;

  let side: FloatPlacement["side"];
  let top: number;
  let maxHeight: number | undefined;

  const placeBelow = () => {
    side = "below";
    top = anchor.bottom + gap;
  };
  const placeAbove = (height: number) => {
    side = "above";
    top = anchor.top - gap - height;
  };

  if (prefer === "below" ? fitsBelow : !fitsAbove && fitsBelow) {
    placeBelow();
  } else if (fitsAbove) {
    placeAbove(h);
  } else if (Math.max(below, above) >= minHeight) {
    if (below >= above) {
      placeBelow();
      maxHeight = Math.floor(below);
    } else {
      maxHeight = Math.floor(above);
      placeAbove(maxHeight);
    }
  } else {
    // Neither side has a useful amount of room (tiny window, anchor in the
    // middle): cover the anchor rather than hide options off screen.
    side = "over";
    maxHeight = Math.max(0, Math.floor(vh - margin * 2));
    const height = Math.min(h, maxHeight);
    top = Math.min(Math.max(margin, anchor.bottom + gap), vh - margin - height);
    if (h <= maxHeight) maxHeight = undefined;
  }

  // Anchor itself off screen (scrolled away): clamp inside the viewport.
  const finalH = Math.min(h, maxHeight ?? h);
  top = Math.round(Math.min(Math.max(margin, top!), Math.max(margin, vh - margin - finalH)));

  return { top, left, side: side!, maxHeight, maxWidth };
}

export type BesideOptions = {
  margin?: number;
  gap?: number;
  /** Open to this side of the anchor when it fits. */
  prefer?: "right" | "left";
};

/**
 * Side submenu (More tools, Related Words, Insert before/after): prefer the
 * right of the anchor, flip left when that would leave the viewport, and flip
 * up when the bottom would. Taller than the viewport gets a max-height so the
 * last item stays reachable by scrolling inside the surface.
 */
export function placeBeside(
  anchor: FloatRect,
  size: FloatSize,
  viewport: FloatViewport,
  options: BesideOptions = {},
): FloatPlacement {
  const margin = options.margin ?? 8;
  const gap = options.gap ?? 8;
  const prefer = options.prefer ?? "right";
  const vw = viewport.width;
  const vh = viewport.height;

  const availW = Math.max(0, vw - margin * 2);
  let width = Math.min(size.width, availW);
  let maxWidth = size.width > availW ? availW : undefined;
  const roomRight = vw - margin - (anchor.right + gap);
  const roomLeft = anchor.left - gap - margin;
  const fitsRight = width <= roomRight;
  const fitsLeft = width <= roomLeft;

  let side: FloatPlacement["side"];
  let left: number;

  if (prefer === "right" ? fitsRight : !fitsLeft && fitsRight) {
    side = "right";
    left = anchor.right + gap;
  } else if (fitsLeft) {
    side = "left";
    left = anchor.left - gap - width;
  } else if (Math.max(roomRight, roomLeft) > 0) {
    if (roomRight >= roomLeft) {
      side = "right";
      width = Math.max(0, Math.floor(roomRight));
      left = anchor.right + gap;
    } else {
      side = "left";
      width = Math.max(0, Math.floor(roomLeft));
      left = Math.max(margin, anchor.left - gap - width);
    }
    if (size.width > width) maxWidth = width;
  } else {
    side = "over";
    width = Math.min(size.width, availW);
    left = margin;
    if (size.width > width) maxWidth = width;
  }

  // Hang just under the item so a horizontal toolbar is not covered, and
  // flip to just above it when the bottom edge cannot hold the submenu.
  const h = size.height;
  let top = anchor.bottom + gap;
  let maxHeight: number | undefined;
  if (top + h > vh - margin) {
    const flipped = anchor.top - gap - h;
    if (flipped >= margin) {
      top = flipped;
    } else {
      top = margin;
      maxHeight = Math.max(0, Math.floor(vh - margin * 2));
    }
  }
  if (top < margin) top = margin;

  const finalH = Math.min(h, maxHeight ?? h);
  top = Math.round(
    Math.min(Math.max(margin, top), Math.max(margin, vh - margin - finalH)),
  );
  left = Math.round(
    Math.min(Math.max(margin, left), Math.max(margin, vw - margin - width)),
  );

  return { top, left, side, maxHeight, maxWidth };
}

/** Is any part of `rect` inside `bounds` (e.g. the selection inside the prose scroller)? */
export function rectIntersects(rect: FloatRect, bounds: FloatRect): boolean {
  return (
    rect.bottom > bounds.top &&
    rect.top < bounds.bottom &&
    rect.right > bounds.left &&
    rect.left < bounds.right
  );
}
