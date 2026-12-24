type Bounds = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
type Viewport = {
  width: number;
  height: number;
  subtitleFloor: number;
  subtitleCeiling?: number;
};
type Size = { width: number; height: number };

export function positionPopup(anchor: Bounds, viewport: Viewport, size: Size) {
  const margin = 12;
  const gap = 8;
  const ceiling = Math.max(margin, viewport.subtitleCeiling ?? margin);
  const floor = Math.max(
    ceiling,
    Math.min(viewport.height - margin, viewport.subtitleFloor),
  );
  const aboveEnd = Math.min(floor, anchor.top - gap);
  const belowStart = Math.max(ceiling, anchor.bottom + gap);
  const above = Math.max(0, aboveEnd - ceiling);
  const below = Math.max(0, floor - belowStart);
  const centered = Math.max(
    margin,
    Math.min(
      (anchor.left + anchor.right - size.width) / 2,
      viewport.width - margin - size.width,
    ),
  );
  if (above >= size.height)
    return { left: centered, top: aboveEnd - size.height, maxHeight: above };
  if (below >= size.height)
    return { left: centered, top: belowStart, maxHeight: below };

  const right = anchor.right + gap;
  const left = anchor.left - gap - size.width;
  const side = right + size.width <= viewport.width - margin ? right : left;
  const hasSide = side >= margin;
  const sideHeight = hasSide ? floor - ceiling : 0;
  const available = Math.max(above, below, sideHeight);
  if (available < 84) {
    // In very short windows prioritize usable controls over the estimated subtitle bands.
    if (ceiling > margin || floor < viewport.height - margin)
      return positionPopup(
        anchor,
        {
          ...viewport,
          subtitleCeiling: margin,
          subtitleFloor: viewport.height - margin,
        },
        size,
      );
    return {
      left: centered,
      top: margin,
      maxHeight: Math.max(1, floor - margin),
    };
  }
  if (hasSide && sideHeight === available)
    return {
      left: side,
      top: Math.max(ceiling, Math.min(anchor.top, floor - size.height)),
      maxHeight: sideHeight,
    };
  if (above >= below) return { left: centered, top: ceiling, maxHeight: above };
  return { left: centered, top: belowStart, maxHeight: below };
}
