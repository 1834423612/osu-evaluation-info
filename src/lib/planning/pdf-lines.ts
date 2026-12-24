import type { PdfLine } from "./parser.ts";
type Item = {
  str: string;
  transform: number[];
  width?: number;
  fontName?: string;
  height?: number;
};
/** Preserve table cells in memory; never persist text or coordinates in a plan. */
export function planningLines(
  items: readonly unknown[],
  page: number,
): PdfLine[] {
  const rows = new Map<
    number,
    Array<{
      x: number;
      text: string;
      width?: number;
      font?: string;
      height?: number;
    }>
  >();
  for (const value of items) {
    if (
      !value ||
      typeof value !== "object" ||
      !("str" in value) ||
      !("transform" in value)
    )
      continue;
    const item = value as Item;
    if (!item.str.trim()) continue;
    const y = item.transform[5];
    const row = rows.get(y) ?? [];
    row.push({
      x: item.transform[4],
      text: item.str,
      width: item.width,
      font: item.fontName,
      height: item.height,
    });
    rows.set(y, row);
  }
  return [...rows]
    .sort((a, b) => b[0] - a[0])
    .reduce<Array<[number, NonNullable<PdfLine["cells"]>]>>(
      (bands, [y, cells]) => {
        // The smaller status column sits up to a point above the course.
        // Fixed rounded bins split it at arbitrary positions on the page.
        const last = bands.at(-1);
        if (last && last[0] - y <= 1.6) last[1].push(...cells);
        else bands.push([y, cells]);
        return bands;
      },
      [],
    )
    .map(([, cells]) => {
      cells.sort((a, b) => a.x - b.x);
      return { page, cells, text: cells.map((x) => x.text).join(" ") };
    });
}
