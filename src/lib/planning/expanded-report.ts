import type { PdfLine } from "./parser.ts";
import { joinsProgram, structuredProgramCode } from "./pdf-rows.ts";
import { reportCourses } from "./report-grades.ts";

const program =
  /\b[A-Z][A-Z0-9]{1,24}-(?:BA|BS|MN|CT|M2)\b|^(?:(?:New |Legacy )?General Education Requirements|General World Language Requirement|Civic Literacy - State|General Graduation Requirements|Additional GE|Non-ASC|Courses Listed)\b/;
const state =
  /\b(?:TAKEN IN|CURRENTLY TAKING IN|TRANSFERRED|PLANNED FOR)\s+(?:AUTUMN|SPRING|SUMMER)\b/i;
const item =
  /^(?:Placeholder:|[A-Z][A-Z&]{1,11}\s+\d{4}(?:\.\d{1,2})?[A-Z]?\b)/;
const hours = /\b\d+(?:\.\d+)? HOURS?\b/;
const clean = (s: string) =>
  s
    .replace(/[\uE000-\uF8FF]/g, "")
    .replace(/\s+/g, " ")
    .trim();

// Convert explicit limits to typed fields. Do not store a student's GPA,
// transcript exceptions or surrounding policy prose as a rule.
function condition(text: string): PdfLine["conditions"] {
  const grade = /^Minimum grade of ([A-FSU][+-]?)\.?$/i.exec(text);
  if (grade) return { grade: grade[1].toUpperCase() };
  if (
    /^courses must come from different subjects|^At most 1 course from the same subject codes/i.test(
      text,
    )
  )
    return { differentSubjects: true };
  if (/^Courses with PA grade may not count/i.test(text))
    return { passLimit: 0 };
  const limit =
    /^At most (\d{1,3}(?:\.\d+)?) hours? with (PA grade|the following grading option: Stellic Transfer Grade Basis)/i.exec(
      text,
    );
  if (limit)
    return /^PA/i.test(limit[2])
      ? { passLimit: Number(limit[1]) }
      : { transferLimit: Number(limit[1]) };
  const subjects =
    /^Take at least [\d.]+ hours from the following subject codes: ([A-Z&, ]+)\.?$/.exec(
      text,
    );
  if (subjects) {
    const departments = subjects[1].split(/,\s*/);
    if (departments.every((d) => /^[A-Z&]{2,12}$/.test(d)))
      return { departments };
  }
}

/** Expanded is a tree, not an enrollment table. Keep only affirmative choices
 * from rule blocks. Never turn exclusions or double-count lists into options. */
export function expandedRows(source: PdfLine[]): PdfLine[] {
  // Recover the entire heading before choosing the bold font and dropping
  // the report header, including when the code wraps onto its own line.
  if (!source.some((l) => /\bCourses Progress\b/i.test(l.text))) return source;
  const lines: PdfLine[] = [];
  for (const row of source) {
    const previous = lines.at(-1);
    if (previous && joinsProgram(previous, row))
      lines[lines.length - 1] = {
        ...previous,
        text: previous.text + " " + row.text,
        cells: [...(previous.cells ?? []), ...(row.cells ?? [])],
      };
    else lines.push(row);
  }
  const heading = (line: PdfLine) =>
    line.cells?.find((c) => c.font && program.test(c.text.trim())) ??
    (structuredProgramCode(line.text)
      ? line.cells?.find((c) => c.font && /[A-Za-z]/.test(c.text))
      : undefined);
  const first = lines.findIndex((line) => !!heading(line));
  if (first < 0) return source;
  const font = heading(lines[first])!.font;
  const out: PdfLine[] = [];
  let unmatched = false,
    choices = false;
  const levels: { depth: number; all: boolean }[] = [];
  for (let i = first; i < lines.length; i++) {
    const { page, cells = [] } = lines[i];
    let text = clean(lines[i].text);
    if (!text) continue;
    const bold = cells.filter(
      (c) => c.font === font && /[A-Za-z]/.test(c.text),
    );
    const title = clean(bold.map((c) => c.text).join(" ")).replace(
      / can refer to https?:.*/i,
      "",
    );
    if (/^(?:No )?Unmatched courses$/i.test(text)) {
      unmatched = true;
      out.push({ page, text, expanded: "metadata" });
      continue;
    }
    if (!unmatched && /^(?:Applied Version|Catalog Term):/i.test(text)) {
      out.push({ page, text, expanded: "metadata" });
      continue;
    }
    if (!unmatched && title && !/^Placeholder:/i.test(title)) {
      choices = false;
      if (program.test(title) || structuredProgramCode(title)) {
        const notice = text.match(
          /Only available in Planned View|\((?:not )?declared\)/i,
        )?.[0];
        out.push({
          page,
          text:
            notice && !title.includes(notice) ? title + " " + notice : title,
          expanded: "program",
        });
        levels.length = 0;
      } else {
        if (
          /^(?:planning\.|Advisors?|Last computed|PGPA|Additional Check)/i.test(
            title,
          )
        )
          continue;
        const depth = depthOf(bold[0]);
        while (levels.length && levels.at(-1)!.depth >= depth) levels.pop();
        levels.push({ depth, all: false });
        out.push({
          page,
          text: title,
          cells: [{ text: title, font, x: depth * 10 }],
          expanded: "heading",
        });
      }
      continue;
    }
    if (!unmatched && levels.length) {
      const conditions = condition(text);
      if (conditions)
        out.push({
          page,
          text: "Rule limits",
          expanded: "metadata",
          conditions,
        });
      if (/^Following courses do not count:/i.test(text)) {
        const excluded: string[] = [];
        for (let j = i + 1; j < lines.length; j++) {
          const codes = reportCourses(lines[j].text).map((m) => m[0]);
          if (!codes.length || codes.join(" ") !== clean(lines[j].text)) break;
          excluded.push(...codes);
        }
        if (excluded.length)
          out.push({
            page,
            text: "Exclusions",
            expanded: "metadata",
            conditions: { excluded },
          });
      }
    }
    if (!unmatched && /^(?:Fulfill (?:all|any)|Take at least)/i.test(text)) {
      if (levels.length && /^Fulfill all/i.test(text))
        levels.at(-1)!.all = true;
      choices = /^Take at least .+match(?:es)? the following/i.test(text);
      out.push({ page, text, expanded: "constraint" });
      continue;
    }
    if (
      choices &&
      reportCourses(text).length &&
      !text
        .replace(/\b[A-Z][A-Z&]{1,11}\s+\d{4}(?:\.\d{1,2})?[A-Z]?\b/g, "")
        .trim()
    ) {
      out.push({ page, text, expanded: "choice" });
      continue;
    }
    choices = false;
    const above = lines[i - 1];
    if (
      item.test(text) &&
      !hours.test(text) &&
      !state.test(text) &&
      above &&
      (above.page === page || above.page === page - 1) &&
      hours.test(above.text) &&
      state.test(above.text) &&
      /^\d+(?:\.\d+)? HOURS?\b/.test(above.text)
    )
      text += " " + above.text;
    if (!item.test(text) || (!hours.test(text) && !state.test(text))) continue;
    // The right-aligned status or transfer mark can occupy its own baseline.
    for (
      let j = i + 1;
      j <= i + 3 && j < lines.length && lines[j].page === page;
      j++
    ) {
      const next = clean(lines[j].text);
      if (!next || /^TME\d+$/.test(next)) continue;
      if (!state.test(text) && state.test(next) && !item.test(next))
        text += " " + next;
      else if (
        state.test(text) &&
        /^(?:K[ABCDM]?|EM|[A-E][+-]?|EN|PA|NP|W|I)$/.test(next)
      )
        text += " " + next;
      else break;
    }
    const attempt = state.test(text);
    if (unmatched && !attempt) continue;
    if (!unmatched && cells.length && !/^Placeholder:/i.test(text)) {
      const depth = depthOf(cells[0]);
      const sibling = depth > 0 && levels.some((level) => level.depth >= depth);
      while (levels.length && levels.at(-1)!.depth >= depth) levels.pop();
      // A course at the same indentation as the last heading is its sibling.
      // In an all-of group the course is a separate required leaf.
      if (levels.at(-1)?.all || sibling) {
        const code = reportCourses(text)[0]?.[0];
        if (code) {
          levels.push({ depth, all: false });
          out.push({
            page,
            text: code,
            cells: [{ text: code, font, x: depth * 10 }],
            expanded: "leaf",
          });
        }
      }
    }
    out.push({ page, text, expanded: attempt ? "attempt" : "choice" });
  }
  return out;
}

// Badges preceding the heading can shift it by nearly a full indent.
function depthOf(c: NonNullable<PdfLine["cells"]>[number]) {
  return Math.max(
    0,
    Math.floor((c.x / Math.min(6.5, c.height || 6.5) - 12.8) / 4.36),
  );
}
