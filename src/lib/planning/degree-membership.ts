import type { RefRule } from "./reference-model.ts";

export const exactCode = /^[A-Z][A-Z0-9&]* \d{4}(?:\.\d{1,2})?[HES]?$/;
type Test = (code: string) => boolean;
type Selector = { matches: Test; names: Set<string>; open: boolean };
export function negativeSet(rule: RefRule) {
  return (
    rule.kind === "notcountcourseset" ||
    (rule.kind === "xfromcourseset" && rule.comparison === "exclude_matches")
  );
}

/** Interpret only catalog identities, explicit ranges and number patterns.
 * A null selector means the rule contains evidence we cannot evaluate.
 * Never drop one line of an exclusion or treat a tag as an open course list. */
export function courseSelector(
  r: RefRule,
  unresolved?: ReadonlySet<string>,
): Selector | null {
  if (r.manual || r.variable) return null;
  const negative = negativeSet(r);
  const names = new Set<string>();
  if (r.kind === "xfromdepts") {
    const subjectList = /\bfollowing subject codes:\s*([A-Z0-9&, ]+)\.?$/i.exec(
      r.wording.trim(),
    );
    if (!subjectList) return null;
    const allowed = new Set(subjectList[1].split(/,\s*/));
    if (![...allowed].every((s) => /^[A-Z][A-Z0-9&]*$/.test(s))) return null;
    return { names, open: true, matches: (c) => allowed.has(c.split(" ")[0]) };
  }
  if (r.kind !== "xfromcourseset" && r.kind !== "notcountcourseset")
    return null;
  const ranges: { subject: string; low: number; high: number }[] = [];
  const patterns: { subject: string; digits: string }[] = [];
  const lines = r.wording
    .trim()
    .split("\n")
    .slice(r.kind === "notcountcourseset" ? 0 : 1);
  let valid = false;
  for (let line of lines) {
    line = line.trim();
    if (!line) continue;
    if (
      !negative &&
      (line.endsWith("(hidden from the student unless taken)") ||
        /^[A-Z][A-Z0-9&]* \d{4}(?:\.\d{1,2})?[HES]? \(Taken (?:after|before) (?:autumn|summer|spring) \d{4}\)$/i.test(
          line,
        ))
    )
      continue;
    if (negative)
      line = line
        .replace(/^Following courses may not count:\s*/i, "")
        .replace(/^Courses within this set of courses:\s*/i, "");
    if (!line) continue;
    valid = true;
    if (/^Courses? within one of these ranges:/i.test(line)) {
      for (const part of line
        .slice(line.indexOf(":") + 1)
        .trim()
        .split(/,\s*/)) {
        const range =
          /^([A-Z][A-Z0-9&]*|\*{2,12}) (\d{4}(?:\.\d{1,2})?)~?-([A-Z][A-Z0-9&]*|\*{2,12}) (\d{4}(?:\.\d{1,2})?)~?$/.exec(
            part,
          );
        if (!range || range[1] !== range[3]) return null;
        const low = Number(range[2]),
          high = Number(range[4]) + (range[4].includes(".") ? 0 : 0.99);
        if (low > high) return null;
        ranges.push({
          subject: range[1].startsWith("*") ? "" : range[1],
          low,
          high,
        });
      }
    } else if (/^Courses? that match one of these patterns:/i.test(line)) {
      for (const part of line
        .slice(line.indexOf(":") + 1)
        .trim()
        .split(/,\s*/)) {
        if (!negative && /^[A-Z][A-Z0-9&]* [ST]~$/.test(part)) continue;
        const pattern =
          /^([A-Z][A-Z0-9&]*|\*{2,12}) ([\d*]{4}(?:\.\d{1,2})?)~$/.exec(part);
        if (!pattern) return null;
        patterns.push({
          subject: pattern[1].startsWith("*") ? "" : pattern[1],
          digits: pattern[2],
        });
      }
    } else {
      for (const part of line.split(/,\s*/)) {
        // Generic transfer markers do not select live sections.
        if (negative && /^[A-Z]+ (?:SPL|GEN|TECH|DCT)$/.test(part)) continue;
        if (!exactCode.test(part)) return null;
        if (!unresolved || unresolved.has(part)) names.add(part);
      }
    }
  }
  if (!valid) return null;
  function matches(code: string) {
    if (names.has(code)) return true;
    if ((!ranges.length && !patterns.length) || !exactCode.test(code))
      return false;
    const [subject, number] = code.split(" ");
    const numeric = number.replace(/[HES]$/, "");
    const value = Number(numeric);
    return (
      ranges.some(
        (r) =>
          (!r.subject || r.subject === subject) &&
          value >= r.low &&
          value <= r.high,
      ) ||
      patterns.some(
        (p) =>
          (!p.subject || p.subject === subject) &&
          (p.digits.length === 4 || p.digits.length === numeric.length) &&
          [...p.digits].every((ch, i) => ch === "*" || ch === numeric[i]),
      )
    );
  }
  return { matches, names, open: !!(ranges.length || patterns.length) };
}
