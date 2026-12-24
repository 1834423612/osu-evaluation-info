import { campusToken } from "./report-campus.ts";
import type { PdfLine } from "./parser.ts";
const footer =
  /^(\d{1,2})-(\d{1,2})-(20\d\d),\s+\d+:\d+ (?:am|pm)\s+\d+ of \d+$/i;
const generated = /\bGenerated Date\s+(\d{1,2})-(\d{1,2})-(20\d\d),/i;
export function reportDate(lines: PdfLine[]) {
  const dates = new Set<string>();
  for (const { text } of lines) {
    const stamp = footer.exec(text.trim()) ?? generated.exec(text);
    if (!stamp) continue;
    const date =
      stamp[3] +
      "-" +
      stamp[1].padStart(2, "0") +
      "-" +
      stamp[2].padStart(2, "0");
    const d = new Date(date);
    if (Number.isFinite(d.getTime()) && d.toISOString().startsWith(date))
      dates.add(date);
  }
  return dates.size === 1 ? [...dates][0] : undefined;
}
export function isTransferTranscript(lines: PdfLine[]) {
  const header = lines.slice(0, 30);
  return (
    header.some((l) => generated.test(l.text)) &&
    header.some(
      (l) =>
        /^Courses\s+Equivalent$/i.test(l.text.trim()) &&
        l.cells?.some((c) => c.text.trim() === "Equivalent"),
    )
  );
}

// The left column is the sending institution, never OSU enrollment or grades.
export function transferRows(lines: PdfLine[]) {
  const rows: PdfLine[] = [{ page: 1, text: "Transfer Credits" }];
  let column: number | undefined;
  let current:
    | { code: string; title: string; page: number; complete: boolean }
    | undefined;
  for (const { text, cells, page } of lines) {
    if (/^Courses\s+Equivalent$/i.test(text.trim())) {
      column = cells?.find((c) => c.text.trim() === "Equivalent")?.x;
      continue;
    }
    if (column === undefined || !cells?.length) continue;
    const right = cells.filter((c) => c.x >= column! - 2);
    if (
      cells[0].x < column - 2 &&
      !/^(?:Spring|Summer|Autumn|Fall) /i.test(cells[0].text)
    )
      current = undefined;
    if (!right.length) continue;
    const [first, ...rest] = right.map((c) => c.text.trim());
    const start =
      /^([A-Z][A-Z&]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?)\s*•(?:\s+(.+))?$/.exec(
        first,
      );
    if (start) {
      current = {
        code: start[1],
        title: [
          start[2],
          ...rest.filter(
            (x) => !/^(?:Complete|Pending|Denied|Rejected)$/i.test(x),
          ),
        ]
          .filter(Boolean)
          .join(" "),
        page,
        complete: rest.at(-1) === "Complete",
      };
      continue;
    }
    if (!current) continue;
    if (first === "Complete") {
      current.complete = true;
      continue;
    }
    const result =
      /^(Autumn|Spring|Summer)\s+(20\d\d)\s*•\s*(\d{1,2}(?:\.\d+)?) credits?\s*•\s*(K[ABCDM]?)$/i.exec(
        right.map((c) => c.text.trim()).join(" "),
      );
    if (result) {
      if (current.complete)
        rows.push({
          page: current.page,
          text:
            current.code +
            " " +
            current.title +
            " " +
            result[3] +
            " hours TRANSFERRED " +
            result[1] +
            " " +
            result[2] +
            " " +
            result[4],
        });
      current = undefined;
    } else if (/credits?|•|@|https?:|pending|rejected|denied/i.test(first))
      current = undefined;
    else if (Math.abs(right[0].x - column) < 2 && /^[a-z]/.test(first))
      current.title = current.title.replace(/-$/, "") + first;
  }
  return rows;
}
export function cleanReportRows(lines: PdfLine[]) {
  return lines.filter(
    ({ text }) =>
      !footer.test(text.trim()) &&
      !/^(?:Transferred from |↑|SOURCE_|Page \d+ of \d+)|student_username=|degreeplanner\.osu\.edu\/|\bSOURCE_(?:FALL|SPRING|SUMMER)/i.test(
        text.trim(),
      ),
  );
}
export function studentRows(lines: PdfLine[]) {
  const output: PdfLine[] = [];
  let hours: number | undefined;
  for (const line of lines) {
    const { text, cells } = line;
    if (/^(?:Course or Activity|Course)\s+(?:Hours|Credits)\b/i.test(text)) {
      hours = cells?.find((c) => /^(?:Hours|Credits)$/i.test(c.text.trim()))?.x;
    } else if (
      /^(?:Autumn|Spring|Summer) *20\d{2}|^(?:Exam|Transfer) Credits/i.test(
        text,
      )
    ) {
      hours = undefined;
    } else if (hours !== undefined && cells?.length && !campusToken(text)) {
      const left = cells.filter((c) => c.x < hours! - 3);
      const right = cells.slice(left.length);
      if (!right.length) {
        const previous = output.at(-1);
        if (previous?.courseTitle && /^\([A-Z0-9]{3,8}\)$/.test(text.trim()))
          previous.text += " " + text.trim();
        continue;
      }
      if (
        /^(?:Activity|Note|Notes)$/i.test(right.at(-1)!.text.trim()) ||
        !left.length
      )
        continue;
      const title = left.map((c) => c.text.trim()).join(" ");
      if (
        !/^[A-Z][A-Z&]{1,11}\s+\d{4}[A-Z]?\b/.test(title) &&
        !/\bPlaceholder\b/i.test(text)
      )
        continue;
      output.push({
        ...line,
        courseTitle: title,
        taken: /^Taken$/i.test(right.at(-1)!.text.trim()),
      });
      continue;
    }
    output.push(line);
  }
  return output;
}

// Reattach the right-aligned term and grade after all wrapped title fragments.
export function standardRows(lines: PdfLine[]) {
  const result: PdfLine[] = [];
  let tail = "";
  const flush = () => {
    const last = result.at(-1);
    if (last && tail) last.text += " " + tail;
    tail = "";
  };
  for (const [index, row] of lines.entries()) {
    const { cells } = row;
    if (/University Exploration can refer to https?:/.test(row.text)) {
      flush();
      result.push({
        page: row.page,
        text:
          "University Exploration (Milestones: (" +
          (lines[index + 1]?.text.match(
            /Milestones:\s*\((\d+ (?:remaining|taken|planned))/i,
          )?.[1] ?? "review") +
          "))",
      });
      continue;
    }
    const term =
      cells?.findIndex(
        (c) =>
          /^(?:Spring|Summer|Autumn)\s*['’]?\d{2,4}$/i.test(c.text.trim()) &&
          c.x > 350,
      ) ?? -1;
    const text =
      term > 0
        ? cells!
            .slice(0, term)
            .map((c) => c.text)
            .join(" ")
            .trim()
        : row.text.trim();
    const prior = result.at(-1);
    if (
      prior &&
      !/^[–—-]{2}|^Courses:|^Milestones:|^Unmatched Courses/.test(text) &&
      ((prior.text.match(/\(/g)?.length ?? 0) >
        (prior.text.match(/\)/g)?.length ?? 0) ||
        (/^(?:Theme:|Business Degree Requirement|General Credit Transfer Coursework)/i.test(
          prior.text,
        ) &&
          !/\((?:Courses|Milestones):/.test(prior.text) &&
          /^[a-z]|^(?:Additional Evaluation|Taken at OSU)/.test(text)))
    ) {
      prior.text += " " + text;
      if (term > 0)
        tail = cells!
          .slice(term)
          .map((c) => c.text)
          .join(" ");
      continue;
    }
    flush();
    result.push({ ...row, text });
    if (term > 0)
      tail = cells!
        .slice(term)
        .map((c) => c.text)
        .join(" ");
  }
  flush();
  return result;
}
