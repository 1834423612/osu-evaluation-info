export type DrawerDrag = {
  x: number;
  y: number;
  time: number;
  axis: "pending" | "down" | "cancelled";
  distance: number;
};

export function moveDrawerDrag(drag: DrawerDrag, x: number, y: number) {
  const dx = Math.abs(x - drag.x);
  const dy = y - drag.y;
  if (drag.axis === "pending" && Math.max(dx, Math.abs(dy)) >= 10) {
    drag.axis = dy > dx * 1.25 ? "down" : "cancelled";
  }
  // A gesture that turns sideways or upward must also return the drawer.
  drag.distance = drag.axis === "down" && dy > dx * 1.25 ? dy : 0;
  return drag.distance;
}

export function shouldDismissDrawer(drag: DrawerDrag, time: number) {
  const velocity = drag.distance / Math.max(time - drag.time, 1);
  return (
    drag.axis === "down" &&
    (drag.distance >= 72 || (drag.distance >= 28 && velocity >= 0.55))
  );
}

export type DrawerLevel = "compact" | "full";

// A gesture can cross one boundary only. A large pull from full height
// should never close the drawer and throw away the user's place.
export function drawerOffset(
  level: DrawerLevel,
  dy: number,
  small: number,
  full: number,
) {
  return level === "compact"
    ? Math.max(small - full, dy)
    : Math.min(full - small, Math.max(0, dy));
}

export function drawerStep(level: DrawerLevel, dy: number, elapsed: number) {
  const distance = Math.abs(dy);
  if (
    distance < 72 &&
    (distance < 28 || distance / Math.max(1, elapsed) < 0.55)
  )
    return level;
  if (dy < 0) return "full";
  return level === "full" ? "compact" : "dismiss";
}
