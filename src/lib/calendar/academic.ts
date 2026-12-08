import { reachableCalendarIds } from "./model.ts";
import { ssleInstant, ssleMetadataSchema } from "./ssle.ts";
import { z } from "zod";
import type {
  CalendarEvent,
  OfficialCalendarPresentation,
  UserCalendar,
} from "./model.ts";
import { formatAcademicDay, isAcademicHolidayName } from "./academic-label.ts";

const date = z.iso.date();
const contentSchema = z.object({
  text: z.string().trim().min(1).max(500),
  secondaryText: z.string().trim().max(1000).optional(),
  condensedText: z.string().trim().max(500).optional(),
});
export const academicDaySchema = z.object({
  id: z.string(),
  date,
  end: date,
  title: z.string().min(1).max(500),
  categories: z.array(z.string()),
  noClasses: z.boolean(),
  kind: z.enum(["holiday", "exam", "term", "deadline"]),
  content: contentSchema.optional(),
  ssle: ssleMetadataSchema.optional(),
});
export type AcademicDay = z.infer<typeof academicDaySchema>;

const registrarEntry = z.object({
  ID: z.number().int(),
  DateTime: z.string(),
  EndDateTime: z.string(),
  Title: z.string().trim().min(1),
  Type: z.array(z.string()).nullable(),
});
const contentEntry = contentSchema.extend({
  date,
  title: z.string().trim().min(1),
  secondaryText: contentSchema.shape.secondaryText.nullable(),
  condensedText: contentSchema.shape.condensedText.nullable(),
});

function entryKey(date: string, title: string) {
  return date + "|" + title.trim().replace(/\s+/g, " ").toLowerCase();
}

function classify(title: string, categories: string[]): AcademicDay["kind"] {
  // Session/campus qualifiers do not determine the event's category.
  const topic = title.split("|", 1)[0];
  if (/\bexams?\b|\bexaminations?\b/i.test(topic)) return "exam";
  if (
    /no classes|holiday|offices? closed|\bbreak\b|\brecess\b/i.test(topic) ||
    isAcademicHolidayName(topic) ||
    categories.some((category) =>
      /^holidays?(?:\s*(?:&|and)\s*office closures?)?$/i.test(category.trim()),
    )
  )
    return "holiday";
  if (
    /^(first day of classes|last day of classes|commencement|reading day|asynchronous learning and civic engagement day)\b/i.test(
      topic,
    )
  )
    return "term";
  return "deadline";
}

export function normalizeAcademicEntries(
  entries: unknown[],
  contentRows: unknown[] = [],
  ambiguousIds?: Set<string>,
): AcademicDay[] {
  const groups = new Map<string, { day: AcademicDay; dates: Set<string> }>();
  const idsByOccurrence = new Map<string, Set<string>>();
  for (const raw of entries) {
    const item = registrarEntry.parse(raw);
    const id = String(item.ID);
    const start = date.parse(item.DateTime.slice(0, 10));
    const end = item.EndDateTime.startsWith("0001")
      ? start
      : date.parse(item.EndDateTime.slice(0, 10));
    if (end < start)
      throw Error("Registrar event ends before its start: " + id);
    const categories = item.Type ?? [];
    const existing = groups.get(id);
    if (existing) {
      if (
        existing.day.title !== item.Title ||
        JSON.stringify(existing.day.categories) !== JSON.stringify(categories)
      )
        throw Error("Conflicting Registrar rows for ID " + id);
      existing.dates.add(start);
      if (start < existing.day.date) existing.day.date = start;
      if (end > existing.day.end) existing.day.end = end;
    } else {
      const day = academicDaySchema.parse({
        id,
        date: start,
        end,
        title: item.Title,
        categories,
        noClasses: /\bno classes\b/i.test(item.Title),
        kind: classify(item.Title, categories),
      });
      groups.set(id, { day, dates: new Set([start]) });
    }
    const key = entryKey(start, item.Title);
    const ids = idsByOccurrence.get(key) ?? new Set<string>();
    ids.add(id);
    idsByOccurrence.set(key, ids);
  }

  // Match only a date actually returned for this ID, including individual
  // occurrences of a range. Never join merely on a day, holiday name or category.
  const matches = new Map<string, AcademicDay["content"]>();
  // Losing the supplemental feed must not preserve an old label after a new
  // canonical ID makes the date/title key ambiguous.
  for (const ids of idsByOccurrence.values()) {
    if (ids.size > 1) for (const id of ids) matches.set(id, undefined);
  }
  for (const item of contentRows) {
    const result = contentEntry.safeParse(item);
    if (!result.success) continue;
    const { date, title, text, secondaryText, condensedText } = result.data;
    const ids = idsByOccurrence.get(entryKey(date, title));
    if (!ids) continue;
    const content = {
      text,
      ...(secondaryText && { secondaryText }),
      ...(condensedText && { condensedText }),
    };
    for (const id of ids) {
      const conflict =
        ids.size !== 1 ||
        (matches.has(id) &&
          JSON.stringify(matches.get(id)) !== JSON.stringify(content));
      matches.set(id, conflict ? undefined : content);
    }
  }

  return [...groups.values()]
    .map(({ day, dates }) => {
      // The registrar renders one DateTime per occurrence. EndDateTime on these
      // expanded rows can extend past the last displayed day (even by two days).
      if (dates.size > 1) {
        day.end = [...dates].sort().at(-1)!;
        const span =
          (Date.parse(day.end) - Date.parse(day.date)) / 86400000 + 1;
        if (span !== dates.size)
          throw Error("Discontinuous Registrar occurrences for ID " + day.id);
      }
      const content = matches.get(day.id);
      if (!content && matches.has(day.id)) ambiguousIds?.add(day.id);
      return content ? { ...day, content } : day;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function effectiveNoClasses(day: AcademicDay) {
  // Older snapshots inferred cancellation from the words "Academic Winter Recess".
  return (
    day.noClasses &&
    !(
      /^academic winter recess\b/i.test(day.title) &&
      !/\bno classes\b/i.test(day.title)
    )
  );
}

function effectiveKind(day: AcademicDay) {
  // Reclassify legacy snapshots as well as newly synchronized rows.
  return day.kind === "deadline"
    ? classify(day.title, day.categories)
    : day.kind;
}

export function isNoClassDate(date: string, days: AcademicDay[]) {
  return days.some(
    (day) => effectiveNoClasses(day) && date >= day.date && date <= day.end,
  );
}
export function academicEvents(
  days: AcademicDay[],
  includeDeadlines = false,
  options?: OfficialCalendarPresentation,
): CalendarEvent[] {
  return days
    .filter((day) => includeDeadlines || effectiveKind(day) !== "deadline")
    .map((day) => {
      const kind = effectiveKind(day);
      const instant = day.ssle ? ssleInstant({ ...day, ssle: day.ssle }) : null;
      return {
        id: "official-" + day.id,
        ...formatAcademicDay(day, options),
        start: instant ?? day.date,
        end:
          instant ??
          new Date(Date.parse(day.end + "T12:00:00Z") + 86400000)
            .toISOString()
            .slice(0, 10),
        allDay: !instant,
        noClasses: effectiveNoClasses(day),
        category:
          kind === "exam" ? "exam" : kind === "holiday" ? "holiday" : "event",
        location: "",
        url:
          day.ssle?.sourceUrl ?? "https://registrar.osu.edu/academic-calendar/",
      };
    });
}
export const OFFICIAL_CALENDAR_IDS = [
  "osu-official-academic",
  "osu-official-holidays",
  "osu-official-deadlines",
  "osu-official-ssle",
] as const;
/** Shared database sources are references, never duplicate private event copies. */
export function officialCalendars(
  days: AcademicDay[],
  locale: "en" | "zh" = "en",
  options?: OfficialCalendarPresentation,
): UserCalendar[] {
  return OFFICIAL_CALENDAR_IDS.map((id, index) => ({
    id,
    title: (locale === "zh"
      ? ["学期与考试", "假期与停课", "注册与缴费截止", "SSLE 教学评价"]
      : [
          "Terms & exams",
          "Holidays & breaks",
          "Registration deadlines",
          "SSLE surveys",
        ])[index],
    description:
      locale === "zh"
        ? "OSU University Registrar 官方校历"
        : "Official dates from OSU University Registrar",
    icon: index === 0 ? "graduation" : index === 1 ? "calendar" : "book",
    color:
      index === 0
        ? "blue"
        : index === 1
          ? "amber"
          : index === 3
            ? "rose"
            : "violet",
    kind: "official",
    sourceIds: [],
    includeAcademic: false,
    active: true,
    updatedAt: "",
    events: academicEvents(
      days.filter((day) =>
        day.ssle
          ? index === 3
          : index === 0
            ? ["term", "exam"].includes(effectiveKind(day))
            : index === 1
              ? effectiveKind(day) === "holiday"
              : index === 2 && effectiveKind(day) === "deadline",
      ),
      true,
      options ?? { mode: "original", locale },
    ),
  }));
}
export function isOfficialCalendar(id: string) {
  return (OFFICIAL_CALENDAR_IDS as readonly string[]).includes(id);
}
export function selectionIncludesAcademic(
  calendars: UserCalendar[],
  selected: string[],
) {
  return (
    calendars.some(
      (calendar) => selected.includes(calendar.id) && calendar.includeAcademic,
    ) || [...reachableCalendarIds(calendars, selected)].some(isOfficialCalendar)
  );
}
export function academicForCalendar(
  calendar: UserCalendar,
  events: CalendarEvent[],
  days: AcademicDay[],
  options?: OfficialCalendarPresentation,
) {
  if (!calendar.includeAcademic) return [];
  const from =
      calendar.range?.start ??
      events.map((event) => event.start.slice(0, 10)).sort()[0],
    to =
      calendar.range?.end ??
      events
        .map((event) => event.end.slice(0, 10))
        .sort()
        .at(-1);
  if (!from || !to) return [];
  return academicEvents(days, false, options).filter(
    (event) => event.start <= to && event.end > from,
  );
}
