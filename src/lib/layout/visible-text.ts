/**
 * A short score or the end of a time can fall between hit-test points. Check
 * the text of nearby leaf labels too, without walking a list or page subtree.
 * Never carry cached rectangles over a scroll or resize.
 */
export function createTextRunReader() {
  const lines = new Map<Element, DOMRect[]>();
  const cache = new Map<Element, DOMRect[]>();
  const range = document.createRange();
  function direct(node: Element) {
    const known = lines.get(node);
    if (known) return known;
    const boxes: DOMRect[] = [];
    for (const child of node.childNodes) {
      if (child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim())
        continue;
      range.selectNodeContents(child);
      for (const box of range.getClientRects()) {
        if (box.width && box.height) boxes.push(box);
      }
    }
    lines.set(node, boxes);
    return boxes;
  }
  return (node: Element) => {
    const known = cache.get(node);
    if (known) return known;
    const boxes = [...direct(node)];
    if (node.childElementCount <= 12) {
      for (const label of node.children) {
        // An inline rating star belongs to its value just like the digits do.
        if (label instanceof SVGSVGElement) {
          const box = label.getBoundingClientRect();
          if (box.width && box.height && box.width <= 48 && box.height <= 48)
            boxes.push(box);
          continue;
        }
        if (
          label instanceof HTMLElement &&
          !label.childElementCount &&
          label.firstChild &&
          !label.classList.contains("sr-only") &&
          !label.matches("script,style,template,noscript")
        ) {
          boxes.push(...direct(label));
        }
      }
    }
    cache.set(node, boxes);
    return boxes;
  };
}
