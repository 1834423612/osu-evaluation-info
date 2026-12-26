import {
  drawerOffset,
  drawerStep,
  type DrawerLevel,
} from "@/lib/gestures/drawer-dismiss";

const selector = '[data-slot="drawer-content"],[data-slot="sheet-content"]';
function aboveStart(node: Element, sheet: HTMLElement) {
  for (
    let el: Element | null = node;
    el && el !== sheet;
    el = el.parentElement
  ) {
    if (
      el.scrollTop > 1 &&
      el.scrollHeight > el.clientHeight &&
      /(scroll|auto)/.test(getComputedStyle(el).overflowY)
    )
      return true;
  }
  return sheet.scrollTop > 1;
}

type Drag = {
  x: number;
  y: number;
  start: number;
  dy: number;
  id: number;
  grip: boolean;
  origin: number;
  small: number;
  full: number;
  locked: boolean;
  atTop: boolean;
};

export function attachDrawerGrip(
  handle: HTMLButtonElement,
  dismiss: () => void,
) {
  const sheet = handle.closest<HTMLElement>(selector);
  if (!sheet) return;
  const panel = sheet;
  const style = panel.style;
  const original = new Map(
    [
      "height",
      "max-height",
      "margin-top",
      "translate",
      "border-radius",
      "transition-property",
    ].map((name) => [name, style.getPropertyValue(name)]),
  );
  const reset = (name: string) =>
    style.setProperty(name, original.get(name) ?? "");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const media = window.matchMedia("(max-width: 600px)");
  let level: DrawerLevel = "compact";
  let drag: Drag | null = null;
  let settling: { motion: Animation; small: number } | undefined;
  function layout() {
    settling?.motion.cancel();
    settling = undefined;
    drag = null;
    for (const key of original.keys()) reset(key);
    if (!handle.getClientRects().length) {
      delete panel.dataset.drawerLevel;
      return;
    }
    panel.dataset.drawerLevel = level;
    // Sheet's entry transition also covers translate. While tracking a finger
    // only explicit settling animations should interpolate the gesture.
    style.transitionProperty = "none";
    style.marginTop = "0";
    if (level === "full") {
      style.height = style.maxHeight = "100dvh";
      style.borderRadius = "0";
    } else style.maxHeight = "75dvh";
  }
  function finish(cancelled: boolean, time = 0) {
    const gesture = drag;
    drag = null;
    if (!gesture || (!gesture.locked && !gesture.origin)) return;
    const next = cancelled
      ? level
      : drawerStep(level, gesture.dy, time - gesture.start);
    const from = panel.getBoundingClientRect();
    const translate = style.translate || "0px 0px";
    if (next !== "dismiss") level = next;
    layout();
    const to = panel.getBoundingClientRect();
    if (!reduced.matches) {
      const frames = [
        {
          height: from.height + "px",
          maxHeight: from.height + "px",
          translate,
        },
        {
          height: to.height + "px",
          maxHeight: to.height + "px",
          translate: "0px 0px",
        },
      ];
      settling = {
        small: gesture.small,
        motion: panel.animate(frames, {
          duration: 220,
          easing: "cubic-bezier(.2,.82,.2,1)",
        }),
      };
    }
    // A confirmation dialog may veto dismissal. Leave a usable panel behind.
    if (next === "dismiss") dismiss();
  }
  function render(gesture: Drag, delta: number) {
    const { small, full, origin } = gesture;
    const offset = drawerOffset(level, origin + delta, small, full);
    // Only count the new movement toward a dismissal, and only below
    // compact height. Catching a collapse must not dismiss in the same pull.
    gesture.dy = delta > 0 ? Math.min(delta, Math.max(0, offset)) : delta;
    const shift = level === "compact" ? Math.max(0, offset) : 0;
    const h = (level === "full" ? full : small) - offset + shift;
    style.maxHeight = style.height = h + "px";
    style.translate = "0 " + shift + "px";
  }
  function begin(
    x: number,
    y: number,
    id: number,
    time: number,
    grip: boolean,
    target: Element,
  ) {
    if (drag) finish(true);
    if (!panel.dataset.drawerLevel) return;
    // Capture the visible frame before cancelling the snap. Its top includes
    // both the animated height and any remaining drag-to-dismiss translation.
    const running = settling?.motion.playState;
    const frame =
      running === "running" || running === "paused"
        ? panel.getBoundingClientRect()
        : null;
    const previous = settling;
    settling = undefined;
    previous?.motion.cancel();
    const destination = panel.getBoundingClientRect();
    const full = level === "full" ? destination.height : window.innerHeight;
    const small =
      level === "compact"
        ? destination.height
        : frame && previous
          ? previous.small
          : Math.round(full * 0.75);
    drag = {
      x,
      y,
      start: time,
      dy: 0,
      id,
      grip,
      origin: frame ? frame.top - destination.top : 0,
      small,
      full,
      locked: false,
      atTop: grip || !aboveStart(target, panel),
    };
    if (drag.origin) render(drag, 0);
  }
  function move(x: number, y: number) {
    if (!drag) return false;
    const dx = Math.abs(x - drag.x),
      dy = y - drag.y;
    if (!drag.locked) {
      if (Math.max(dx, Math.abs(dy)) < 3) return false;
      if (
        Math.abs(dy) < dx * 1.25 ||
        (!drag.grip && (dy > 0 ? !drag.atTop : level === "full"))
      ) {
        finish(true);
        return false;
      }
      drag.locked = true;
    }
    render(drag, Math.abs(dy) > dx * 1.25 ? dy : 0);
    return true;
  }
  // The grip owns pointer capture. The body only takes over a vertical
  // touch at an edge, retaining native inertial scrolling everywhere else.
  const signal = new AbortController();
  const opt = { signal: signal.signal };
  handle.addEventListener(
    "keydown",
    (e) => {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        (e.key !== "ArrowUp" && e.key !== "ArrowDown")
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      level = e.key === "ArrowUp" ? "full" : "compact";
      layout();
    },
    opt,
  );
  handle.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary) {
        finish(true);
        return;
      }
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      begin(e.clientX, e.clientY, e.pointerId, e.timeStamp, true, handle);
      handle.setPointerCapture(e.pointerId);
    },
    opt,
  );
  handle.addEventListener(
    "pointermove",
    (e) => {
      if (drag?.grip && e.pointerId === drag.id) {
        e.stopPropagation();
        move(e.clientX, e.clientY);
      }
    },
    opt,
  );
  handle.addEventListener(
    "pointerup",
    (e) => {
      if (!drag?.grip || drag.id !== e.pointerId) return;
      e.stopPropagation();
      move(e.clientX, e.clientY);
      finish(false, e.timeStamp);
    },
    opt,
  );
  for (const type of ["lostpointercapture", "pointercancel"])
    handle.addEventListener(
      type,
      () => {
        if (drag?.grip) finish(true);
      },
      opt,
    );
  panel.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) {
        finish(true);
        return;
      }
      const el = e.target;
      if (
        !(el instanceof Element) ||
        el.closest(selector) !== panel ||
        handle.contains(el) ||
        el.closest(
          "input,textarea,select,[contenteditable=true],[role=slider],[data-drawer-no-swipe]",
        )
      )
        return;
      const t = e.touches[0];
      begin(t.clientX, t.clientY, t.identifier, e.timeStamp, false, el);
    },
    { ...opt, passive: true },
  );
  panel.addEventListener(
    "touchmove",
    (e) => {
      if (!drag || drag.grip) return;
      const t = e.touches[0];
      if (e.touches.length !== 1 || t.identifier !== drag.id || !e.cancelable) {
        finish(true);
        return;
      }
      if (move(t.clientX, t.clientY)) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    { ...opt, passive: false },
  );
  panel.addEventListener(
    "touchend",
    (e) => {
      if (!drag?.grip) finish(false, e.timeStamp);
    },
    opt,
  );
  panel.addEventListener("touchcancel", () => finish(true), opt);
  media.addEventListener("change", layout, opt);
  layout();
  return () => {
    signal.abort();
    settling?.motion.cancel();
    settling = undefined;
    for (const key of original.keys()) reset(key);
    delete panel.dataset.drawerLevel;
  };
}
