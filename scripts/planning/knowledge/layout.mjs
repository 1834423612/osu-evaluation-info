import { Parser } from "htmlparser2";

// Anchors use UTF-16 offsets into the archived HTML. No active elements, URLs or attributes are rendered.
export function extractHtmlBlocks(html) {
  if (html.length > 8388608) throw Error("Oversize HTML");
  const blocks = [],
    headings = [],
    hidden = new Set([
      "script",
      "style",
      "nav",
      "footer",
      "noscript",
      "template",
      "form",
    ]);
  let row = 0,
    column = 0,
    current,
    depth = 0,
    table = 0;
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (hidden.has(tag)) depth++;
      if (depth) return;
      if (tag === "table") {
        table++;
        row = 0;
      }
      if (tag === "tr") {
        row++;
        column = 0;
      }
      if (tag === "br" && current) current.parts.push(" ");
      if (!/^(?:h[1-6]|p|li|th|td)$/.test(tag)) return;
      const cell = tag === "td" || tag === "th";
      if (current?.column && !cell) return;
      const span = (key) =>
        /^[1-9]\d?$/.test(attrs[key]) ? Number(attrs[key]) : 1;
      current = {
        tag,
        start: parser.startIndex,
        parts: [],
        headings: headings.filter(Boolean),
        offsets: [],
        ...(cell
          ? {
              table,
              row,
              column: column + 1,
              colspan: span("colspan"),
              rowspan: span("rowspan"),
            }
          : {}),
      };
      if (cell) column += current.colspan;
    },
    ontext(part) {
      if (current && !depth) {
        current.offsets.push([
          current.parts.length,
          parser.startIndex,
          parser.endIndex + 1,
        ]);
        current.parts.push(part);
      }
    },
    onclosetag(tag) {
      if (hidden.has(tag)) {
        depth--;
        return;
      }
      if (depth || current?.tag !== tag) return;
      const { parts, ...block } = current;
      const raw = parts.join(""),
        text = raw.replace(/\s+/g, " ").trim();
      if (/^h[1-6]$/.test(tag)) {
        headings.length = Number(tag[1]);
        headings[headings.length - 1] = text;
      }
      if (text) blocks.push({ ...block, end: parser.endIndex + 1, text });
      if (blocks.length > 30000) throw Error("Block limit");
      current = null;
    },
  });
  parser.end(html);
  return blocks;
}

export function inspectLayout({
  blocks,
  pageCount,
  reportedPageCount,
  courseReferencesTruncated,
  status,
}) {
  const issues = new Set();
  if (!blocks?.length || status === "unsupported") issues.add("unreadable");
  if (reportedPageCount && reportedPageCount !== pageCount)
    issues.add("page-count");
  if (courseReferencesTruncated) issues.add("truncated");
  const pages = new Set();
  let priorHeader;
  for (const block of blocks ?? []) {
    if (!block.text || /\ufffd/.test(block.text)) issues.add("unreadable");
    if (
      /\b(?:except|unless|draft|proposed|not|excluding)\b|[*†‡]/i.test(
        block.text,
      )
    )
      issues.add("exception");
    if (block.page) {
      const isHeader = /\bcourse\b.*\b(?:credits?|hours?)\b/i.test(block.text);
      if (
        !pages.has(block.page) &&
        priorHeader &&
        !isHeader &&
        block.cells?.length > 1
      )
        issues.add("continuation-header");
      if (isHeader) priorHeader = block.page;
      pages.add(block.page);
    }
    const cells = block.cells ?? [];
    if (
      cells.some(
        (cell, i) =>
          !Number.isFinite(cell.x) || (i && cell.x <= cells[i - 1].x),
      )
    )
      issues.add("column-order");
    if (
      cells.length > 1 &&
      cells.some(
        (cell, i) => i && cell.x - cells[i - 1].x > (block.width ?? 600) / 3,
      )
    )
      issues.add("verify-columns");
  }
  if (
    pageCount &&
    (pages.size !== pageCount || [...pages].some((n) => n < 1 || n > pageCount))
  )
    issues.add("missing-page");
  return [...issues];
}
