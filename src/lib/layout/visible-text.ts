/**
 * Measure only the direct, non-blank text of a hit-tested element. An ancestor
 * can span the whole viewport while its label occupies a single line. Create a
 * new reader per placement pass so cached rectangles never survive a scroll.
 */
export function createTextRunReader() {
  const cache = new Map<Element, DOMRect[]>();
  const range = document.createRange();
  return (node: Element) => {
    const known = cache.get(node);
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
    cache.set(node, boxes);
    return boxes;
  };
}
