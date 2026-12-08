import { matchScheduleWeek, type WeekRange } from "./schedule-weeks.ts";
export { formatScheduleLabel } from "./schedule-weeks.ts";
import { Parser } from "htmlparser2";
import type { SyllabusSection } from "./content.ts";

export type SchedulePart = { text: string; href?: string };
export type ScheduleBlock = { parts: SchedulePart[]; reading: boolean };
export type ScheduleSession = { label: string; blocks: ScheduleBlock[] };
export type SyllabusScheduleItem = {
  label: string;
  topic: string;
  topicParts?: SchedulePart[];
  weekStart: number | null;
  weekEnd: number | null;
  weekRanges: WeekRange[];
  weekQualifier?: string;
  blocks: ScheduleBlock[];
  sessions: ScheduleSession[];
};
export type SyllabusSchedule = { items: SyllabusScheduleItem[]; note: string };
const compact = (value: string) => value.replace(/\s+/g, " ").trim();
export const scheduleBlockText = (block: ScheduleBlock) =>
  compact(block.parts.map((part) => part.text).join(""));
const plainBlock = (value: string): ScheduleBlock => ({
  parts: [{ text: value }],
  reading: false,
});
const safeLink = (value: string) =>
  /^(?:https?:\/\/|mailto:)/i.test(value) ? value : undefined;

function withoutHeading(value: string, title: string) {
  const lines = value.trim().replace(/^Syllabus\s*[-–:]\s*/i, "");
  return lines.toLowerCase().startsWith(title.trim().toLowerCase())
    ? lines.slice(title.trim().length).trim()
    : lines;
}

const moduleHeading =
  /^(?:weeks?\s+\d{1,2}(?:\.\d{1,2}|[a-z](?=[:.\s])|\s*[-–—]\s*\d{1,2}\+|\/finals\s+week)|(?:modules?|units?|lessons?|sessions?|days?|class(?:es)?)\s*(?:\d{1,3}|[ivxl]+)(?:\s*(?:[-–—&]|and)\s*\d{1,3})?)(?=[:：.\s–—-]|$)/iu;

const months =
  "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
const day = "(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?";
const weekday =
  "(?:(?:Mon(?:day)?|Tue(?:s(?:day)?)?|Wed(?:nesday)?|Thu(?:rs(?:day)?)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?|[MTWRF])\\.?[, \\t]+)?";
const dateRangeEnd = `(?:\\s*[-–—]\\s*(?:${months}\\s+)?${day})?`;
const dateHeading = new RegExp(
  `^(?:week\\s+of\\s+)?${weekday}(?:${months}\\s+${day}${dateRangeEnd}(?:,?\\s+20\\d{2})?|${day}\\s+${months}(?:,?\\s+20\\d{2})?|20\\d{2}-\\d{1,2}-\\d{1,2}|(?:0?[1-9]|1[0-2])\\/${day}(?:\\/(?:20)?\\d{2})?|\\d{1,2}月\\d{1,2}日)(?=[:：., \\t–—-]|$)`,
  "iu",
);

function sliceParts(parts: SchedulePart[], start: number, end: number) {
  let cursor = 0;
  return parts.flatMap((part) => {
    const from = Math.max(0, start - cursor),
      to = Math.min(part.text.length, end - cursor);
    cursor += part.text.length;
    return to > from ? [{ ...part, text: part.text.slice(from, to) }] : [];
  });
}

function trailingWeek(block: ScheduleBlock) {
  if (block.reading) return null;
  const raw = block.parts.map((p) => p.text).join("");
  // Chapter outlines and parenthesized suffixes use the week as a separate column.
  const suffix =
    /(?:\s+\((weeks?\s+[^()]+)\)|^chapter\s+\d+\b.*?\s+(weeks?\s+\S+(?:\s*[-–—&]\s*\d+)?))\s*$/i.exec(
      raw,
    );
  if (!suffix) return null;
  const label = suffix[1] ?? suffix[2];
  const parsed = matchScheduleWeek(label);
  if (!parsed || parsed.rest) return null;
  const rest = raw.slice(0, raw.lastIndexOf(label)).replace(/[\s(]+$/, "");
  if (!rest) return null;
  return {
    label,
    rest,
    restParts: sliceParts(block.parts, 0, rest.length),
    kind: "week",
  };
}

function heading(block: ScheduleBlock, allowBare = false) {
  const value = scheduleBlockText(block);
  const week = matchScheduleWeek(value, allowBare);
  const unitMatch = moduleHeading.exec(value);
  const label = week?.label ?? (unitMatch ?? dateHeading.exec(value))?.[0];
  if (
    !label ||
    (block.reading &&
      !week &&
      !unitMatch &&
      !/^\s*[:：]/.test(value.slice(label.length)))
  )
    return null;
  const rest =
    week?.rest ??
    value
      .slice(label.length)
      .replace(/^\s*[:：.–—-]\s*/, "")
      .trim();
  const raw = block.parts.map((part) => part.text).join("");
  const start = rest ? raw.indexOf(rest, label.length) : -1;
  const restParts =
    start >= 0 ? sliceParts(block.parts, start, raw.length) : [{ text: rest }];
  return {
    label: label.trim(),
    rest,
    restParts,
    kind: week ? "week" : unitMatch ? "module" : "date",
  };
}

/** Read block boundaries and inline links once, without flattening readings into a heading. */
function readBlocks(html: string) {
  const outside: ScheduleBlock[] = [];
  const ordered: ScheduleBlock[] = [];
  const rows: { table: number; cells: ScheduleBlock[][] }[] = [];
  const tables: number[] = [];
  let nextTable = 0;
  const stack: { cells: ScheduleBlock[][]; current: ScheduleBlock[] | null }[] =
    [];
  let listDepth = 0,
    parts: SchedulePart[] = [],
    href: string | undefined;
  const destination = () =>
    stack.at(-1)?.current ?? (tables.length ? null : outside);
  function flush() {
    const target = destination();
    const normalized = parts.map((part) => ({
      ...part,
      text: part.text.replace(/\s+/g, " "),
    }));
    if (normalized.length) {
      normalized[0].text = normalized[0].text.trimStart();
      normalized[normalized.length - 1].text = normalized
        .at(-1)!
        .text.trimEnd();
    }
    if (target && normalized.some((part) => part.text.trim())) {
      const block = { parts: normalized, reading: listDepth > 0 };
      target.push(block);
      ordered.push(block);
    }
    parts = [];
  }
  const parser = new Parser(
    {
      onopentag(tag, attrs) {
        if (tag === "table") {
          flush();
          tables.push(++nextTable);
        }
        if (tag === "tr") {
          flush();
          stack.push({ cells: [], current: null });
        }
        if (tag === "td" || tag === "th") {
          flush();
          const row = stack.at(-1);
          if (row) row.current = [];
        }
        if (/^(?:p|li|h[1-6])$/.test(tag)) {
          flush();
          if (tag === "li") listDepth++;
        }
        if (tag === "br") flush();
        if (tag === "a") href = safeLink(attrs.href ?? "");
      },
      ontext(value) {
        if (!destination()) return;
        const last = parts.at(-1);
        if (last && last.href === href) last.text += value;
        else parts.push({ text: value, ...(href ? { href } : {}) });
      },
      onclosetag(tag) {
        if (tag === "a") href = undefined;
        if (/^(?:p|div|li|h[1-6])$/.test(tag)) {
          flush();
          if (tag === "li") listDepth--;
        }
        if (tag === "td" || tag === "th") {
          flush();
          const row = stack.at(-1);
          if (row?.current) {
            row.cells.push(row.current);
            row.current = null;
          }
        }
        if (tag === "tr") {
          flush();
          const row = stack.pop();
          if (row && row.cells.length >= 2)
            rows.push({ table: tables.at(-1)!, cells: row.cells });
        }
        if (tag === "table") {
          flush();
          tables.pop();
        }
      },
    },
    { decodeEntities: true },
  );
  parser.write(html);
  parser.end();
  flush();
  return { outside, ordered, rows };
}

function append(item: SyllabusScheduleItem, block: ScheduleBlock) {
  const h = heading(block);
  if (h?.kind === "date") {
    item.sessions.push({
      label: h.label,
      blocks: h.rest ? [{ parts: h.restParts, reading: false }] : [],
    });
  } else if (item.sessions.length) item.sessions.at(-1)!.blocks.push(block);
  else item.blocks.push(block);
}
function item(
  label: string,
  topic = "",
  allowBare = false,
): SyllabusScheduleItem {
  const week = matchScheduleWeek(label, allowBare);
  const ranges = week?.ranges ?? [];
  const span = ranges.length === 1 && !ranges[0].openEnded ? ranges[0] : null;
  return {
    label,
    topic,
    weekRanges: ranges,
    weekStart: span?.start ?? null,
    weekEnd: span?.end ?? null,
    ...(week?.rest ? { weekQualifier: week.rest } : {}),
    blocks: [],
    sessions: [],
  };
}

function splitInlineHeadings(block: ScheduleBlock): ScheduleBlock[] {
  if (
    block.reading ||
    !/^(?:weeks?|wk\.?|modules?|units?)\s*\d/i.test(scheduleBlockText(block))
  )
    return [block];
  const raw = block.parts.map((part) => part.text).join("");
  const pattern =
    /(?:^|[;\s]+)((?:weeks?|wk\.?|modules?|units?)\s*\d{1,2}(?:\s*[-–—~至到]\s*\d{1,2})?)(?=[:：.\s–—-]|$)/giu;
  const matches: RegExpExecArray[] = [];
  let consumed = 0;
  for (const match of raw.matchAll(pattern)) {
    const start = match.index! + match[0].indexOf(match[1]);
    if (start < consumed) continue;
    matches.push(match);
    consumed =
      start +
      (matchScheduleWeek(raw.slice(start))?.label.length ?? match[1].length);
  }
  if (matches.length < 2) return [block];
  return matches.map((match, index) => {
    const start = match.index! + match[0].indexOf(match[1]);
    const end = matches[index + 1]?.index ?? raw.length;
    const parts = sliceParts(block.parts, start, end);
    return { ...block, parts };
  });
}

/** Preserve source order, dates, ranges, readings and links. Unknown formats use the source HTML. */
export function extractSyllabusSchedule(
  section: Pick<SyllabusSection, "html" | "text" | "title">,
): SyllabusSchedule {
  const { outside, ordered, rows } = readBlocks(section.html);
  if (rows.length) {
    const weekTables = new Set<number>();
    const items = rows.flatMap(({ table, cells }) => {
      const label = compact(cells[0].map(scheduleBlockText).join(" "));
      const body = cells.slice(1).flat();
      if (
        /^(?:weeks?(?:\(s\))?|wk\.?|周次|周|week\s*\/\s*dates?)$/i.test(label)
      ) {
        weekTables.add(table);
        return [];
      }
      if (!label || !body.length || /^(?:dates?|日期)$/i.test(label)) return [];
      const result = item(label, "", weekTables.has(table));
      for (const block of body) {
        if (
          !block.reading &&
          !result.topic &&
          !result.blocks.length &&
          !result.sessions.length &&
          !heading(block)
        ) {
          result.topic = scheduleBlockText(block);
          result.topicParts = block.parts;
        } else append(result, block);
      }
      return [result];
    });
    if (items.length)
      return {
        items,
        note: withoutHeading(
          outside.map(scheduleBlockText).join("\n"),
          section.title,
        ),
      };
  }
  const blocks = (
    ordered.length
      ? ordered
      : section.text.split(/\n+/).filter(Boolean).map(plainBlock)
  ).flatMap(splitInlineHeadings);
  const allowBare = blocks.some((block) =>
    /^(?:weeks?(?:\(s\))?(?:\s*(?:number|and|[|/.–—-]+)?\s*(?:topics?|lecture(?: topics?)?|reading assignments?|date lecture(?: topic homework| assignments?)?)?)?|周次\s*主题)$/i.test(
      scheduleBlockText(block),
    ),
  );
  const items: SyllabusScheduleItem[] = [];
  const notes: string[] = [];
  const trailing = blocks.map(trailingWeek);
  const hasTrailingColumn = trailing.filter(Boolean).length >= 2;
  const headings = blocks.map(
    (block, index) =>
      heading(block, allowBare) ?? (hasTrailingColumn ? trailing[index] : null),
  );
  const hasWeeks = headings.some(
    (h) => h?.kind === "week" || h?.kind === "module",
  );
  for (const [index, block] of blocks.entries()) {
    const h = headings[index];
    if (h && (h.kind !== "date" || !hasWeeks)) {
      items.push({
        ...item(h.label, h.rest, allowBare),
        topicParts: h.restParts,
      });
    } else if (items.length) append(items.at(-1)!, block);
    else notes.push(scheduleBlockText(block));
  }
  return {
    items,
    note: items.length ? withoutHeading(notes.join("\n"), section.title) : "",
  };
}

/** Translate activities as whole sentences while keeping their original date and link structure. */
export function scheduleTranslationLines(schedule: SyllabusSchedule) {
  const lines = new Set<string>([schedule.note]);
  for (const item of schedule.items) {
    lines.add(item.topic);
    for (const block of item.blocks) lines.add(scheduleBlockText(block));
    for (const session of item.sessions) {
      for (const block of session.blocks) lines.add(scheduleBlockText(block));
    }
  }
  return [...lines].filter(
    (line) =>
      /\p{L}/u.test(line) && !/^(?:https?:\/\/|mailto:)\S+$/i.test(line.trim()),
  );
}

export function syllabusSectionBody(html: string) {
  return html.replace(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/i, "");
}
