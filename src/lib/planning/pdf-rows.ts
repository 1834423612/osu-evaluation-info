import type { PdfLine } from "./parser.ts";
import { academicTitle } from "./academic-text.ts";
import { programStage } from "./program-stage.ts";

// Several undergraduate headings have no suffix (EXPLORING, ENGREEXP)
// or use a professional code. Match the full heading, never a bare word
// or a course description. A pre-professional BME is distinct from a BME.
export function structuredProgramCode(value: string) {
  if (!value.includes(" - ")) return;
  const heading = academicTitle(value);
  if (!heading) return;
  const match =
    /^(?:ENG PW: )?[A-Za-z][A-Za-z&.,() /-]{0,79} - ((?:UGRD - )?(?:Pre Major|Undecided)|B[A-Z]{1,8}) - ([A-Z][A-Z0-9-]{1,39})(?: (?:\((?:not )?declared\)|Only available in Planned View))?$/.exec(
      heading,
    );
  if (!match) return;
  const [, credential, code] = match;
  const stage = programStage({ code });
  if (credential.startsWith("B")) {
    if (stage === "other" && /^[A-Z0-9]+-B[A-Z]{1,8}$/.test(code)) return code;
  } else if (code.endsWith("-PRE") || stage !== "other") return code;
}

export function joinsProgram(previous: PdfLine, line: PdfLine) {
  return (
    previous.page === line.page &&
    (/ -\s*$/.test(previous.text) || line.text.trimStart().startsWith("- ")) &&
    !!structuredProgramCode(previous.text + " " + line.text)
  );
}

/** Rejoin wrapped report rows, retaining table columns and their source page. */
export function reportRows(lines: PdfLine[], standard: boolean): PdfLine[] {
  const rows: PdfLine[] = [];
  const balance = (text: string) =>
    (text.match(/\(/g)?.length ?? 0) - (text.match(/\)/g)?.length ?? 0);
  for (const input of lines) {
    // Student-plan headings share a visual row with the advisor column.
    // Discard that private column before joining the academic program heading.
    const line = /^Programs:/.test(input.text.trim())
      ? {
          ...input,
          text: input.text
            .replace(/^Programs:\s*/, "")
            .split(/\s+Advisor:/i)[0],
          cells: undefined,
        }
      : input;
    const previous = rows.at(-1);
    const value = line.text.trim();
    const continuation =
      standard &&
      previous &&
      balance(previous.text) > 0 &&
      !/^[–—-]{2}|AUDIT REPORT|^Courses:|@|https?:|^Page \d|^\d+\s*\/\s*\d+/.test(
        value,
      );
    const lastCell = previous?.cells?.find((c) => /[A-Za-z]/.test(c.text));
    const firstCell = line.cells?.find((c) => /[A-Za-z]/.test(c.text));
    const sameHeading =
      previous &&
      lastCell &&
      firstCell &&
      lastCell.font === firstCell.font &&
      Math.abs(lastCell.x - firstCell.x) < 2 &&
      ((standard &&
        (lastCell.height ?? 0) >= 12 &&
        (firstCell.height ?? 0) >= 12 &&
        /^(?:General |Civic Literacy|Additional |Non-ASC|Courses |New General|Legacy General)/.test(
          previous.text,
        )) ||
        (!standard &&
          (lastCell.height ?? 0) === firstCell.height &&
          /^(?:\d+ )?Theme:/.test(previous.text) &&
          !/^Theme:/.test(value) &&
          /^[a-z]/.test(value)));
    const wrappedRule =
      standard &&
      previous &&
      previous.text.length > 90 &&
      /^[–—-]{2}/.test(previous.text) &&
      !/\((?:Courses:|through|\d)/.test(previous.text) &&
      /^[A-Za-z].*\((?:Courses:|through)/.test(value) &&
      !/^[A-Z][A-Z&]+ \d{4}/.test(value);
    const programCode =
      previous &&
      ((/ -\s*$/.test(previous.text) &&
        /^(?:(?:UGRD - )?Pre Major - )?[A-Z0-9]+-(?:BA|BS|PRE|MN|CT)$/.test(
          value,
        )) ||
        joinsProgram(previous, line));
    if (
      previous &&
      (continuation ||
        sameHeading ||
        wrappedRule ||
        programCode ||
        (/General Education Requirements.*-\s*$/.test(previous.text) &&
          /^AU20\d{2}$/.test(value)))
    ) {
      previous.text =
        (wrappedRule
          ? previous.text.replace(
              /\s+(?:Autumn|Spring|Summer)\s*['’]?\d{2,4}.*$/,
              "",
            )
          : previous.text) +
        " " +
        value;
      previous.cells = [...(previous.cells ?? []), ...(line.cells ?? [])];
    } else rows.push({ ...line, cells: line.cells?.slice() });
  }
  return rows;
}
