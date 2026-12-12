"use client";
import { useState, useRef, useEffect, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { MessageSquareText, Pencil } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { useActiveDialog } from "@/components/ui/use-active-dialog";
import { createPortal } from "react-dom";
type Point = { x: number; y: number };
// In-memory only. Reopening or minimizing an editor keeps the user's placement.
let lastPosition: Point | null = null;
function clamp({ x, y }: Point, maxX: number, maxY: number) {
  return {
    x: Math.max(8, Math.min(maxX - 52, x)),
    y: Math.max(8, Math.min(maxY - 52, y)),
  };
}
export function Launcher({
  onOpen,
  draft,
  dock = false,
}: {
  onOpen: () => void;
  draft: boolean;
  dock?: boolean;
}) {
  const zh = usePreferences().locale === "zh",
    dialog = useActiveDialog(true);
  const [position, setPosition] = useState<Point | null>(() =>
    lastPosition ? clamp(lastPosition, innerWidth, innerHeight) : null,
  );
  const [dialogPosition, setDialogPosition] = useState<Point | null>(null);
  const start = useRef<
      (Point & { id: number; left: number; top: number }) | null
    >(null),
    dragging = useRef(false);
  const label = draft
    ? zh
      ? "继续填写反馈"
      : "Resume feedback"
    : zh
      ? "发送反馈"
      : "Give feedback";
  useEffect(() => {
    const resize = () =>
      setPosition((old) => (old ? clamp(old, innerWidth, innerHeight) : null));
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  function down(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    dragging.current = false;
    start.current = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      left: rect.left,
      top: rect.top,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const origin = start.current;
    if (!origin || origin.id !== e.pointerId) return;
    const x = e.clientX - origin.x,
      y = e.clientY - origin.y;
    if (!dragging.current && Math.hypot(x, y) < 6) return;
    dragging.current = true;
    const frame = dialog?.getBoundingClientRect();
    const next = clamp(
      {
        x: origin.left + x - (frame?.left ?? 0),
        y: origin.top + y - (frame?.top ?? 0),
      },
      frame?.width ?? innerWidth,
      frame?.height ?? innerHeight,
    );
    if (dialog) setDialogPosition(next);
    else {
      lastPosition = next;
      setPosition(next);
    }
  }
  const point = dialog ? dialogPosition : position;
  const launcher = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (point || dialog) return;
    const el = launcher.current;
    if (!el) return;
    // Respect an explicit drag. For the default dock, choose a free spot on
    // the same edge after scrolling settles, without shifting under the pointer.
    let pending = 0;
    function measure() {
      if (
        !el ||
        start.current ||
        document.activeElement === el ||
        el.matches(":hover")
      )
        return;
      const rect = el.getBoundingClientRect();
      const focus = document.activeElement?.matches(":focus-visible")
        ? document.activeElement.getBoundingClientRect()
        : null;
      const avoidFocus = (y: number) =>
        Boolean(
          focus &&
          focus.left < rect.right &&
          focus.right > rect.left &&
          focus.bottom > y &&
          focus.top < y + rect.height,
        );
      const top =
        innerHeight - parseFloat(getComputedStyle(el).bottom) - rect.height;
      // Inline labels such as a source timestamp may occupy just the last
      // few pixels of a row. Check the text runs, not the full-width wrapper.
      const runs = new Map<Element, DOMRect[]>();
      const range = document.createRange();
      const overlappingText = (node: Element, y: number) => {
        let boxes = runs.get(node);
        if (!boxes) {
          boxes = [];
          for (const child of node.childNodes) {
            if (child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim())
              continue;
            range.selectNodeContents(child);
            for (const run of range.getClientRects()) {
              if (run.right > rect.left - 3 && run.left < rect.right + 3)
                boxes.push(run);
            }
          }
          runs.set(node, boxes);
        }
        return boxes.find(
          (run) => run.top < y + rect.height + 3 && run.bottom > y - 3,
        );
      };
      // Search just outside the actual obstacles. A fixed grid of offsets
      // misses narrow gaps, particularly between consecutive editor rows.
      const candidates = new Set([Math.round(top)]);
      const skirt = (box: DOMRect) => {
        candidates.add(Math.floor(box.top - rect.height - 3));
        candidates.add(Math.ceil(box.bottom + 3));
      };
      let fallback: number | undefined;
      const clear = (candidate: number) => {
        if (candidate < 120 || candidate + rect.height > innerHeight - 4)
          return false;
        if (avoidFocus(candidate) && focus) {
          skirt(focus);
          return false;
        }
        let label: DOMRect | undefined;
        for (const x of [
          Math.max(1, rect.left - 3),
          rect.left + rect.width / 2,
          Math.min(innerWidth - 1, rect.right + 3),
        ]) {
          for (const dy of [
            -2,
            rect.height / 4,
            rect.height / 2,
            rect.height * 0.75,
            rect.height + 2,
          ]) {
            const y = candidate + dy;
            for (const node of document.elementsFromPoint(x, y)) {
              if (el.contains(node)) continue;
              const control = node.closest(
                'button,a,input,textarea,summary,select,[contenteditable=true],[role="tab"],[role="option"],[role="button"],[data-translation-guide],[data-language-notice]',
              );
              if (control) {
                const box = control.getBoundingClientRect();
                // A stretched link's ::after can cover the whole result row.
                // Only its own box competes with the other action targets.
                if (
                  control.tagName !== "A" ||
                  (x >= box.left &&
                    x <= box.right &&
                    y >= box.top &&
                    y <= box.bottom)
                ) {
                  skirt(box);
                  return false;
                }
              }
              label ??= overlappingText(node, candidate);
            }
          }
        }
        fallback ??= candidate;
        if (label) skirt(label);
        return !label;
      };
      let spot: number | undefined;
      let attempts = 0;
      for (const candidate of candidates) {
        if (++attempts > 18) break;
        if (clear(candidate)) {
          spot = candidate;
          break;
        }
      }
      const dockTop = spot ?? fallback ?? top;
      el.style.translate = `0 ${dockTop - top}px`;
      el.style.visibility = avoidFocus(dockTop) ? "hidden" : "";
    }
    function schedule() {
      clearTimeout(pending);
      pending = window.setTimeout(measure, 140);
    }
    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    document.addEventListener("focusin", measure);
    document.addEventListener("focusout", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      el.style.translate = "";
      el.style.visibility = "";
      clearTimeout(pending);
      window.removeEventListener("scroll", schedule);
      document.removeEventListener("focusin", measure);
      document.removeEventListener("focusout", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [point, dialog]);
  const button = (
    <Button
      type="button"
      aria-label={label}
      title={label}
      ref={launcher}
      data-feedback-launcher
      data-dock={dock && !point ? "" : undefined}
      data-edge={!point && !draft ? "" : undefined}
      data-floating-obstacle
      data-feedback-ui
      data-vaul-no-drag
      size="icon"
      variant="default"
      className="pointer-events-auto fixed right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[8010] cursor-grab touch-none rounded-[50%_50%_50%_14%] border-2 border-white bg-[#144ec0] text-white shadow-[0_3px_14px_rgb(7_39_102/0.24)] transition-[background-color,box-shadow] select-none hover:bg-[#133e91] hover:shadow-[0_4px_20px_rgb(7_39_102/0.32)] active:cursor-grabbing motion-reduce:transition-none max-xl:data-dock:right-0 max-xl:data-dock:w-8 max-xl:data-dock:rounded-l-xl max-xl:data-dock:rounded-r-none max-xl:data-dock:border-r-0 max-sm:data-edge:right-0 max-sm:data-edge:w-8 max-sm:data-edge:rounded-l-xl max-sm:data-edge:rounded-r-none max-sm:data-edge:border-r-0 sm:right-5 sm:bottom-16 print:hidden [body:has([data-debug-tools][data-expanded])_&]:invisible max-md:[body:has(main_:is(input,textarea):focus)_&]:invisible"
      style={
        point
          ? {
              top: point.y,
              left: point.x,
              right: "auto",
              bottom: "auto",
              translate: "none",
            }
          : undefined
      }
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={() => {
        start.current = null;
      }}
      onPointerCancel={() => {
        start.current = null;
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (!dragging.current || event.detail === 0) onOpen();
        dragging.current = false;
      }}
    >
      {draft ? (
        <Pencil className="size-5" />
      ) : (
        <MessageSquareText className="size-[21px]" />
      )}
      {draft && (
        <span
          aria-hidden
          className="absolute top-0 right-0 size-3 rounded-full border-2 border-card bg-[#2de5d2]"
        />
      )}
    </Button>
  );
  // A modal owns its controls and focus. Course and review dialogs have
  // an inline correction trigger and do not need a second floating action.
  return dialog ? (draft ? createPortal(button, dialog) : null) : button;
}
