"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
  type MotionValue,
} from "motion/react";
import {
  playbackAt,
  type Timeline,
  type Chapter,
} from "@/lib/planning/export-timeline";

export function usePlayback(line: Timeline) {
  const position = useMotionValue(0);
  const [playing, play] = useState(false);
  const [still, preview] = useState(true);
  const [rate, setRate] = useState(1);
  const [index, setIndex] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [ended, finish] = useState(false);
  useMotionValueEvent(position, "change", (ms) => {
    const step = playbackAt(line, ms).index;
    if (step !== index) setIndex(step);
    const s = Math.floor(ms / 1000);
    if (seconds !== s) setSeconds(s);
    const done = ms >= line.duration;
    if (ended !== done) finish(done);
  });
  useEffect(() => {
    if (!playing) return;
    const pauseWhenHidden = () => {
      if (document.hidden) play(false);
    };
    document.addEventListener("visibilitychange", pauseWhenHidden);
    let handle = 0;
    let start = performance.now();
    const advance = (now: number) => {
      const ms = Math.min(
        line.duration,
        position.get() + Math.max(0, now - start) * rate,
      );
      start = now;
      position.set(ms);
      if (ms >= line.duration) play(false);
      else handle = requestAnimationFrame(advance);
    };
    handle = requestAnimationFrame(advance);
    return () => {
      cancelAnimationFrame(handle);
      document.removeEventListener("visibilitychange", pauseWhenHidden);
    };
  }, [position, playing, rate, line.duration]);

  function show(i: number) {
    play(false);
    preview(true);
    position.set(line.chapters[i].start);
    setIndex(i);
  }
  function toggle() {
    if (ended) position.set(0);
    preview(false);
    play(!playing);
  }

  // Click for a static step. Drag for an exact time and resume only if
  // playback was running before the gesture. Keep vertical page scroll.
  const drag = useRef<{
    x: number;
    id: number;
    moved: boolean;
    resume: boolean;
  } | null>(null);
  function down(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    drag.current = {
      x: event.clientX,
      id: event.pointerId,
      moved: false,
      resume: playing,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (
      !state ||
      state.id !== event.pointerId ||
      (!state.moved && Math.abs(state.x - event.clientX) < 4)
    )
      return;
    state.moved = true;
    play(false);
    preview(false);
    const rect = event.currentTarget.parentElement!.getBoundingClientRect();
    position.set(
      Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) *
        line.duration,
    );
  }
  function up(event: PointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    if (state.moved && state.resume && position.get() < line.duration)
      play(true);
    drag.current = null;
  }
  function segment(i: number) {
    return {
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
        if (drag.current?.id === e.pointerId && !drag.current.moved) show(i);
        up(e);
      },
      onPointerCancel: up,
      onLostPointerCapture: up,
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        if (!e.detail) show(i);
      },
    };
  }
  return {
    position,
    playing,
    still,
    rate,
    setRate,
    index,
    seconds,
    ended,
    show,
    toggle,
    segment,
  };
}

export function ChapterFill({
  position,
  chapter,
  active,
}: {
  position: MotionValue<number>;
  chapter: Chapter;
  active: boolean;
}) {
  const fill = useTransform(position, [chapter.start, chapter.end], [0, 1]);
  const left = useTransform(fill, (x) => x * 100 + "%");
  return (
    <span className="relative block h-1.5 w-full rounded-full bg-border group-hover:bg-primary/25">
      <motion.span
        data-demo-fill
        style={{ scaleX: fill }}
        className="absolute inset-0 origin-left rounded-full bg-primary motion-reduce:hidden"
      />
      <span
        className={
          active
            ? "absolute inset-0 hidden rounded-full bg-primary motion-reduce:block"
            : "hidden"
        }
      />
      {active && (
        <motion.span
          aria-hidden
          style={{ left }}
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-card motion-reduce:hidden"
        />
      )}
    </span>
  );
}
