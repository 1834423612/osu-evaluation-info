"use client";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties, MouseEvent } from "react";
import { createPortal } from "react-dom";
import { DropdownMenu } from "radix-ui";
import {
  ArrowRight,
  Check,
  Languages,
  Settings2,
  X,
} from "@/components/ui/icons";
import type { Locale } from "@/lib/i18n";
import {
  TRANSLATION_GUIDE_KEY,
  TRANSLATION_SUCCESS_EVENT,
} from "@/lib/translation/onboarding";
import { translationGuide } from "./translation-guide-store";
import { useGuideExitGuard } from "./use-guide-exit-guard";
type Placement = {
  step: "translate" | "settings";
  target: HTMLButtonElement;
  container: HTMLElement;
  left: number;
  top: number;
  width: number;
  height: number;
  busy: boolean;
  cardWidth: number;
  cardLeft: number;
  cardTop: number;
  arrow: number;
  side: "top" | "bottom";
  detached: boolean;
  contentId: string;
};
function portalOrigin(container: HTMLElement) {
  for (
    let node: HTMLElement | null = container;
    node && node !== document.body;
    node = node.parentElement
  ) {
    const style = getComputedStyle(node);
    if (
      style.transform !== "none" ||
      style.translate !== "none" ||
      style.perspective !== "none" ||
      style.filter !== "none" ||
      /transform|perspective|filter/.test(style.willChange) ||
      /layout|paint|strict|content/.test(style.contain)
    ) {
      const rect = node.getBoundingClientRect();
      return {
        left: rect.left + node.clientLeft - node.scrollLeft,
        top: rect.top + node.clientTop - node.scrollTop,
      };
    }
  }
  return { left: 0, top: 0 };
}
/** A single unobtrusive coachmark shared by all visible translation controls. */
export function TranslationGuide({ locale }: { locale: Locale }) {
  const guide = useSyncExternalStore(
    translationGuide.subscribe,
    translationGuide.getSnapshot,
    translationGuide.getServerSnapshot,
  );
  const [placement, setPlacement] = useState<Placement | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const scheduleRef = useRef<(() => void) | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const hasShownRef = useRef(false);
  const pointerIntentRef = useRef<Placement | null>(null);
  const canExit = useGuideExitGuard(
    `${guide?.step}:${placement?.contentId}:${placement?.detached}`,
  );
  useEffect(() => {
    translationGuide.activate(locale);
    const onSuccess = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          contentId: string;
          manual: boolean;
        }>
      ).detail;
      if (detail) translationGuide.translated(detail.contentId, detail.manual);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === TRANSLATION_GUIDE_KEY || event.key === null)
        translationGuide.sync();
    };
    window.addEventListener(TRANSLATION_SUCCESS_EVENT, onSuccess);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(TRANSLATION_SUCCESS_EVENT, onSuccess);
      window.removeEventListener("storage", onStorage);
    };
  }, [locale]);
  useEffect(() => {
    if (!guide || guide.step === "preferences") return;
    const step = guide.step;
    const selector =
      step === "translate"
        ? "[data-translation-action]:not([data-translation-visible])"
        : "[data-translation-settings]";
    const initialDeadline = performance.now() + (hasShownRef.current ? 0 : 650);
    let frame = 0;
    let wakeup = 0;
    let scrollTimer = 0;
    let lastScroll = -Infinity;
    let highlighted: HTMLButtonElement | null = null;
    let previousDescription: string | null = null;
    let preferred: HTMLButtonElement | null = null;
    let revealed = false;
    let scrollingLayer: HTMLDivElement | null = null;
    function clearHighlight() {
      if (!highlighted) return;
      highlighted.removeAttribute("data-translation-guide-target");
      if (previousDescription === null)
        highlighted.removeAttribute("aria-describedby");
      else highlighted.setAttribute("aria-describedby", previousDescription);
      highlighted = null;
    }
    function visible(button: HTMLButtonElement) {
      const rect = button.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      if (
        !rect.width ||
        !rect.height ||
        rect.top < top + 8 ||
        rect.bottom > top + (viewport?.height ?? window.innerHeight) - 8 ||
        rect.left < left ||
        rect.right > left + (viewport?.width ?? window.innerWidth)
      )
        return false;
      const hit = document.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      return (
        hit !== null &&
        (button.contains(hit) ||
          Boolean(hit.closest("[data-translation-guide]")))
      );
    }
    function measure() {
      frame = 0;
      if (document.visibilityState === "hidden") return;
      // Wait for scrolling to settle before the first appearance, then keep the
      // same card mounted even when its anchor leaves the viewport.
      const deadline = Math.max(initialDeadline, lastScroll + 250);
      if (!hasShownRef.current && performance.now() < deadline) {
        clearTimeout(wakeup);
        wakeup = window.setTimeout(schedule, deadline - performance.now());
        return;
      }
      const dialog = [
        ...document.querySelectorAll<HTMLElement>(
          '[role="dialog"][data-state="open"]',
        ),
      ].at(-1);
      const scope = dialog ?? document;
      const buttons = [...scope.querySelectorAll<HTMLButtonElement>(selector)];
      const matching = guide?.contentId
        ? buttons.find(
            (button) =>
              button.closest<HTMLElement>("[data-translation-id]")?.dataset
                .translationId === guide.contentId,
          )
        : null;
      // Lock onto one control per step and focus scope; scrolling must not pick
      // a different snippet or tear down and recreate the guide.
      const target =
        matching ??
        (preferred?.isConnected &&
        scope.contains(preferred) &&
        preferred.matches(selector)
          ? preferred
          : null) ??
        buttons.find(visible) ??
        buttons[0] ??
        (hasShownRef.current && preferred && !preferred.isConnected
          ? preferred
          : null);
      if (!target) {
        clearHighlight();
        // Already translated content is no longer an eligible first step.
        if (preferred?.isConnected && !preferred.matches(selector))
          setPlacement(null);
        return;
      }
      preferred = target;
      const container = dialog ?? document.body;
      const rect = target.getBoundingClientRect();
      if (matching && !revealed) {
        revealed = true;
        if (
          rect.width &&
          (rect.top < 8 || rect.bottom > window.innerHeight - 8)
        ) {
          matching.scrollIntoView({
            block: "center",
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
              .matches
              ? "instant"
              : "smooth",
          });
        }
      }
      const viewport = window.visualViewport;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const bounds = dialog?.getBoundingClientRect();
      const left = Math.max(viewportLeft, bounds?.left ?? viewportLeft);
      const top = Math.max(viewportTop, bounds?.top ?? viewportTop);
      const right = Math.min(
        viewportLeft + (viewport?.width ?? window.innerWidth),
        bounds?.right ?? Infinity,
      );
      const bottom = Math.min(
        viewportTop + (viewport?.height ?? window.innerHeight),
        bounds?.bottom ?? Infinity,
      );
      const cardWidth = Math.min(288, right - left - 24);
      const cardHeight = cardRef.current?.offsetHeight ?? 164;
      const below = rect.bottom + 12 + cardHeight <= bottom - 12;
      const above = rect.top - cardHeight - 12 >= top + 12;
      const menuOpen = Boolean(
        document.querySelector(
          '[data-translation-popover][role="menu"][data-state="open"]',
        ),
      );
      const detached =
        !target.isConnected ||
        !visible(target) ||
        (!below && !above) ||
        menuOpen;
      if (detached) clearHighlight();
      else if (highlighted !== target) {
        clearHighlight();
        highlighted = target;
        previousDescription = target.getAttribute("aria-describedby");
        target.setAttribute(
          "aria-describedby",
          [previousDescription, descriptionId].filter(Boolean).join(" "),
        );
        target.setAttribute("data-translation-guide-target", "");
      }
      const cardLeft = detached
        ? right - cardWidth - 12
        : Math.max(left + 12, Math.min(rect.left - 8, right - cardWidth - 12));
      const side = below ? "bottom" : "top";
      const cardTop = detached
        ? Math.max(top + 12, bottom - cardHeight - 12)
        : below
          ? rect.bottom + 12
          : rect.top - cardHeight - 12;
      const origin =
        layerRef.current?.parentElement === container
          ? layerRef.current.getBoundingClientRect()
          : portalOrigin(container);
      const next: Placement = {
        step,
        target,
        container,
        detached,
        contentId:
          target.closest<HTMLElement>("[data-translation-id]")?.dataset
            .translationId ?? "",
        left: rect.left - origin.left - 3,
        top: rect.top - origin.top - 3,
        width: rect.width + 6,
        height: rect.height + 6,
        busy: target.disabled || !target.isConnected,
        cardWidth,
        cardLeft: cardLeft - origin.left,
        cardTop: cardTop - origin.top,
        arrow: Math.max(
          22,
          Math.min(rect.left + rect.width / 2 - cardLeft, cardWidth - 22),
        ),
        side,
      };
      hasShownRef.current = true;
      setPlacement((previous) =>
        previous &&
        Object.keys(next).every(
          (key) =>
            previous[key as keyof Placement] === next[key as keyof Placement],
        )
          ? previous
          : next,
      );
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    function onScroll() {
      lastScroll = performance.now();
      scrollingLayer = layerRef.current;
      scrollingLayer?.setAttribute("data-scrolling", "");
      clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        layerRef.current?.removeAttribute("data-scrolling");
        schedule();
      }, 180);
      schedule();
    }
    scheduleRef.current = schedule;
    const observer = new MutationObserver((records) => {
      if (
        records.some(
          (record) =>
            !(record.target instanceof Element) ||
            !record.target.closest("[data-translation-guide]"),
        )
      )
        schedule();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "data-state",
        "data-translation-id",
        "data-translation-visible",
        "aria-hidden",
        "disabled",
        "aria-busy",
      ],
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(document.documentElement);
    window.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("scroll", onScroll);
    document.addEventListener("visibilitychange", schedule);
    const onMotionEnd = (event: Event) => {
      if (
        event.target instanceof Element &&
        !event.target.closest("[data-translation-guide]")
      )
        schedule();
    };
    document.addEventListener("animationend", onMotionEnd, true);
    document.addEventListener("transitionend", onMotionEnd, true);
    schedule();
    return () => {
      clearTimeout(wakeup);
      clearTimeout(scrollTimer);
      scrollingLayer?.removeAttribute("data-scrolling");
      if (scheduleRef.current === schedule) scheduleRef.current = null;
      cancelAnimationFrame(frame);
      clearHighlight();
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", schedule);
      document.removeEventListener("animationend", onMotionEnd, true);
      document.removeEventListener("transitionend", onMotionEnd, true);
    };
  }, [guide, descriptionId]);
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const observer = new ResizeObserver(() => scheduleRef.current?.());
    observer.observe(card);
    return () => observer.disconnect();
  }, [placement?.container, guide?.step]);
  if (!guide || guide.step === "preferences" || !placement) return null;
  const first = guide.step === "translate";
  const busy = placement.step !== guide.step || (first && placement.busy);
  const title = first ? "试试一键翻译" : "按你的习惯阅读";
  const description = first
    ? "点击「翻译」，查看这段内容的译文。"
    : "点击右侧设置，可开启自动翻译、选择原处替换或并列显示，以及切换模型。";
  function activateTarget(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail > 1) return;
    const intent = event.detail > 0 ? pointerIntentRef.current : placement;
    if (
      !intent ||
      intent.step !== guide?.step ||
      intent.contentId !== placement?.contentId
    )
      return;
    const target = placement?.target;
    if (
      !target?.isConnected ||
      target.disabled ||
      placement?.step !== guide?.step
    )
      return;
    if (intent.detached || placement?.detached) {
      target.scrollIntoView({
        block: "center",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
      return;
    }
    target.focus({ preventScroll: true });
    if (first) {
      if (!target.hasAttribute("data-translation-visible")) target.click();
    } else if (target.getAttribute("aria-expanded") !== "true")
      target.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
  }
  function dismissGuide(event: MouseEvent<HTMLButtonElement>) {
    if (!canExit(event)) return;
    if (cardRef.current?.contains(document.activeElement))
      placement?.target.focus({ preventScroll: true });
    translationGuide.dismiss();
  }
  return createPortal(
    <div
      data-translation-guide
      data-translation-popover
      data-detached={placement.detached ? "" : undefined}
      ref={layerRef}
      className="pointer-events-none fixed [inset:0] z-[135] text-left [font-family:inherit] [&[data-scrolling]_.ui-components-translation-translation-guide-card]:[transition:none] [&[data-scrolling]_.ui-components-translation-translation-guide-spotlight]:[transition:none]"
      onClick={(event) => event.stopPropagation()}
    >
      <span
        aria-hidden="true"
        hidden={placement.detached}
        className="ui-components-translation-translation-guide-spotlight absolute [animation:ui-components-translation-translation-guide-ring-in_300ms_ease_both] rounded-[9px] [box-shadow:0_0_0_4px_color-mix(in_srgb,_var(--primary)_8%,_transparent)] [background:color-mix(in_srgb,_var(--accent-soft)_20%,_transparent)] [border:1.5px_solid_var(--primary)] [transition:left_320ms_cubic-bezier(0.22,_1,_0.36,_1),_top_320ms_cubic-bezier(0.22,_1,_0.36,_1),_width_320ms_ease,_height_320ms_ease] [@media_(prefers-reduced-motion:_reduce)]:[animation:none] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
        style={{
          left: placement.left,
          top: placement.top,
          width: placement.width,
          height: placement.height,
        }}
      />
      <div
        ref={cardRef}
        className="ui-components-translation-translation-guide-card pointer-events-auto absolute w-[min(288px,_calc(100vw_-_24px))] max-w-[calc(100%_-_24px)] [animation:ui-components-translation-translation-guide-card-in_280ms_cubic-bezier(0.22,_1,_0.36,_1)_both] rounded-[14px] bg-card text-foreground [box-shadow:0_10px_36px_rgb(49_19_29_/_12%),_0_2px_7px_rgb(49_19_29_/_4%)] [border:1px_solid_var(--accent-border)] [transition:left_320ms_cubic-bezier(0.22,_1,_0.36,_1),_top_320ms_cubic-bezier(0.22,_1,_0.36,_1)] [&::before]:absolute [&::before]:left-[var(--guide-arrow)] [&::before]:h-[9px] [&::before]:w-[9px] [&::before]:bg-card [&::before]:[content:''] [&::before]:[border:solid_var(--accent-border)] [&[data-detached]::before]:hidden [&[data-side='bottom']::before]:top-[-5px] [&[data-side='bottom']::before]:[transform:translateX(-50%)_rotate(45deg)] [&[data-side='bottom']::before]:[border-width:1px_0_0_1px] [&[data-side='top']::before]:bottom-[-5px] [&[data-side='top']::before]:[transform:translateX(-50%)_rotate(45deg)] [&[data-side='top']::before]:[border-width:0_1px_1px_0] [@media_(prefers-reduced-motion:_reduce)]:[animation:none] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
        data-side={placement.side}
        data-detached={placement.detached ? "" : undefined}
        style={
          {
            left: placement.cardLeft,
            top: placement.cardTop,
            width: placement.cardWidth,
            "--guide-arrow": `${placement.arrow}px`,
          } as CSSProperties
        }
        role="region"
        aria-labelledby={titleId}
        lang="zh-CN"
      >
        <div
          key={guide.step}
          className="[animation:ui-components-translation-translation-guide-content-in_220ms_ease_both] p-[12px_14px] [@media_(prefers-reduced-motion:_reduce)]:[animation:none] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
        >
          <div className="flex min-h-5.5 items-center gap-2">
            <span className="inline-flex items-center gap-[5px] text-meta font-semibold text-primary">
              {first ? <Languages size={13} /> : <Check size={13} />}{" "}
              {first ? "阅读小提示" : "翻译成功"}
            </span>
            <span
              className="ml-auto text-meta text-secondary-foreground tabular-nums [&_>_span]:text-muted-foreground"
              aria-label={`第 ${first ? 1 : 2} 步，共 2 步`}
            >
              {first ? "01" : "02"}
              <span> / 02</span>
            </span>
            <button
              type="button"
              className="m-[-4px_-6px_-4px_0] inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-[6px] bg-transparent text-muted-foreground [border:0] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[3px] [&:hover]:bg-secondary [&:hover]:text-foreground [@media_(pointer:_coarse)]:-mt-1.5 [@media_(pointer:_coarse)]:-mb-1.5 [@media_(pointer:_coarse)]:h-9 [@media_(pointer:_coarse)]:w-9"
              aria-label="跳过翻译引导"
              onClick={dismissGuide}
            >
              <X size={14} />
            </button>
          </div>
          <div
            className="[&_>_h2]:m-[7px_0_5px] [&_>_h2]:text-section-title [&_>_h2]:leading-[1.5] [&_>_h2]:font-semibold [&_>_h2]:tracking-[-0.2px] [&_>_h2]:text-foreground [&_>_p]:m-0 [&_>_p]:text-meta [&_>_p]:leading-[1.7] [&_>_p]:text-pretty [&_>_p]:text-muted-foreground"
            aria-live="polite"
            aria-atomic="true"
          >
            <h2 id={titleId}>{title}</h2>
            <p id={descriptionId}>{description}</p>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span
              className="inline-flex [flex:1] gap-1 [&_>_i]:h-[5px] [&_>_i]:w-[5px] [&_>_i]:rounded-[999px] [&_>_i]:bg-border [&_>_i]:[transition:width_220ms_ease,_background_220ms_ease] [&_>_i[data-active='true']]:w-3.5 [&_>_i[data-active='true']]:bg-primary [@media_(prefers-reduced-motion:_reduce)]:[&_>_i]:[transition:none]"
              aria-hidden="true"
            >
              <i data-active={first} />
              <i data-active={!first} />
            </span>
            <button
              type="button"
              className="filter-match-count min-h-7.5 cursor-pointer rounded-[7px] bg-transparent p-[5px_7px] text-meta text-muted-foreground [border:0] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[3px] [&:hover]:bg-secondary [@media_(pointer:_coarse)]:min-h-10"
              onClick={dismissGuide}
            >
              跳过
            </button>
            <button
              type="button"
              className="ui-components-translation-translation-guide-primary inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] border border-primary bg-primary px-2.5 py-[5px] text-control leading-[1.5] font-medium text-primary-foreground transition-[background-color,transform] duration-[160ms] ease-in-out [&:active]:[transform:translateY(1px)] [&:disabled]:[cursor:wait] [&:disabled]:opacity-[0.65] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[3px] [&:hover]:bg-accent-foreground [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
              disabled={busy}
              onPointerDown={() => {
                pointerIntentRef.current = placement;
              }}
              onClick={activateTarget}
            >
              {busy
                ? "等待译文…"
                : placement.detached
                  ? "回到按钮"
                  : first
                    ? "试试翻译"
                    : "打开设置"}
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>,
    placement.container,
  );
}
/** Explain the real settings in place, without adding a second overlay. */
export function TranslationSettingsGuide({
  contentId,
  onDone,
}: {
  contentId: string;
  onDone?: () => void;
}) {
  const guide = useSyncExternalStore(
    translationGuide.subscribe,
    translationGuide.getSnapshot,
    translationGuide.getServerSnapshot,
  );
  const canExit = useGuideExitGuard(`${guide?.step}:${contentId}`);
  if (guide?.step !== "preferences" || guide.contentId !== contentId)
    return null;
  if (onDone)
    return (
      <DropdownMenu.Item asChild onSelect={(event) => event.preventDefault()}>
        <button
          type="button"
          className="ui-components-translation-translation-guide-done m-[6px_5px_4px] inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 [justify-self:end] rounded-[7px] border border-primary bg-primary px-2.5 py-[5px] text-control leading-[1.5] font-medium text-primary-foreground transition-[background-color,transform] duration-[160ms] ease-in-out [&:active]:[transform:translateY(1px)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[3px] [&:hover]:bg-accent-foreground [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
          onClick={(event) => {
            if (!canExit(event)) return;
            translationGuide.completeSettings(contentId);
            onDone();
          }}
        >
          <Check size={13} aria-hidden="true" />
          知道了
        </button>
      </DropdownMenu.Item>
    );
  return (
    <div
      className="m-[0_0_5px] flex [animation:ui-components-translation-translation-guide-content-in_220ms_ease_both] items-start gap-[9px] rounded-[7px_7px_0_0] bg-accent p-[11px_8px] [border-bottom:1px_solid_var(--accent-border)] [&_>_span:last-child]:grid [&_>_span:last-child]:gap-1 [&_span_>_span]:text-meta [&_span_>_span]:leading-[1.6] [&_span_>_span]:text-muted-foreground [&_strong]:text-meta [&_strong]:leading-[1.3] [&_strong]:font-semibold [&_strong]:text-foreground [@media_(prefers-reduced-motion:_reduce)]:[animation:none] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
      data-translation-settings-guide
      role="status"
    >
      <span className="inline-flex [flex:0_0_auto] text-primary">
        <Settings2 size={15} aria-hidden="true" />
      </span>
      <span>
        <strong>让翻译更顺手</strong>
        <span>
          自动翻译、词云默认翻译、显示方式和模型，随时可改。词云默认翻译独立控制，初始关闭。
        </span>
      </span>
    </div>
  );
}
