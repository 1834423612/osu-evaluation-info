export function floatingViewport() {
  const v = window.visualViewport;
  return {
    left: v?.offsetLeft ?? 0,
    top: v?.offsetTop ?? 0,
    width: v?.width ?? innerWidth,
    height: v?.height ?? innerHeight,
  };
}

export function visibleSurface(element: Element) {
  const style = getComputedStyle(element);
  return (
    element.getClientRects().length > 0 &&
    style.visibility !== "hidden" &&
    style.display !== "none" &&
    Number(style.opacity) > 0
  );
}

// A label or card in the document moves with the reader. Only controls pinned
// to the viewport should displace another floating control.
export function pinnedSurface(element: Element) {
  const style = getComputedStyle(element);
  if (style.position === "fixed") return visibleSurface(element);
  if (style.position !== "sticky") return false;
  const box = element.getBoundingClientRect();
  return (
    (Math.abs(box.top - parseFloat(style.top)) < 1 ||
      Math.abs(innerHeight - box.bottom - parseFloat(style.bottom)) < 1) &&
    visibleSurface(element)
  );
}
const selector = [
  ".app-header",
  ".course-pagination",
  ".action-toast",
  "[data-language-notice]",
  "[data-floating-obstacle].fixed",
  "[data-floating-obstacle].sticky",
  "[data-floating-obstacle][style]",
  "[data-translation-guide] [role=region]",
  "[data-debug-tools]",
  "[data-feedback-launcher]",
  "[data-feedback-ui][role=alert]",
  "[data-translation-popover][role=menu]",
  "[data-radix-popper-content-wrapper]",
  "body > [style*=fixed]",
  "body > .fixed",
].join(",");
export function floatingSurfaces(exclude?: HTMLElement) {
  return [...document.querySelectorAll(selector)].filter(
    (el) =>
      el !== exclude &&
      !el.hasAttribute("data-scroll-top") &&
      pinnedSurface(el),
  );
}
