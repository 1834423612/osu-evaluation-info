import { safeRoute, type Annotation } from "./protocol.ts";

function tag(element: Element) {
  return /^[a-z][a-z0-9-]{0,30}$/.test(element.localName)
    ? element.localName
    : "element";
}
function trail(element: Element) {
  const segments: string[] = [];
  for (
    let current: Element | null = element;
    current && segments.length < 12;
    current = current.parentElement
  ) {
    let index = 1;
    for (
      let child = current.previousElementSibling;
      child && index < 999999;
      child = child.previousElementSibling
    )
      if (child.localName === current.localName) index++;
    segments.unshift(tag(current) + ":" + index);
  }
  return segments.join("/");
}
function clippedBox(
  node: Element,
  width: number,
  height: number,
): Annotation["box"] | null {
  const rect = node.getBoundingClientRect();
  const x = Math.max(0, Math.round(rect.left)),
    y = Math.max(0, Math.round(rect.top));
  const w = Math.min(width, Math.round(rect.right)) - x,
    h = Math.min(height, Math.round(rect.bottom)) - y;
  return w > 0 && h > 0 ? [x, y, w, h] : null;
}
/** Reconstruct a read-only wireframe from rectangles. No text, attributes,
 * input values, URLs, images, CSS, HTML, event handlers or selectors. */
export function snapshot(element: Element): Annotation | null {
  const width = Math.min(innerWidth, 65536),
    height = Math.min(innerHeight, 65536);
  const box = clippedBox(element, width, height);
  if (!box) return null;
  const neighbors: Annotation["neighbors"] = [];
  const seen = new Set<Element>([element]);
  const add = (node: Element | null) => {
    if (
      !node ||
      seen.has(node) ||
      node.closest("[data-feedback-ui]") ||
      neighbors.length >= 64
    )
      return;
    seen.add(node);
    const rect = clippedBox(node, width, height);
    if (rect && rect[2] > 8 && rect[3] > 5) neighbors.push(rect);
  };
  for (
    let current: Element | null = element;
    current;
    current = current.parentElement
  ) {
    add(current.parentElement);
    add(current.nextElementSibling);
    add(current.previousElementSibling);
  }
  // Bounded grid hit-tests preserve nearby landmarks without scanning a large DOM.
  for (let y = height / 16; y < height; y += height / 8) {
    for (let x = width / 12; x < width; x += width / 6) {
      const node = document.elementFromPoint(x, y);
      add(node);
      add(node?.parentElement ?? null);
    }
  }
  return {
    route: safeRoute(location.pathname),
    tag: tag(element),
    trail: trail(element),
    detail: "",
    viewport: [width, height],
    scroll: [
      Math.max(0, Math.round(scrollX)),
      Math.max(0, Math.round(scrollY)),
    ],
    box,
    neighbors,
  };
}
