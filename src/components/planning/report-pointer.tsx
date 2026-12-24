"use client";

import { useId, useLayoutEffect, useRef } from "react";
import type { MotionValue } from "motion/react";
import {
  cueAt,
  pointerAt,
  type Point,
  type Chapter,
} from "@/lib/planning/export-timeline";

type Track = { step: number; points: Point[]; last: Point };
export type PlaybackFrame = {
  chapter: Chapter;
  position: MotionValue<number>;
  still: boolean;
};

// The tip, ink and click ring are all samples of the same path. Layout is
// read at a change of destination or size, never on each animation frame.
export function ReportPointer({
  chapter,
  position,
  still,
  count,
}: PlaybackFrame & { count: number }) {
  const layer = useRef<HTMLDivElement>(null);
  const path = useRef<SVGPathElement>(null);
  const gradient = useRef<SVGLinearGradientElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const halo = useRef<HTMLSpanElement>(null);
  const track = useRef<Track | null>(null);
  const id = useId();
  useLayoutEffect(() => {
    const root = layer.current!,
      box = root.parentElement!;
    const line = path.current!,
      cursor = tip.current!,
      ring = halo.current!,
      ink = gradient.current!;
    const rect = box.getBoundingClientRect();
    const start = { x: rect.width * 0.61, y: rect.height * 0.32 };
    const last = track.current;
    if (!last || last.step !== chapter.start || still) {
      const from = chapter.start && !still && last ? last.last : start;
      track.current = { step: chapter.start, points: [from], last: from };
    }
    const flight = track.current!;
    const measure = () => {
      const viewport = root.getBoundingClientRect();
      const goal = box.querySelector<HTMLElement>("[data-bdp-target]");
      if (!goal || !viewport.width) return;
      const point = (node: Element) => {
        const r = node.getBoundingClientRect();
        const x =
          r.left -
          viewport.left +
          (node.hasAttribute("data-check")
            ? 8
            : node.hasAttribute("data-format")
              ? r.width - 16
              : r.width * 0.76);
        const y =
          r.top -
          viewport.top +
          r.height * (node.hasAttribute("data-check") ? 0.5 : 0.72);
        return {
          x: Math.min(viewport.width - 21, Math.max(3, x)),
          y: Math.min(viewport.height - 24, Math.max(3, y)),
        };
      };
      const checks = goal.querySelectorAll("[data-check]");
      if (checks.length > 1) {
        checks.forEach((node, i) => {
          flight.points[i + 1] = point(node);
        });
      } else if (chapter.frame === "expanded" || chapter.frame === "compact") {
        // Preserve both stops when the popup closes or the user seeks back
        // across the selection. The menu is clipped without moving its rows.
        const field = box.querySelector("[data-format]")!;
        const option = field.querySelector(
          "[data-format-options] [data-format-choice]",
        )!;
        flight.points[1] = point(field);
        flight.points[2] = point(option);
      } else {
        flight.points[1] = point(checks[0] ?? goal);
      }
    };
    function sample(ms: number): Point {
      const state = cueAt(chapter, ms);
      const from = flight.points[state.count] ?? flight.points[0];
      const to = flight.points[state.count + 1] ?? from;
      return pointerAt(from, to, state.travel);
    }
    function draw(ms: number) {
      const t = Math.max(0, ms - chapter.start);
      const cue = cueAt(chapter, t);
      if (!still && cue.count !== count) return;
      const p = still
        ? chapter.start === 0
          ? flight.points[0]
          : flight.points.at(-1)!
        : sample(t);
      flight.last = p;
      cursor.style.transform = "translate3d(" + p.x + "px," + p.y + "px,0)";
      const press = still ? 0 : cue.press;
      cursor.style.setProperty("--press", String(1 - 0.19 * press));
      const reveal = still ? 1 : cue.reveal;
      box.style.setProperty("--reveal", String(reveal));
      const pulse = still ? 1 : cue.ring;
      ring.style.transform = "scale(" + (0.34 + pulse * 1.38) + ")";
      ring.style.opacity = String((1 - pulse) * 0.96);
      const tail = sample(t - 175);
      if (still || Math.hypot(tail.x - p.x, tail.y - p.y) < 1) {
        line.removeAttribute("d");
      } else {
        ink.setAttribute("x1", String(tail.x));
        ink.setAttribute("y1", String(tail.y));
        ink.setAttribute("x2", String(p.x));
        ink.setAttribute("y2", String(p.y));
        let d = "M" + tail.x + " " + tail.y;
        for (let i = 1; i <= 10; i++) {
          const q = sample(t - 175 + i * 17.5);
          d += "L" + q.x + " " + q.y;
        }
        line.setAttribute("d", d);
      }
    }
    const refresh = () => {
      measure();
      draw(position.get());
    };
    refresh();
    const resize = new ResizeObserver(refresh);
    resize.observe(root);
    const stop = position.on("change", draw);
    return () => {
      resize.disconnect();
      stop();
    };
  }, [chapter, count, position, still]);

  return (
    <div
      ref={layer}
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
    >
      <svg className="absolute inset-0 size-full" aria-hidden>
        <defs>
          <linearGradient id={id} ref={gradient} gradientUnits="userSpaceOnUse">
            <stop stopColor="#258bd4" stopOpacity={0} />
            <stop offset="1" stopColor="#0972cc" stopOpacity={0.84} />
          </linearGradient>
        </defs>
        <path
          data-demo-trail
          ref={path}
          fill="none"
          stroke={"url(#" + id + ")"}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div ref={tip} data-demo-pointer className="absolute top-0 left-0 size-0">
        <span
          ref={halo}
          data-demo-ring
          className="absolute -top-4 -left-4 size-8 rounded-full border-2 border-sky-500 bg-sky-400/25 opacity-0"
        />
        <svg
          width="23"
          height="26"
          viewBox="0 0 23 26"
          style={{ transform: "scale(var(--press,1))" }}
          className="absolute -top-px -left-px origin-top-left drop-shadow-[0_1px_2px_rgba(0,0,0,.27)]"
        >
          <path
            fill="#152239"
            stroke="white"
            strokeWidth="1.6"
            strokeLinejoin="round"
            d="M1 1 20 13 12 14 17 22 13 24 8 15 3 21Z"
          />
        </svg>
      </div>
    </div>
  );
}
