"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { MapPin } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { snapshot } from "@/lib/feedback/snapshot";
import type { Annotation } from "@/lib/feedback/protocol";

export function ElementPicker({
  onSelect,
}: {
  onSelect: (annotation: Annotation | null) => void;
}) {
  const zh = usePreferences().locale === "zh";
  const outline = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(false);
  useEffect(() => {
    const candidate = (event: Event) => {
      const element = event.target;
      return element instanceof Element &&
        element !== document.body &&
        element !== document.documentElement &&
        !element.closest("[data-feedback-ui]")
        ? element
        : null;
    };
    const highlight = (event: Event) => {
      const node = candidate(event);
      if (!node || !outline.current) return;
      const { left, top, width, height } = node.getBoundingClientRect();
      Object.assign(outline.current.style, {
        left: left + "px",
        top: top + "px",
        width: width + "px",
        height: height + "px",
        display: "block",
      });
    };
    const shield = (event: Event) => {
      if (candidate(event)) event.stopImmediatePropagation();
    };
    const select = (event: Event) => {
      const node = candidate(event);
      if (!node) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const selection = snapshot(node);
      if (selection) onSelect(selection);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        onSelect(null);
      } else if (event.key === "Enter" || event.key === " ") select(event);
    };
    const hide = () => {
      if (outline.current) outline.current.style.display = "none";
    };
    window.addEventListener("pointermove", highlight, true);
    window.addEventListener("focusin", highlight, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("click", select, true);
    window.addEventListener("keydown", key, true);
    const blocked = [
      "pointerdown",
      "pointerup",
      "mousedown",
      "mouseup",
      "touchstart",
      "touchend",
    ];
    for (const kind of blocked) window.addEventListener(kind, shield, true);
    return () => {
      window.removeEventListener("pointermove", highlight, true);
      window.removeEventListener("focusin", highlight, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("click", select, true);
      window.removeEventListener("keydown", key, true);
      for (const kind of blocked)
        window.removeEventListener(kind, shield, true);
    };
  }, [onSelect]);
  return createPortal(
    <div data-feedback-ui data-feedback-picker className="rr-block">
      <div
        aria-hidden
        ref={outline}
        className="pointer-events-none fixed z-[9700] hidden rounded-sm bg-primary/10 outline-2 outline-primary"
      />
      <div
        role="status"
        className={
          "pointer-events-auto fixed left-1/2 z-[9701] flex w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl bg-foreground p-2 text-control text-background shadow-popover " +
          (top
            ? "top-[calc(8px+env(safe-area-inset-top))]"
            : "bottom-[calc(72px+env(safe-area-inset-bottom))]")
        }
      >
        <span className="px-2">
          {zh ? "轻触元素或按 Enter 标注" : "Tap an element or press Enter"}
        </span>
        <Button size="sm" variant="outline" onClick={() => setTop(!top)}>
          {top ? (zh ? "移到底部" : "Move down") : zh ? "移到顶部" : "Move up"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => onSelect(null)}>
          {zh ? "取消" : "Cancel"}
        </Button>
      </div>
    </div>,
    document.body,
  );
}

export function MarkPreview({
  mark,
  index,
}: {
  mark: Annotation;
  index: number;
}) {
  const [width, height] = mark.viewport;
  const zh = usePreferences().locale === "zh";
  return (
    <figure className="m-0 flex min-w-0 items-center gap-3">
      <svg
        aria-hidden="true"
        viewBox={"0 0 " + width + " " + height}
        className="h-24 w-28 shrink-0 rounded-md border border-border bg-background p-1"
      >
        <rect
          width={width}
          height={height}
          className="fill-card stroke-muted-foreground"
          strokeWidth={3}
        />
        {mark.neighbors.map(([x, y, w, h], i) => (
          <rect
            key={i}
            x={x}
            y={y}
            width={w}
            height={h}
            className="fill-muted/30 stroke-muted-foreground/50"
            vectorEffect="non-scaling-stroke"
            strokeWidth={0.7}
          />
        ))}
        <rect
          x={mark.box[0]}
          y={mark.box[1]}
          width={mark.box[2]}
          height={mark.box[3]}
          className="fill-primary/25 stroke-primary"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <figcaption className="grid min-w-0 gap-1 text-meta text-muted-foreground">
        <strong className="flex flex-wrap items-center gap-1 wrap-anywhere text-foreground">
          <MapPin size={15} />
          {index + 1}. {mark.tag}
        </strong>
        <span className="wrap-anywhere">{mark.route}</span>
        <span>
          {width} × {height}
        </span>
        <span>
          {zh ? "滚动位置" : "Scroll"} {mark.scroll.join(", ")}
        </span>
      </figcaption>
    </figure>
  );
}
