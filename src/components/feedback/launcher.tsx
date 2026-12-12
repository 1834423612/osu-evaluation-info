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
  const button = (
    <Button
      type="button"
      aria-label={label}
      title={label}
      data-feedback-launcher
      data-dock={dock && !point ? "" : undefined}
      data-floating-obstacle
      data-feedback-ui
      data-vaul-no-drag
      size="icon"
      variant="default"
      className="pointer-events-auto fixed right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[8010] cursor-grab touch-none rounded-[50%_50%_50%_14%] border-2 border-white bg-[#144ec0] text-white shadow-[0_3px_14px_rgb(7_39_102/0.24)] transition-[background-color,box-shadow] select-none hover:bg-[#133e91] hover:shadow-[0_4px_20px_rgb(7_39_102/0.32)] active:cursor-grabbing motion-reduce:transition-none max-xl:data-dock:right-0 max-xl:data-dock:w-8 max-xl:data-dock:rounded-l-xl max-xl:data-dock:rounded-r-none max-xl:data-dock:border-r-0 sm:right-5 sm:bottom-16 print:hidden"
      style={
        point
          ? { top: point.y, left: point.x, right: "auto", bottom: "auto" }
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
