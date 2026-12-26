import type { PdfLine } from "./parser.ts";
import { structuredProgramCode } from "./pdf-rows.ts";
import { academicTitle } from "./academic-text.ts";
import { gradeOutcome, normalizeReportedGrade } from "./final-grades.ts";

type Cell = NonNullable<PdfLine["cells"]>[number];
type Row = {
  page: number;
  label: string;
  course: string;
  term: string;
  grade: string;
  width?: number;
};
type Group = { heading: string; page: number; rows: Row[] };

const join = (a: string, b: string) =>
  (a + (/\d-$/.test(a) ? "" : " ") + b).trim();
const near = (a: number, b: number) => Math.abs(a - b) < 2;

// Use the repeated table header as the coordinate system. A line of text may
// hold an entire row on one side and part of a wrapped word on the other.
function headers(line: PdfLine) {
  const cells = line.cells ?? [];
  return cells.flatMap((c, i) => {
    if (
      i < 1 ||
      c.text.trim() !== "Course" ||
      cells[i + 1]?.text.trim() !== "Term" ||
      !/^Gr\.?$/i.test(cells[i + 2]?.text.trim() ?? "")
    )
      return [];
    const cols = cells.slice(i - 1, i + 3);
    if (!cols.every((column, index) => !index || column.x > cols[index - 1].x))
      return [];
    return [cols];
  });
}

function wraps(prev: Row, label: Cell, heading: string) {
  const text = label.text.trim();
  if (
    /^(?:[A-Z][A-Z&]+ \d{4}|Required Courses\s*›|\d+(?:\.\d+)? GPA\b)/.test(
      text,
    ) ||
    prev.label.startsWith(text) ||
    /(?:^|› )[A-Z][A-Z&]+ \d{4}(?:\.\d+)?$/.test(prev.label)
  )
    return false;
  if (
    heading.startsWith(join(prev.label, text)) ||
    /[(&/,:-]$|\b(?:and|of|to|or|the|at)$/i.test(prev.label) ||
    /^[a-z)›]/.test(text) ||
    prev.label.split("(").length > prev.label.split(")").length
  )
    return true;
  // In the absence of a row key, a capitalized word may be a continuation
  // when the previous line has less than one word of free space.
  const word = text.split(" ")[0];
  const width = label.width
    ? (word.length * label.width) / text.length
    : word.length * 4;
  return (prev.width ?? 0) + width >= 136;
}

function readPanel(lines: PdfLine[], x: number) {
  const groups: Group[] = [];
  let group: Group | undefined;
  let columns: Cell[] | undefined;
  let header = false;
  for (const line of lines) {
    const cols = headers(line).find((c) => near(c[0].x, x));
    if (cols) {
      columns = cols;
      group = { heading: cols[0].text.trim(), page: line.page, rows: [] };
      header = true;
      continue;
    }
    if (!group || !columns) continue;
    const [label, course, term, grade] = columns.map((c) =>
      line.cells?.find((v) => near(v.x, c.x) && v.height === c.height),
    );
    if (!label && !course && !term && !grade) continue;
    if (header) {
      if (
        label &&
        !course &&
        !term &&
        !grade &&
        label.font &&
        label.font === columns[0].font
      ) {
        group.heading = join(group.heading, label.text);
        continue;
      }
      const previous = groups.at(-1);
      if (
        previous &&
        previous.page !== group.page &&
        previous.heading === group.heading
      )
        group = previous;
      else groups.push(group);
      header = false;
    }
    let row = group.rows.at(-1);
    if (
      !row ||
      term ||
      (label &&
        ((course && /^(?:\(slot\)|satisfied|[A-Z]{2})/.test(course.text)) ||
          !wraps(row, label, group.heading)))
    ) {
      row = { page: line.page, label: "", course: "", term: "", grade: "" };
      group.rows.push(row);
    }
    if (label) {
      row.label = join(row.label, label.text);
      row.width = label.width;
    }
    if (course) row.course += course.text;
    if (term) row.term = term.text;
    if (grade) row.grade += grade.text;
  }
  return groups;
}

type Result = {
  status?: "taken" | "in progress" | "planned" | "remaining";
  attempt?: string;
  reportedTerm?: string;
};
function result(row: Row, planned: boolean): Result {
  const course = row.course.replace(/\s+/g, "");
  if (!course) return { status: "remaining" };
  if (/^satisfied$/i.test(course)) return { status: "taken" };
  const term = /^(AU|SP|SU)\s*['\u2019]?(?:20)?(\d{2})$/i.exec(row.term.trim());
  const season = term?.[1].toUpperCase();
  const semester =
    season === "AU" ? "Autumn" : season === "SP" ? "Spring" : "Summer";
  if (/^\(slot\)$/i.test(course))
    return planned && term
      ? { status: "planned", reportedTerm: semester + "20" + term[2] }
      : { status: "remaining" };
  const match =
    /^([A-Z][A-Z&]{1,11})(\d{4}(?:\.\d{1,2})?[A-Z]?)\((\d{1,2}(?:\.\d+)?)\)(\(InProgress\))?$/.exec(
      course,
    );
  if (!match || !term) return {};
  const when = semester.toUpperCase() + " '" + term[2];
  const prefix = match[1] + " " + match[2] + " " + match[3] + " HOURS ";
  const mark = normalizeReportedGrade(row.grade.replace(/\s/g, ""));
  if (mark)
    return {
      status: gradeOutcome(mark) === "earned" ? "taken" : undefined,
      attempt: prefix + "TAKEN IN " + when + " " + mark,
    };
  if (row.grade) return {};
  if (match[4])
    return {
      status: "in progress",
      attempt: prefix + "CURRENTLY TAKING IN " + when,
    };
  return planned
    ? { status: "planned", attempt: prefix + "PLANNED FOR " + when }
    : {};
}

// Strip running progress counters and the Exploration resource paragraph.
// Do not carry any original cells (including neighboring identity fields).
function label(value: string) {
  return academicTitle(
    value
      .split(/ students in University Exploration\b/i)[0]
      .replace(/\s*\([\d.]+ (?:planned|enrolled) hours?\)$/i, ""),
  );
}

function emitGroup(
  output: PdfLine[],
  group: Group,
  planned: boolean,
  unmatched: boolean,
) {
  const rows = group.rows.map((row) => ({
    page: row.page,
    title: label(row.label),
    ...result(row, planned),
  }));
  const name = label(group.heading);
  const same = rows.every((row) => !row.title || row.title === name);
  function rule(
    page: number,
    title: string,
    depth: number,
    status?: Result["status"],
    reportedTerm?: string,
  ) {
    output.push({
      page,
      reportedTerm,
      text:
        "--".repeat(depth) +
        " " +
        title +
        (status ? " (Courses: (1 " + status + "))" : ""),
    });
  }
  if (name && !unmatched) {
    const status =
      same && rows.length === 1
        ? rows[0].status
        : same && rows.some((row) => row.status === "remaining")
          ? "remaining"
          : undefined;
    rule(
      group.page,
      name,
      1,
      status,
      same && rows.length === 1 ? rows[0].reportedTerm : undefined,
    );
  }
  for (const row of rows) {
    if (!unmatched && !same && row.title)
      rule(row.page, row.title, name ? 2 : 1, row.status, row.reportedTerm);
    if (row.attempt) output.push({ page: row.page, text: row.attempt });
  }
}

/** Normalize BDP Compact export geometry only, leaving other layouts untouched. */
export function compactRows(lines: PdfLine[]): PdfLine[] | null {
  const anchors: number[] = [];
  for (const line of lines)
    for (const [first] of headers(line)) {
      if (!anchors.some((x) => near(x, first.x))) anchors.push(first.x);
      if (anchors.length > 2) return null;
    }
  anchors.sort((a, b) => a - b);
  if (!anchors.length) return null;
  const sections: { title: string; page: number; lines: PdfLine[] }[] = [];
  let planned = false,
    official = false;
  for (const line of lines) {
    const cells = line.cells ?? [];
    for (const c of cells)
      if (c.height === 10) {
        if (c.text.trim() === "Planned:") planned = true;
        if (c.text.trim() === "Unmatched:") official = true;
      }
    const title = cells.find(
      (c) => c.height === 11 && near(c.x, anchors[0] - 5),
    );
    const section = sections.at(-1);
    if (title) {
      if (section?.page === line.page)
        section.title = join(section.title, title.text);
      else sections.push({ page: line.page, title: title.text, lines: [] });
    } else section?.lines.push(line);
  }
  if (!sections.length) return null;
  const output: PdfLine[] = [];
  if (planned !== official)
    output.push({
      page: sections[0].page,
      text: planned ? "Planned Audit" : "Official Audit",
    });
  const hasIntended =
    planned && sections.some((s) => /\(not declared\)$/i.test(s.title));
  for (const section of sections) {
    let title = academicTitle(section.title);
    if (!title) continue;
    const page = section.page;
    const unmatched = /^Unmatched courses$/i.test(title);
    const major =
      !!structuredProgramCode(title) ||
      /\b[A-Z][A-Z0-9]+-(?:BS|BA|CT|MN)(?: \((?:not )?declared\))?$/.test(
        title,
      );
    if (
      !unmatched &&
      !major &&
      !/^(?:(?:New |Legacy )?General Education Requirements|General World Language Requirement|Civic Literacy|General Graduation Requirements|Additional GE|Non-ASC|Courses Listed)\b/i.test(
        title,
      )
    )
      continue;
    const groups = anchors.flatMap((x) => readPanel(section.lines, x));
    if (hasIntended && major && groups.length && !title.endsWith(")"))
      title += " (declared)";
    if (unmatched) output.push({ page, text: "Unmatched Courses" });
    else
      output.push({
        page,
        text: title,
        cells: [{ x: 40, text: title, height: 12 }],
      });
    for (const group of groups) emitGroup(output, group, planned, unmatched);
  }
  return output.some((row) => row.cells || row.text === "Unmatched Courses")
    ? output
    : null;
}
