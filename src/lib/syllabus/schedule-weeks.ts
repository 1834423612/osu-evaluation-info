import type { Locale } from "../i18n.ts";

export type WeekRange = { start: number; end: number; openEnded?: boolean };

const cardinals =
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
const ordinals =
  "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(
    " ",
  );
const numbers = new Map<string, number>();
const romans = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
for (let n = 1; n <= 52; n++) {
  const roman =
    ["", "X", "XX", "XXX", "XL", "L"][Math.floor(n / 10)] + romans[n % 10];
  numbers.set(roman.toLowerCase(), n);
  if (n <= cardinals.length) {
    numbers.set(cardinals[n - 1], n);
    numbers.set(ordinals[n - 1], n);
  }
}
const prefix =
  /^(?:topics?\s+for\s+)?(?:weeks?(?:\(s\))?|wks?\.?|w|第)\s*[:#]?\s*/iu;
const bareMonthDate =
  /^\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
const gluedTopic = /^[A-Z][a-z]{2}/;
const ordinalFirst = new RegExp(
  "^(" + ordinals.join("|") + "|\\d{1,2}(?:st|nd|rd|th))\\s+week\\b",
  "i",
);
const numeral = /^(\d{1,2}(?:st|nd|rd|th)?|[a-z]+)(?![\da-z]|\.\d)/i;
const rangeSeparator = /^\s*(?:[-–—~至到]|(?:to|through)\b)\s*/i;
const listSeparator = /^\s*(?:,\s*(?:and\b|&)?|&|\+|\/|and\b|、|和)\s*/i;
const dateTail = /^\/\s*\d/;
const boundary = /^(?:$|[\s_,;:.：|()[\]–—~-])/;
const trimSeparator = /^[\s_:：.;,|–—-]+/;

function readNumber(value: string) {
  const ordinal = ordinalFirst.exec(value);
  const weekPrefix = prefix.exec(value);
  const token = value.slice(weekPrefix?.[0].length ?? 0);
  const glued = /^(\d{1,2})(?=[A-Z][a-z]{2})/.exec(token);
  const match = ordinal ?? numeral.exec(token) ?? glued;
  if (!match) return null;
  const n = numbers.get(match[1].toLowerCase()) ?? parseInt(match[1], 10);
  if (!(n >= 0 && n <= 52)) return null;
  const length = ordinal
    ? ordinal[0].length
    : (weekPrefix?.[0].length ?? 0) + match[0].length;
  return { n, length };
}

/** Read an explicit source week label. Bare numbers require evidence from the table or outline header. */
export function matchScheduleWeek(value: string, allowBare = false) {
  const decoration =
    /^(?:\s*[•·(]\s*|[-—]{1,}\s*(?=week))/i.exec(value)?.[0] ?? "";
  const source = value.slice(decoration.length);
  const explicit = prefix.test(source) || ordinalFirst.test(source);
  if (!explicit && (!allowBare || !/^\d/.test(source))) return null;
  // "W 8/26" is a weekday/date, including in a Week/Date column.
  if (
    /^w\s*\d{1,2}\/\d/i.test(source) ||
    (!explicit && (/^\d{1,2}\/\d/.test(source) || bareMonthDate.test(source)))
  )
    return null;
  const first = readNumber(source);
  if (!first) return null;
  let end = decoration.length + first.length;
  const ranges: WeekRange[] = [{ start: first.n, end: first.n }];
  for (;;) {
    const tail = value.slice(end);
    const range = rangeSeparator.exec(tail);
    const join = range ?? listSeparator.exec(tail);
    if (!join) break;
    const rest = tail.slice(join[0].length);
    const next = readNumber(rest);
    if (!next || dateTail.test(rest.slice(next.length))) break;
    const last = ranges[ranges.length - 1];
    if (range) {
      if (next.n < last.end || last.start !== last.end) break;
      last.end = next.n;
    } else ranges.push({ start: next.n, end: next.n });
    end += join[0].length + next.length;
  }
  if (value[end] === "+" && boundary.test(value.slice(end + 1))) {
    const last = ranges.at(-1)!;
    if (last.start !== last.end) return null; // "13–15+" has no precise end.
    last.openEnded = true;
    end++;
  }
  const closing = /^(?:\s*周)?/.exec(value.slice(end))![0];
  end += closing.length;
  if (decoration.includes("(") && value[end] === ")") end++;
  if (!boundary.test(value.slice(end)) && !gluedTopic.test(value.slice(end)))
    return null;
  return {
    label: value.slice(0, end),
    ranges,
    rest: value.slice(end).replace(trimSeparator, ""),
  };
}

export function formatScheduleLabel(
  item: { label: string; weekRanges: WeekRange[]; weekQualifier?: string },
  locale: Locale,
) {
  if (!item.weekRanges.length) return item.label;
  const only = item.weekRanges.length === 1 ? item.weekRanges[0] : null;
  if (only?.openEnded) {
    const label =
      locale === "zh"
        ? "第 " + only.start + " 周起"
        : "Weeks " + only.start + "+";
    return item.weekQualifier ? label + " " + item.weekQualifier : label;
  }
  const groups = item.weekRanges.map(({ start, end }) =>
    start === end ? String(start) : start + "–" + end,
  );
  const suffix = item.weekQualifier ? " " + item.weekQualifier : "";
  if (locale === "zh") return "第 " + groups.join("、") + " 周" + suffix;
  const plural =
    groups.length > 1 || item.weekRanges[0].start !== item.weekRanges[0].end;
  const joined =
    groups.length > 1
      ? groups.slice(0, -1).join(", ") + " and " + groups.at(-1)
      : groups[0];
  return (plural ? "Weeks " : "Week ") + joined + suffix;
}
