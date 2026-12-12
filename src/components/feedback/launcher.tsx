"use client";
import { useState, useRef, useEffect, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { MessageSquareText } from "@/components/ui/icons";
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
}: {
  onOpen: () => void;
  draft: boolean;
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
      data-floating-obstacle
      data-feedback-ui
      data-vaul-no-drag
      size="icon"
      variant="outline"
      className="pointer-events-auto fixed right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[8010] touch-none rounded-full border-primary/30 text-primary shadow-popover select-none hover:bg-accent sm:right-5 sm:bottom-16 print:hidden"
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
      <MessageSquareText className="size-5" />
      {draft && (
        <span
          aria-hidden
          className="absolute top-0 right-0 size-3 rounded-full border-2 border-card bg-primary"
        />
      )}
    </Button>
  );
  // A modal owns its controls and focus. Course and review dialogs have
  // an inline correction trigger and do not need a second floating action.
  return dialog ? (draft ? createPortal(button, dialog) : null) : button;
}
