import assert from "node:assert/strict";
import test from "node:test";
import {
  exportSteps,
  exportFormats,
} from "../../src/lib/planning/export-steps.ts";
import {
  pointerAt,
  makeTimeline,
  playbackAt,
  cueAt,
} from "../../src/lib/planning/export-timeline.ts";

test("one playhead drives all BDP exports through the very last save action", () => {
  for (const type of ["student", "official", "planned", "transfer"])
    for (const simple of type === "transfer"
      ? [undefined]
      : exportFormats(type)) {
      const steps = exportSteps(type, "zh", simple);
      const line = makeTimeline(steps);
      assert.equal(playbackAt(line, -5).index, 0);
      for (const [index, chapter] of line.chapters.entries()) {
        assert.equal(playbackAt(line, chapter.start).index, index);
        assert.equal(playbackAt(line, chapter.end - 1).index, index);
        assert.equal(
          playbackAt(line, (chapter.end + chapter.start) / 2).progress,
          0.5,
        );
        assert.ok(chapter.end - chapter.start > chapter.taps.at(-1) + 300);
      }
      const end = playbackAt(line, line.duration + 100);
      assert.equal(end.index, steps.length - 1);
      assert.equal(end.progress, 1);
    }
});
test("scrubbing and resuming keep each checkbox and the menu on its original beat", () => {
  const student = makeTimeline(exportSteps("student", "en")).chapters[3];
  const expanded = makeTimeline(exportSteps("official", "zh", "Expanded"))
    .chapters[3];
  assert.deepEqual(
    student.taps.map((at) => cueAt(student, at + 1).count),
    [1, 2, 3, 4],
  );
  assert.deepEqual(
    expanded.taps.map((at) => cueAt(expanded, at + 1).count),
    [1, 2],
  );
  for (const c of [student, expanded]) {
    const before = cueAt(c, c.taps[0] - 10);
    assert.equal(before.count, 0);
    const at = cueAt(c, c.taps[0] + 20);
    assert.equal(at.count, 1);
    assert.ok(at.ring > 0 && at.ring < 1);
    assert.deepEqual(cueAt(c, c.taps[0] - 10), before);
    assert.equal(cueAt(c, c.end - c.start).count, c.taps.length);
  }
});

test("pointer follows a curved approach, slows and lands at the control", () => {
  const from = { x: 55, y: 94 },
    to = { x: 455, y: 94 };
  assert.deepEqual(pointerAt(from, to, 0), from);
  assert.deepEqual(pointerAt(from, to, 1), to);
  assert.ok(Math.abs(pointerAt(from, to, 0.5).y - 94) > 7);
  const d = (t) => pointerAt(from, to, t).x;
  assert.ok(d(0.6) - d(0.4) > d(1) - d(0.8));
  assert.deepEqual(pointerAt(from, from, 0.67), from);
});
