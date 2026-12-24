import type { PdfLine } from "./parser.ts";
import type { Campus } from "./reference-model.ts";

const campusCodes = {
  Columbus: "COL",
  Mansfield: "MNS",
  Lima: "LMA",
  Marion: "MRN",
  Newark: "NWK",
  Wooster: "WST",
} as const;
const names = new Map<string, Campus>([
  ["ati", "WST"],
  ["ohio state ati", "WST"],
]);
for (const [name, code] of Object.entries(campusCodes)) {
  names.set(name.toLowerCase(), code);
  names.set(code.toLowerCase(), code);
}
export function campusToken(text: string) {
  const label = text
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^(?:home )?campus\s*[:·-]?\s*/i, "")
    .replace(/^(?:the )?ohio state(?: university)?(?: at)? /i, "")
    .replace(/\s+campus$/i, "")
    .toLowerCase();
  const pair = /^(.+?)\s*\(([a-z]{3})\)$/.exec(label);
  if (pair && names.get(pair[1]) === names.get(pair[2]))
    return names.get(pair[1]);
  return names.get(label);
}

// Read only header labels and their aligned value. Other cells at these
// positions can contain private identifiers and must never enter the plan.
export function reportCampus(lines: PdfLine[]) {
  const values = new Set<Campus>();
  for (const [i, row] of lines.slice(0, 20).entries()) {
    if (
      row.page !== lines[0].page ||
      /^(?:(?:Autumn|Spring|Summer)\s*20\d{2}|Course or Activity|(?:Exam|Transfer) Credits)\b/i.test(
        row.text.trim(),
      )
    )
      break;
    const cells = row.cells ?? [];
    const label = cells.findIndex((c) =>
      /^(?:home\s+)?campus\s*:?$/i.test(c.text.trim()),
    );
    const inline =
      /^(?:(?:Level|Career)\s*:.*?\s+)?(?:Home\s+)?Campus\s*:\s*(.+)$/i.exec(
        row.text.trim(),
      );
    const direct = inline && campusToken(inline[1]);
    if (direct) values.add(direct);
    if (
      /^(?:home\s+)?campus\s*:?$/i.test(row.text.trim()) &&
      lines[i + 1]?.page === row.page
    ) {
      const next = campusToken(lines[i + 1].text);
      if (next) values.add(next);
    }
    if (label < 0) continue;
    if (/:\s*$/.test(cells[label].text)) {
      const same = campusToken(cells[label + 1]?.text ?? "");
      if (same) values.add(same);
      continue;
    }
    if (
      !cells.some((c) => /^(?:Level|Career|Student ID)$/i.test(c.text.trim()))
    )
      continue;
    // Expanded prints the value on the next line. Standard interleaves a
    // second block of text before the values on the right of the page.
    for (const next of lines.slice(i + 1, i + 6)) {
      if (next.page !== row.page) break;
      const value = next.cells?.find((c) => Math.abs(c.x - cells[label].x) < 3);
      if (!value) continue;
      const campus = campusToken(value.text);
      if (campus) values.add(campus);
      break;
    }
  }
  return values.size === 1 ? [...values][0] : undefined;
}
