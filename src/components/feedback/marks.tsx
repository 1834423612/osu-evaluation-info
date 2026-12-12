"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { ArrowUp, SquareDashed, X } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { snapshot } from "@/lib/feedback/snapshot";
import type { Annotation } from "@/lib/feedback/protocol";

// Resolve only tag names. Page copy, form values and accessible names may
// contain personal information and never belong in a feedback snapshot.
const elementKinds = new Map<string, [string, string]>([
  ["h1", ["Page title", "页面标题"]],
  ...["h2", "h3", "h4", "h5", "h6"].map((tag): [string, [string, string]] => [
    tag,
    ["Heading", "小标题"],
  ]),
  ["a", ["Link", "链接"]],
  ["button", ["Button", "按钮"]],
  ["input", ["Form control", "表单控件"]],
  ["textarea", ["Text area", "文本框"]],
  ["select", ["Selection", "选择栏"]],
  ["label", ["Field label", "字段名称"]],
  ["img", ["Image", "图片"]],
  ["summary", ["Disclosure", "展开按钮"]],
  ["p", ["Paragraph", "段落"]],
  ["li", ["List item", "列表项"]],
  ["td", ["Table cell", "表格内容"]],
  ["th", ["Table header", "表头"]],
  ["nav", ["Navigation", "导航"]],
  ["footer", ["Footer", "页脚"]],
]);
const kindSelector = [...elementKinds.keys()].join(",");
function kindName(tag: string | undefined, zh: boolean) {
  return (
    (tag && elementKinds.get(tag)?.[zh ? 1 : 0]) ||
    (zh ? "页面区域" : "Page area")
  );
}

export function ElementPicker({
  onSelect,
}: {
  onSelect: (annotation: Annotation | null) => void;
}) {
  const zh = usePreferences().locale === "zh";
  const outline = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLDivElement>(null);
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
      if (label.current) {
        label.current.textContent =
          kindName(node.closest(kindSelector)?.localName, zh) +
          "  ·  " +
          Math.round(width) +
          " × " +
          Math.round(height);
        label.current.style.top =
          (top > 34
            ? -30
            : Math.max(1, Math.min(innerHeight - top - 32, height + 4))) + "px";
        label.current.style.left =
          Math.max(-left + 4, Math.min(0, innerWidth - left - 180)) + "px";
      }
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
  }, [onSelect, zh]);
  return createPortal(
    <div data-feedback-ui data-feedback-picker className="rr-block">
      <div
        aria-hidden
        ref={outline}
        className="pointer-events-none fixed z-[9700] hidden border-2 border-[#037fa1] bg-cyan-300/15 shadow-[0_0_0_9999px_rgb(6_25_52/0.18)]"
      >
        <div
          ref={label}
          className="absolute w-max max-w-[calc(100vw-12px)] truncate rounded-sm bg-[#0f2953] px-2 py-1 text-meta font-medium whitespace-nowrap text-[#85fff4] tabular-nums"
        />
        {[
          "-left-1 -top-1",
          "-right-1 -top-1",
          "-left-1 -bottom-1",
          "-right-1 -bottom-1",
        ].map((c) => (
          <span
            key={c}
            className={"absolute size-2 border border-[#037fa1] bg-white " + c}
          />
        ))}
      </div>
      <div
        role="status"
        className={
          "pointer-events-auto fixed left-1/2 z-[9701] flex w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-xl bg-[#10274d] p-1.5 text-control text-white shadow-popover sm:gap-2 sm:p-2 " +
          (top
            ? "top-[calc(8px+env(safe-area-inset-top))]"
            : "bottom-[calc(12px+env(safe-area-inset-bottom))] sm:bottom-[calc(72px+env(safe-area-inset-bottom))]")
        }
      >
        <span className="flex items-center gap-2 border-r border-white/20 px-2 text-control font-medium sm:pr-4">
          <SquareDashed className="shrink-0 text-[#69f4e4]" size={18} />
          <span className="sm:hidden">
            {zh ? "点选元素" : "Tap an element"}
          </span>
          <span className="max-sm:hidden">
            {zh ? "点击元素或按 Enter 标注" : "Click an element or press Enter"}
          </span>
        </span>
        <Button
          size="sm"
          variant="ghost"
          className="rounded-lg hover:bg-white/10 hover:text-white focus-visible:outline-cyan-200 max-sm:size-11"
          onClick={() => setTop(!top)}
        >
          <ArrowUp className={top ? "size-[18px] rotate-180" : "size-[18px]"} />
          <span className="max-sm:sr-only">
            {top
              ? zh
                ? "移到底部"
                : "Move down"
              : zh
                ? "移到顶部"
                : "Move up"}
          </span>
        </Button>
        <Button
          size="sm"
          className="rounded-lg bg-[#295483] hover:bg-[#3d6693] focus-visible:outline-cyan-200 max-sm:min-h-11 max-sm:min-w-14"
          onClick={() => onSelect(null)}
        >
          <X className="max-sm:hidden" />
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
  technical = false,
}: {
  mark: Annotation;
  index: number;
  technical?: boolean;
}) {
  const [width, height] = mark.viewport;
  // Inline spans and icon paths inherit the nearest known element type.
  const kind =
    mark.trail
      .split("/")
      .reverse()
      .map((part) => part.split(":")[0])
      .find((tag) => elementKinds.has(tag)) ?? mark.tag;
  const [x, y, w, h] = mark.box;
  const region = Math.floor(((y + h / 2) * 3) / height);
  const zh = usePreferences().locale === "zh";
  return (
    <figure className="m-0 flex min-w-0 items-center gap-3">
      <svg
        aria-hidden="true"
        viewBox={"0 0 " + width + " " + height}
        className="h-24 w-[38%] max-w-44 shrink-0 rounded-md border border-blue-200 bg-[#edf4ff] p-1.5"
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
            className="fill-slate-100/30 stroke-slate-400"
            vectorEffect="non-scaling-stroke"
            strokeWidth={0.7}
          />
        ))}
        <rect
          x={mark.box[0]}
          y={mark.box[1]}
          width={mark.box[2]}
          height={mark.box[3]}
          className="fill-cyan-300/50 stroke-[#067791]"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
        {!technical && (
          <circle
            cx={x + w / 2}
            cy={y + h / 2}
            r={Math.max(width, height) / 30}
            className="fill-[#1460d2] stroke-white"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <figcaption className="grid min-w-0 gap-1 text-meta text-slate-600 tabular-nums">
        <strong className="flex flex-wrap items-center gap-1.5 text-control font-semibold wrap-anywhere text-[#10274d]">
          <span className="inline-grid size-5 place-items-center rounded-[50%_50%_50%_10%] bg-[#1460d2] text-white">
            {index + 1}
          </span>
          {kindName(kind, zh)}
        </strong>
        <span className="wrap-anywhere">{mark.route}</span>
        <span>
          {width} × {height}
        </span>
        <span className="wrap-anywhere">
          {technical ? (
            <>
              {zh ? "滚动位置" : "Scroll"} {mark.scroll.join(", ")}
            </>
          ) : (
            (zh
              ? ["画面上部", "画面中部", "画面下部"]
              : ["Top of screen", "Middle of screen", "Bottom of screen"])[
              region
            ]
          )}
        </span>
      </figcaption>
    </figure>
  );
}
