"use client";

import { useLayoutEffect, useState, type RefObject } from "react";
import { useActiveDialog } from "@/components/ui/use-active-dialog";
import {
  floatingSurfaces,
  floatingViewport,
} from "@/lib/layout/floating-surfaces";

type Point = { x: number; y: number };
type Anchor = { side: "left" | "right"; y: number };
type Name = "feedback" | "dev";
// Session memory only. A re-opened trigger stays on its chosen edge.
const saved: Partial<Record<Name, Anchor>> = {};
const idleMs = 2500;
// Keep both controls in the active focus scope, including native fullscreen.
export function useLauncherHost() {
  const dialog = useActiveDialog(true);
  const [surface, setSurface] = useState<Element | null>(null);
  useLayoutEffect(() => {
    const update = () =>
      setSurface(document.fullscreenElement ?? document.body);
    update();
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  return { dialog, host: dialog ?? surface };
}
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));

function bounds(el: HTMLElement) {
  const v = floatingViewport();
  const { width, height } = el.getBoundingClientRect();
  const right = v.left + v.width - width;
  const bottom = v.top + v.height - height;
  return { left: v.left, top: v.top, right, bottom, width, height };
}
function inside(el: HTMLElement, p: Point) {
  const { left, top, right, bottom } = bounds(el);
  return { x: clamp(p.x, left, right), y: clamp(p.y, top, bottom) };
}

// Project onto the requested edge, keeping the nearest available vertical
// position. Scrollable cards and text never change that position.
function dock(el: HTMLElement, name: Name, anchor?: Anchor) {
  const { left, top, right, bottom, width, height } = bounds(el);
  const side = anchor?.side ?? (name === "feedback" ? "right" : "left");
  const desired = clamp(
    anchor?.y ?? bottom - (name === "feedback" ? 146 : 84),
    top,
    bottom,
  );
  const panels = floatingSurfaces(el);
  const focused = document.activeElement;
  if (focused?.matches(":focus-visible") && !el.contains(focused))
    panels.push(focused);
  const avoid = panels.map((node) => node.getBoundingClientRect());
  for (const edge of [side, side === "left" ? "right" : "left"] as const) {
    const x = edge === "left" ? left : right;
    const rows = avoid.filter((r) => x + width > r.left - 8 && x < r.right + 8);
    const y = [
      desired,
      ...rows.flatMap((r) => [r.top - height - 8, r.bottom + 8]),
    ]
      .filter(
        (y) =>
          y >= top &&
          y <= bottom &&
          !rows.some((r) => y < r.bottom + 8 && y + height > r.top - 8),
      )
      .sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired))[0];
    if (y !== undefined) return { x, y, side: edge };
  }
  return null;
}

export function useFloatingLauncher(
  ref: RefObject<HTMLElement | null>,
  name: Name,
  host: Element | null,
) {
  useLayoutEffect(() => {
    const el = ref.current;
    const button = el?.matches("button") ? el : el?.querySelector("button");
    if (!host || !el || !button) return;
    let pointer: {
      id: number;
      x: number;
      y: number;
      left: number;
      top: number;
    } | null = null;
    let dragged = false;
    let pending: Point | null = null;
    let timer = 0,
      frame = 0,
      motion = 0;
    const stopMotion = () => {
      window.clearTimeout(motion);
      el.style.transition = "";
      motion = 0;
    };
    const rememberEdge = (point: Point) => {
      const { left, right } = bounds(el);
      saved[name] = {
        side: point.x < (left + right) / 2 ? "left" : "right",
        y: point.y,
      };
    };
    const draw = ({ x, y }: Point, side?: string) => {
      const value = x + "px " + y + "px";
      if (el.style.translate !== value) el.style.translate = value;
      if (side) el.dataset.floatingSide = side;
      else delete el.dataset.floatingSide;
    };
    const position = (animate = false) => {
      if (pointer || pending) return;
      const next = dock(el, name, saved[name]);
      const visibility = next ? "" : "hidden";
      if (el.style.visibility !== visibility) el.style.visibility = visibility;
      if (!next) return;
      if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        el.style.transition = "translate 220ms cubic-bezier(.2,.75,.2,1)";
        motion = window.setTimeout(() => {
          stopMotion();
          position();
        }, 240);
      }
      draw(next, next.side);
    };
    const settle = () => {
      window.clearTimeout(timer);
      if (!pending) return;
      timer = window.setTimeout(() => {
        if (!pending || pointer) return;
        rememberEdge(pending);
        pending = null;
        position(true);
      }, idleMs);
    };
    const cancel = () => {
      if (!pointer && !pending) return;
      if (pointer) dragged = true;
      window.clearTimeout(timer);
      pointer = null;
      pending = null;
      position();
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary || pointer) return;
      const { left, top } = el.getBoundingClientRect();
      window.clearTimeout(timer);
      if (motion) {
        stopMotion();
        pending = { x: left, y: top };
        draw(pending);
      }
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, left, top };
      dragged = false;
      // Native link dragging beneath a top-layer popover can otherwise
      // cancel pointer capture as soon as the launcher moves off the link.
      if (e.pointerType === "mouse") {
        e.preventDefault();
        button.focus({ preventScroll: true });
      }
      button.setPointerCapture(e.pointerId);
      e.stopPropagation();
    };
    const move = (e: PointerEvent) => {
      if (pointer?.id !== e.pointerId) return;
      const dx = e.clientX - pointer.x,
        dy = e.clientY - pointer.y;
      if (!dragged && Math.hypot(dx, dy) < 6) return;
      dragged = true;
      pending = inside(el, { x: pointer.left + dx, y: pointer.top + dy });
      draw(pending);
    };
    const up = (e: PointerEvent) => {
      if (pointer?.id !== e.pointerId) return;
      pointer = null;
      settle();
    };
    const lost = (e: PointerEvent) => {
      if (pointer?.id === e.pointerId) cancel();
    };
    const click = (e: MouseEvent) => {
      if (dragged && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
      dragged = false;
    };
    const key = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        (pointer || (pending && document.activeElement === button))
      ) {
        e.preventDefault();
        e.stopPropagation();
        cancel();
        return;
      }
      if (
        pointer ||
        document.activeElement !== button ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      const step = e.shiftKey ? 64 : 24;
      const dx =
        e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      if (!dx && !dy) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      stopMotion();
      pending = inside(el, { x: rect.left + dx, y: rect.top + dy });
      draw(pending);
      settle();
    };
    const schedule = () => {
      if (frame || pointer || motion) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (pending) {
          pending = inside(el, pending);
          draw(pending);
        } else position();
      });
    };
    const events = new AbortController();
    const { signal } = events;
    button.addEventListener("pointerdown", down, { signal });
    button.addEventListener("pointermove", move, { signal });
    button.addEventListener("pointerup", up, { signal });
    button.addEventListener("pointercancel", lost, { signal });
    button.addEventListener("lostpointercapture", lost, { signal });
    button.addEventListener("click", click, { capture: true, signal });
    window.addEventListener("keydown", key, { capture: true, signal });
    window.addEventListener("blur", cancel, { signal });
    window.addEventListener("resize", schedule, { signal });
    window.visualViewport?.addEventListener("resize", schedule, { signal });
    window.visualViewport?.addEventListener("scroll", schedule, { signal });
    document.addEventListener("focusin", schedule, { signal });
    document.addEventListener("focusout", schedule, { signal });
    const resize = new ResizeObserver(schedule);
    resize.observe(el);
    const changes = new MutationObserver((records) => {
      if (
        records.some(
          (r) =>
            r.target !== el &&
            (r.type === "childList" ||
              (r.target instanceof Element &&
                r.target.matches(
                  "[data-floating-obstacle], [data-debug-tools], .action-toast, [data-language-notice], body > .fixed, body > [style*=fixed]",
                ))),
        )
      )
        schedule();
    });
    changes.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "data-state"],
    });
    el.style.inset = "0 auto auto 0";
    position();
    return () => {
      events.abort();
      changes.disconnect();
      resize.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      stopMotion();
      if (pending && !pointer) rememberEdge(pending);
      el.style.inset = "";
      el.style.translate = "";
      el.style.visibility = "";
      delete el.dataset.floatingSide;
    };
  }, [host, name, ref]);
}
