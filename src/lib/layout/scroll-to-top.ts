export function scrollPageToTop() {
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "instant"
    : "smooth";
  const viewport = window.visualViewport;
  if (
    viewport &&
    (viewport.scale !== 1 || viewport.offsetLeft || viewport.offsetTop)
  ) {
    // Scroll both viewports back to the origin without resetting the user's pinch zoom.
    document.documentElement.scrollIntoView({
      block: "start",
      inline: "start",
      behavior,
    });
    return;
  }
  window.scrollTo({
    top: 0,
    left: 0,
    behavior,
  });
}

export type FloatingRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};
export type FloatingViewport = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** DOM geometry uses layout CSS pixels; pinch zoom must not enlarge this screen control. */
export function cornerControlMetrics(viewport: FloatingViewport, zoom = 1) {
  const scale = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const inverseScale = 1 / scale;
  return {
    inverseScale,
    size: 42 * inverseScale,
    inset: 16 * inverseScale,
    gap: 12 * inverseScale,
    // Pinching alone does not count as scrolling farther down the document.
    scrollThreshold: Math.min(400, viewport.height * scale * 0.5),
  };
}

export function placeCornerControl(
  viewport: FloatingViewport,
  obstacles: FloatingRect[],
  size = 42,
  inset = 16,
  gap = 12,
) {
  const left = viewport.left + inset,
    top = viewport.top + inset;
  const right = viewport.left + viewport.width - inset - size;
  const bottom = viewport.top + viewport.height - inset - size;
  if (right < left || bottom < top) return null;
  // For each possible x, descend through the forbidden intervals in reverse
  // document order. Moving above a row can never hit a row already visited.
  const rows = obstacles.filter(
    (o) =>
      o.left - gap < right + size &&
      o.right + gap > left &&
      o.top - gap < bottom + size &&
      o.bottom + gap > top,
  );
  const xs = new Set([right, ...rows.map((o) => o.left - gap - size)]);
  rows.sort((a, b) => b.top - a.top);
  let best: { x: number; y: number } | null = null;
  let distance = Infinity;
  for (const x of xs) {
    if (x < left || x > right || (right - x) * 1.15 >= distance) continue;
    let y = bottom;
    for (const row of rows) {
      if (
        x < row.right + gap &&
        x + size > row.left - gap &&
        y < row.bottom + gap &&
        y + size > row.top - gap
      )
        y = row.top - gap - size;
      if (y < top) break;
    }
    if (y < top) continue;
    const next = (right - x) * 1.15 + bottom - y;
    if (next < distance) {
      best = { x, y };
      distance = next;
    }
  }
  return best;
}
