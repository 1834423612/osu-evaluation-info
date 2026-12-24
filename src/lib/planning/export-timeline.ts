import type { Frame } from "./export-steps.ts";

// Times are relative to a chapter. There is one playhead for captions,
// field changes, the pointer and the scrubber, including the final chapter.
const timing: Record<Frame, [number, ...number[]]> = {
  nav: [3500, 1030],
  download: [3400, 1480],
  scope: [3600, 1190],
  print: [3300, 1340],
  format: [2600, 1080],
  compact: [3700, 950, 2180],
  privacy: [5200, 1020, 1880, 2740, 3600],
  details: [5700, 1020, 1880, 2740, 3600],
  compactDetails: [4800, 1020, 1880, 2740],
  transfers: [3200, 1100],
  transcript: [3700, 1400],
  version: [4200, 1470],
  expanded: [4300, 1060, 2580],
  programs: [5200, 1020, 1880, 2740, 3600],
  constraints: [5200, 1180],
  create: [3500, 1520],
  save: [4200, 2630],
};

export function makeTimeline(steps: readonly { frame: Frame }[]) {
  let duration = 0;
  const chapters = steps.map(({ frame }) => {
    const [length, ...taps] = timing[frame];
    const start = duration;
    duration += length;
    return { frame, start, end: duration, taps };
  });
  return { chapters, duration };
}
export type Timeline = ReturnType<typeof makeTimeline>;
export type Chapter = Timeline["chapters"][number];

const clamp = (value: number) => Math.max(0, Math.min(1, value));
export function playbackAt(line: Timeline, ms: number) {
  const t = Math.min(line.duration, Math.max(0, ms));
  const i = line.chapters.findIndex((chapter) => t < chapter.end);
  const index = i < 0 ? line.chapters.length - 1 : i;
  const chapter = line.chapters[index];
  return {
    index,
    progress: (t - chapter.start) / (chapter.end - chapter.start),
  };
}

// A new approach starts after the previous click has landed. A short arc
// keeps longer journeys readable without moving the page beneath the user.
export function cueAt({ taps }: Chapter, elapsed: number) {
  let count = 0;
  while (count < taps.length && elapsed >= taps[count]) count++;
  const last = taps[count - 1] ?? -Infinity;
  const next = taps[count] ?? Infinity;
  const at = Math.abs(elapsed - last) < Math.abs(next - elapsed) ? last : next;
  const end = next - 95;
  const start = Math.max(count ? last + 245 : 65, end - 880);
  const progress =
    count === taps.length ? 1 : clamp((elapsed - start) / (end - start));
  return {
    count,
    travel: progress * progress * (3 - 2 * progress),
    press: 1 - clamp(Math.abs(elapsed - at) / 105),
    ring: clamp((elapsed - last) / 270),
    reveal: 1 - Math.pow(1 - clamp((elapsed - last) / 230), 3),
  };
}

export type Point = { x: number; y: number };
// Bend long moves slightly away from the straight line. Leave the last
// part nearly straight so the pointer settles exactly on the control.
export function pointerAt(a: Point, b: Point, progress: number): Point {
  if (progress <= 0) return a;
  if (progress >= 1) return b;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.1) return a;
  const t = 1 - Math.pow(1 - progress, 1.28);
  const bend =
    Math.min(34, distance * 0.13) * Math.sin(Math.PI * t) * (1.3 - t * 0.65);
  return {
    x: a.x + t * dx + (dy / distance) * bend,
    y: a.y + t * dy - (dx / distance) * bend,
  };
}
