import { newYorkDate, newYorkTime } from "./dates.ts";
import type { AcademicDay } from "./academic.ts";
import type { CatalogCourse, CatalogSection } from "../catalog/types.ts";

/** Display contracts. They describe public participation, not a student's assignments. */
export type SSLEMoment = {
  date: string;
  time: string | null;
  timeZoneLabel: string | null;
};
export type SSLEWindow = {
  id: string;
  term: string;
  session: string;
  opens: SSLEMoment;
  closes: SSLEMoment;
  sourceUrl: string;
};
export type SSLESection = {
  id: string;
  classNumber: string;
  section: string;
  component: string;
  instructors: string[];
  listed: boolean;
  activationDate: string | null;
  window: SSLEWindow | null;
  evidence: "verified" | "unmatched" | "stale";
  /** Original public comments, never interpreted as eligibility or completion. */
  rosterNotes?: string[];
  /** Preserved when co-instructors have conflicting dates. The single date stays null. */
  activationDates?: string[];
  /** Source rows can repeat; do not use this as the number of distinct sections. */
  rosterRowCount?: number;
};
export type SSLECourse = {
  id: string;
  termCode: string;
  termLabel: string;
  subject: string;
  catalogNumber: string;
  title: string;
  campusCode: string;
  campusLabel: string;
  sections: SSLESection[];
  catalogMatched?: boolean;
};
export type SSLERosterRow = {
  campus: string;
  department: string | null;
  subject: string;
  catalogNumber: string;
  component: string;
  classNumber: string;
  firstName: string;
  lastName: string;
  activationDate: string;
  comments: string;
  accurateAsOf: string;
};
export type SSLERosterSnapshot = {
  term: string;
  sourceUrl: string;
  accurateAsOf: string;
  rows: readonly SSLERosterRow[];
  snapshotId?: string;
  revision?: string;
  publishedAt?: string;
};
export type SSLEFreshness = "current" | "stale" | "unavailable";
export type SSLECatalogSection = Pick<
  CatalogSection,
  | "id"
  | "termCode"
  | "campusCode"
  | "classNumber"
  | "section"
  | "component"
  | "session"
  | "sessionCode"
>;
export type SSLECatalogCourse = Pick<
  CatalogCourse,
  | "id"
  | "termCode"
  | "subject"
  | "catalogNumber"
  | "campusCode"
  | "campus"
  | "title"
> & { sections: SSLECatalogSection[] };
export type SSLEAdapterInput = {
  roster: SSLERosterSnapshot | null;
  catalog: readonly SSLECatalogCourse[];
  days: readonly AcademicDay[];
  /** Explicit host decisions. Never infer a successful refresh from render time. */
  rosterFreshness: SSLEFreshness;
  calendarFreshness: SSLEFreshness;
  locale?: "en" | "zh";
  campusLabels?: Readonly<Record<string, string>>;
  /** Verified mappings keyed by `${termCode}|${sessionCode}`; no guessed numeric codes. */
  sessionCodeMap?: Readonly<Record<string, string>>;
};

const ssleClean = (value: string) => value.trim().replace(/\s+/g, " ");
const ssleFold = (value: string) => ssleClean(value).toUpperCase();
const ssleUnique = (values: readonly string[]) => [
  ...new Set(values.filter(Boolean)),
];
const ssleValidDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
  new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;

/** Catalog facet codes and descriptions verified in src/lib/search/filters.ts. */
const SSLE_COMPONENT_LABELS: Readonly<Record<string, string>> = {
  LEC: "Lecture",
  LAB: "Laboratory",
  REC: "Recitation",
  SEM: "Seminar",
  IND: "Independent Study",
  FLD: "Field Experience",
  CLN: "Clinical",
  WRK: "Workshop",
  STD: "Studio",
  PRACT: "Practicum",
};
function ssleComponent(value: string) {
  const upper = ssleFold(value);
  return (
    Object.entries(SSLE_COMPONENT_LABELS).find(
      ([code, label]) => upper === code || upper === ssleFold(label),
    )?.[0] ?? upper
  );
}
function ssleComponentLabel(value: string) {
  return SSLE_COMPONENT_LABELS[ssleComponent(value)] ?? ssleClean(value);
}
export function getSSLECatalogTermCode(term: string): string | null {
  const match = /^(Spring|Summer|Autumn) (20\d{2})$/.exec(ssleClean(term));
  if (!match) return null;
  const season = { Spring: 2, Summer: 4, Autumn: 8 }[
    match[1] as "Spring" | "Summer" | "Autumn"
  ];
  return String((Number(match[2]) - 1900) * 10 + season);
}
function ssleCourseJoinKey(
  termCode: string,
  campus: string,
  subject: string,
  number: string,
) {
  // Do not strip decimals, leading zeros, H/E suffixes, or rename departments.
  return JSON.stringify([
    termCode,
    ssleFold(campus),
    ssleFold(subject),
    ssleFold(number),
  ]);
}
function ssleMomentKey(moment: SSLEMoment) {
  return JSON.stringify([
    moment.date,
    moment.time,
    moment.timeZoneLabel?.toUpperCase() ?? null,
  ]);
}
function ssleWindowBoundsKey(window: SSLEWindow) {
  return ssleMomentKey(window.opens) + "|" + ssleMomentKey(window.closes);
}
function ssleSessionKey(value: string) {
  const label = ssleClean(value).toLowerCase().replace(/[–—]/g, "-");
  if (
    /^(?:regular academic (?:term|session)|full (?:(?:autumn|spring|summer) )?term)$/.test(
      label,
    )
  )
    return "full-term";
  const match = /^(\d+)[- ]week session (\d+)$/.exec(label);
  return match ? `${match[1]}-week-session-${match[2]}` : label;
}

/**
 * Pair only the exact published term/session. Conflicting duplicates are omitted,
 * rather than selecting whichever API row happened to be last.
 */
export function buildSSLEWindows(days: readonly AcademicDay[]): SSLEWindow[] {
  type Pair = { opens: AcademicDay[]; closes: AcademicDay[] };
  const groups = new Map<string, Pair>();
  for (const day of days) {
    if (!day.ssle || day.ssle.action === "reports" || !ssleValidDate(day.date))
      continue;
    const key = JSON.stringify([day.ssle.term, day.ssle.session]);
    const pair = groups.get(key) ?? { opens: [], closes: [] };
    pair[day.ssle.action].push(day);
    groups.set(key, pair);
  }
  const moment = (day: AcademicDay): SSLEMoment => ({
    date: day.date,
    time: day.ssle!.time,
    timeZoneLabel: day.ssle!.timeZoneLabel,
  });
  const one = (items: AcademicDay[]) => {
    if (!items.length) return null;
    const signatures = new Set(
      items.map((day) =>
        JSON.stringify([ssleMomentKey(moment(day)), day.ssle!.sourceUrl]),
      ),
    );
    return signatures.size === 1 ? items[0] : null;
  };
  const result: SSLEWindow[] = [];
  for (const [key, pair] of groups) {
    const opens = one(pair.opens),
      closes = one(pair.closes);
    if (
      !opens?.ssle ||
      !closes?.ssle ||
      closes.date < opens.date ||
      opens.ssle.sourceUrl !== closes.ssle.sourceUrl
    )
      continue;
    result.push({
      id: key,
      term: opens.ssle.term,
      session: opens.ssle.session,
      opens: moment(opens),
      closes: moment(closes),
      sourceUrl: opens.ssle.sourceUrl,
    });
  }
  return result.sort(
    (a, b) =>
      a.opens.date.localeCompare(b.opens.date) || a.id.localeCompare(b.id),
  );
}

function ssleResolveWindow(
  activationDate: string,
  section: SSLECatalogSection,
  termCode: string,
  windows: readonly SSLEWindow[],
  sessionCodeMap: SSLEAdapterInput["sessionCodeMap"],
): SSLEWindow | null {
  const explicit = sessionCodeMap?.[`${termCode}|${section.sessionCode}`];
  const session = explicit ?? section.session;
  const matchingSession = session
    ? windows.filter(
        (window) => ssleSessionKey(window.session) === ssleSessionKey(session),
      )
    : [];
  // A verified session takes precedence. A disagreement must not fall through to
  // an unrelated session which happens to share the activation date.
  const knownSession =
    session &&
    (ssleSessionKey(session) === "full-term" ||
      /^\d+-week-session-\d+$/.test(ssleSessionKey(session)));
  const candidates = matchingSession.length
    ? matchingSession
    : windows.filter((window) => window.opens.date === activationDate);
  if ((explicit || knownSession) && !matchingSession.length) return null;
  if (
    !candidates.length ||
    new Set(candidates.map(ssleWindowBoundsKey)).size !== 1
  )
    return null;
  const original = candidates[0];
  if (activationDate > original.closes.date) return null;
  // An individual activation date overrides the normal session date. Its clock
  // remains unknown unless the official session opening uses that exact date.
  const opens =
    activationDate === original.opens.date
      ? original.opens
      : {
          date: activationDate,
          time: null,
          timeZoneLabel: null,
        };
  return {
    ...original,
    id: `${original.id}|activation:${activationDate}`,
    opens,
  };
}

/**
 * Public roster + existing catalog + calendar -> controlled UI data.
 * No network, database, authentication, inferred student enrollment or completion.
 * Emit roster-only courses as unmatched so an incomplete catalog cannot hide them.
 */
export function adaptSSLECourses(input: SSLEAdapterInput): SSLECourse[] {
  const { roster, catalog, days } = input;
  if (!roster) return [];
  const termCode = getSSLECatalogTermCode(roster.term);
  if (!termCode) return [];
  const windows = buildSSLEWindows(days).filter(
    (window) => window.term === roster.term,
  );
  const catalogGroups = new Map<string, SSLECatalogCourse[]>();
  for (const course of catalog) {
    if (course.termCode !== termCode) continue;
    const key = ssleCourseJoinKey(
      termCode,
      course.campusCode,
      course.subject,
      course.catalogNumber,
    );
    const group = catalogGroups.get(key) ?? [];
    if (!group.some((item) => item.id === course.id)) group.push(course);
    catalogGroups.set(key, group);
  }
  const rowGroups = new Map<string, SSLERosterRow[]>();
  for (const row of roster.rows) {
    const key = ssleCourseJoinKey(
      termCode,
      row.campus,
      row.subject,
      row.catalogNumber,
    );
    const group = rowGroups.get(key) ?? [];
    group.push(row);
    rowGroups.set(key, group);
  }
  const termLabel =
    input.locale === "en"
      ? roster.term
      : roster.term.replace(
          /^(Spring|Summer|Autumn) (\d+)$/,
          (_, season: "Spring" | "Summer" | "Autumn", year: string) =>
            `${year} ${{ Spring: "春季", Summer: "夏季", Autumn: "秋季" }[season]}`,
        );
  const stale =
    input.rosterFreshness !== "current" ||
    input.calendarFreshness !== "current";
  const courses: SSLECourse[] = [];
  for (const [courseKey, rows] of rowGroups) {
    const first = rows[0],
      matches = catalogGroups.get(courseKey) ?? [];
    const course = matches.length === 1 ? matches[0] : null;
    const bySection = new Map<string, SSLERosterRow[]>();
    for (const row of rows) {
      const key = JSON.stringify([
        row.classNumber.trim(),
        ssleComponent(row.component),
      ]);
      const group = bySection.get(key) ?? [];
      group.push(row);
      bySection.set(key, group);
    }
    const usedCatalogSections = new Set<string>();
    const sections: SSLESection[] = [];
    for (const [sectionKey, entries] of bySection) {
      const entry = entries[0];
      const candidates =
        course?.sections.filter(
          (section) =>
            section.classNumber.trim() === entry.classNumber.trim() &&
            ssleComponent(section.component) ===
              ssleComponent(entry.component) &&
            (!section.termCode || section.termCode === termCode) &&
            (!section.campusCode ||
              ssleFold(section.campusCode) === ssleFold(entry.campus)),
        ) ?? [];
      const uniqueCandidates = [
        ...new Map(candidates.map((section) => [section.id, section])).values(),
      ];
      const section =
        uniqueCandidates.length === 1 ? uniqueCandidates[0] : null;
      if (section) usedCatalogSections.add(section.id);
      const dates = ssleUnique(entries.map((row) => row.activationDate)).sort();
      const activationDate =
        dates.length === 1 && ssleValidDate(dates[0]) ? dates[0] : null;
      const sameVintage = entries.every(
        (row) => row.accurateAsOf === roster.accurateAsOf,
      );
      const window =
        section && activationDate && sameVintage
          ? ssleResolveWindow(
              activationDate,
              section,
              termCode,
              windows,
              input.sessionCodeMap,
            )
          : null;
      sections.push({
        id: section?.id ?? `roster:${courseKey}:${sectionKey}`,
        classNumber: entry.classNumber.trim(),
        section: section?.section ?? "",
        component: section?.component ?? ssleComponentLabel(entry.component),
        instructors: ssleUnique(
          entries.map((row) =>
            ssleClean([row.firstName, row.lastName].filter(Boolean).join(" ")),
          ),
        ),
        listed: true,
        activationDate,
        window,
        evidence: stale
          ? "stale"
          : section && window && sameVintage
            ? "verified"
            : "unmatched",
        rosterNotes: ssleUnique(entries.map((row) => row.comments.trim())),
        activationDates: dates,
        rosterRowCount: entries.length,
      });
    }
    // Preserve loaded sections absent from this roster snapshot. Absence is not
    // proof of non-participation; a ribbon must not imply all sections are open.
    for (const section of course?.sections ?? []) {
      if (usedCatalogSections.has(section.id)) continue;
      sections.push({
        id: section.id,
        classNumber: section.classNumber,
        section: section.section,
        component: section.component,
        instructors: [],
        listed: false,
        activationDate: null,
        window: null,
        evidence: stale ? "stale" : "unmatched",
      });
    }
    courses.push({
      id: course?.id ?? `ssle-roster:${courseKey}`,
      termCode,
      termLabel,
      subject: course?.subject ?? first.subject,
      catalogNumber: course?.catalogNumber ?? first.catalogNumber,
      title: course?.title ?? `${first.subject} ${first.catalogNumber}`,
      campusCode: course?.campusCode ?? first.campus,
      campusLabel:
        course?.campus ??
        input.campusLabels?.[ssleFold(first.campus)] ??
        first.campus,
      sections,
      catalogMatched: Boolean(course),
    });
  }
  return courses.sort(
    (a, b) =>
      a.subject.localeCompare(b.subject) ||
      a.catalogNumber.localeCompare(b.catalogNumber, "en", { numeric: true }) ||
      a.campusCode.localeCompare(b.campusCode),
  );
}

// ── Shared, fail-closed display logic ──────────────────────────────────────────
export type SSLEPhase =
  "open" | "closing" | "upcoming" | "closed" | "unknown" | "not-listed";
export type SSLESectionState = {
  phase: SSLEPhase;
  canOpen: boolean;
  startsAt: number | null;
  endsAt: number | null;
  reason: string | null;
};
export type SSLECourseState = {
  phase: SSLEPhase;
  openCount: number;
  listedCount: number;
  sectionCount: number;
  unknownCount: number;
  nearestClose: SSLEMoment | null;
  nextOpen: SSLEMoment | null;
};
export type SSLEDataStatus = "ready" | "loading" | "error" | "stale";
export type SSLEMilestone = {
  id: string;
  moment: SSLEMoment;
  kind: "opens" | "closes" | "reports";
  title: string;
  detail: string;
  sourceUrl: string;
};
export const SSLE_OFFICIAL_ENTRY = "https://my-osu.bluera.com/";
export const SSLE_ROSTER_SOURCE =
  "https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp";

/** Explicit EST and EDT retain their published fixed offsets. ET uses New York. */
export function getSSLEMomentInstant(moment: SSLEMoment): number | null {
  if (
    !ssleValidDate(moment.date) ||
    !moment.time ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(moment.time)
  )
    return null;
  const zone = moment.timeZoneLabel?.trim().toUpperCase();
  if (zone === "EST" || zone === "EASTERN STANDARD TIME")
    return Date.parse(`${moment.date}T${moment.time}:00-05:00`);
  if (zone === "EDT" || zone === "EASTERN DAYLIGHT TIME")
    return Date.parse(`${moment.date}T${moment.time}:00-04:00`);
  if (
    zone &&
    !["ET", "EASTERN", "EASTERN TIME", "AMERICA/NEW_YORK"].includes(zone)
  )
    return null;
  const [hour, minute] = moment.time.split(":").map(Number);
  const instant = Date.parse(newYorkTime(moment.date, hour * 60 + minute));
  const wall = (value: number) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(new Date(value))
        .map((part) => [part.type, part.value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  };
  const expected = `${moment.date}T${moment.time}`;
  // A skipped or repeated ET wall-clock time cannot grant a confirmed ribbon.
  if (
    wall(instant) !== expected ||
    wall(instant - 3_600_000) === expected ||
    wall(instant + 3_600_000) === expected
  )
    return null;
  return instant;
}
export function getSSLESectionState(
  section: SSLESection,
  now: Date,
): SSLESectionState {
  const unknown = (reason: string): SSLESectionState => ({
    phase: "unknown",
    canOpen: false,
    startsAt: null,
    endsAt: null,
    reason,
  });
  if (!Number.isFinite(now.getTime())) return unknown("时间待核实");
  if (section.evidence === "stale") return unknown("名单待更新");
  if (!section.listed)
    return {
      phase: "not-listed",
      canOpen: false,
      startsAt: null,
      endsAt: null,
      reason: "未在本次名单中",
    };
  const window = section.window;
  if (
    section.evidence !== "verified" ||
    !window ||
    !ssleValidDate(window.opens.date) ||
    !ssleValidDate(window.closes.date)
  )
    return unknown("开放时间待核实");
  if (window.closes.date < window.opens.date) return unknown("开放时间待核实");
  const opening = getSSLEMomentInstant(window.opens),
    closing = getSSLEMomentInstant(window.closes);
  // A supplied but invalid clock/zone is not silently treated as a date-only value.
  if (
    (window.opens.time && opening === null) ||
    (window.closes.time && closing === null)
  )
    return unknown("开放时间待核实");
  const endsAt =
    closing === null
      ? Date.parse(newYorkTime(window.closes.date, 1440))
      : closing + 60_000;
  const earliestStart =
    opening ?? Date.parse(newYorkTime(window.opens.date, 0));
  if (!Number.isFinite(endsAt) || endsAt <= earliestStart)
    return unknown("开放时间待核实");
  if (now.getTime() >= endsAt)
    return {
      phase: "closed",
      canOpen: false,
      startsAt: opening,
      endsAt,
      reason: null,
    };
  const today = newYorkDate(now);
  if (closing === null && today === window.closes.date)
    return unknown("今日截止，具体时刻待核实");
  if (opening === null && today === window.opens.date)
    return unknown("今日开放，具体时刻待核实");
  if (opening !== null ? now.getTime() < opening : today < window.opens.date)
    return {
      phase: "upcoming",
      canOpen: false,
      startsAt: opening,
      endsAt,
      reason: null,
    };
  return {
    phase:
      endsAt - now.getTime() <= DEFAULT_SSLE_POLICY.closingDays * 86_400_000
        ? "closing"
        : "open",
    canOpen: true,
    startsAt: opening,
    endsAt,
    reason: null,
  };
}
export function getSSLECourseState(
  course: SSLECourse,
  now: Date,
): SSLECourseState {
  const rows = course.sections.map((section) => ({
    section,
    state: getSSLESectionState(section, now),
  }));
  const available = rows.filter((row) => row.state.canOpen);
  const pending = rows.filter((row) => row.state.phase === "upcoming");
  const listed = rows.filter((row) => row.section.listed);
  const unknownCount = listed.filter(
    (row) => row.state.phase === "unknown",
  ).length;
  const anyUnknown = rows.some((row) => row.state.phase === "unknown");
  const nearest = [...available].sort(
    (a, b) => (a.state.endsAt ?? Infinity) - (b.state.endsAt ?? Infinity),
  )[0];
  const next = [...pending].sort((a, b) =>
    (
      a.section.window!.opens.date + (a.section.window!.opens.time ?? "")
    ).localeCompare(
      b.section.window!.opens.date + (b.section.window!.opens.time ?? ""),
    ),
  )[0];
  const phase: SSLEPhase = available.length
    ? available.some((row) => row.state.phase === "closing")
      ? "closing"
      : "open"
    : anyUnknown
      ? "unknown"
      : pending.length
        ? "upcoming"
        : listed.length
          ? "closed"
          : "not-listed";
  return {
    phase,
    openCount: available.length,
    listedCount: listed.length,
    sectionCount: rows.length,
    unknownCount,
    nearestClose: nearest?.section.window?.closes ?? null,
    nextOpen: next?.section.window?.opens ?? null,
  };
}

/** Actual, public site data publication. A fetch/check time is NOT publishedAt.
 * Store the first public timestamp for the content revision; polling must never
 * reset the 14-day ribbon. courseIds must name courses whose SSLE data changed. */
export type SSLEPublication = {
  termCode: string;
  revision: string;
  publishedAt: string;
  courseIds: readonly string[];
  coverage: "listed-courses" | "complete-term";
  sourceUrl: string;
  freshness: SSLEFreshness;
};
export type SSLECycle = {
  locale?: "en" | "zh";
  termCode: string;
  termLabel: string;
  windows: readonly SSLEWindow[];
  /** This is the official instructor/department report schedule, not a site import guarantee. */
  reportsAt: SSLEMoment | null;
  reportsSourceUrl: string | null;
};
export type SSLELifecyclePolicy = {
  preOpenDays: number;
  openingNoticeDays: number;
  closingDays: number;
  preReportDays: number;
  postReportGraceDays: number;
  updatedDays: number;
};
export const DEFAULT_SSLE_POLICY: Readonly<SSLELifecyclePolicy> = {
  preOpenDays: 3,
  openingNoticeDays: 2,
  closingDays: 3,
  preReportDays: 3,
  postReportGraceDays: 3,
  updatedDays: 14,
};
export type SSLECountdown = {
  precision: "instant" | "date" | "unknown";
  targetDate: string;
  targetAt: number | null;
  remainingMs: number | null;
  calendarDays: number | null;
  days: number | null;
  hours: number | null;
  minutes: number | null;
  seconds: number | null;
  expired: boolean;
};
export type SSLELifecyclePhase =
  | "before-open"
  | "open"
  | "closing"
  | "awaiting-release"
  | "release-soon"
  | "release-day"
  | "delayed"
  | "syncing"
  | "updated"
  | "quiet"
  | "unknown";
export type SSLELifecycleNotice = {
  sessions?: { window: SSLEWindow; phase: SSLELifecyclePhase }[];
  phase: SSLELifecyclePhase;
  visible: boolean;
  tone: "blue" | "green" | "amber" | "coral" | "neutral";
  title: string;
  description: string;
  compactLabel: string;
  target: SSLEMoment | null;
  countdown: SSLECountdown | null;
  action: "survey" | "schedule" | "ratings" | "none";
  dismissKey: string;
  updatedAt: string | null;
  expiresAt: number | null;
  publicationRevision: string | null;
  openSections: number | null;
  totalSections: number | null;
  updatedCourseCount: number | null;
};
/** Aggregate evidence only. It cannot mark individual courses as updated. */
export type SSLERelease = {
  expectedDate: string;
  firstDetectedAt: string | null;
  syncedAt: string | null;
  rowCount: number | null;
  courseCount: number | null;
};
export type SSLELifecycleInput = {
  release?: SSLERelease | null;
  cycle: SSLECycle;
  publications?: readonly SSLEPublication[];
  calendarFreshness: SSLEFreshness;
};
export const SSLE_DAY = 86_400_000;
const lifecycleValidDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date + "T00:00:00Z")) &&
  new Date(date + "T00:00:00Z").toISOString().slice(0, 10) === date;
function SSLECalendarDistance(from: string, to: string) {
  return Math.round(
    (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) /
      SSLE_DAY,
  );
}
export function SSLEPolicy(
  policy: Partial<SSLELifecyclePolicy> = {},
): SSLELifecyclePolicy {
  return Object.fromEntries(
    Object.entries(DEFAULT_SSLE_POLICY).map(([key, fallback]) => {
      const supplied = policy[key as keyof SSLELifecyclePolicy];
      return [
        key,
        typeof supplied === "number" &&
        Number.isFinite(supplied) &&
        supplied >= 0
          ? Math.min(supplied, 365)
          : fallback,
      ];
    }),
  ) as SSLELifecyclePolicy;
}
export function getSSLECountdown(
  target: SSLEMoment,
  now: Date,
  options: { closingMinuteInclusive?: boolean } = {},
): SSLECountdown {
  const unknown: SSLECountdown = {
    precision: "unknown",
    targetDate: target.date,
    targetAt: null,
    remainingMs: null,
    calendarDays: null,
    days: null,
    hours: null,
    minutes: null,
    seconds: null,
    expired: false,
  };
  if (!Number.isFinite(now.getTime()) || !lifecycleValidDate(target.date))
    return unknown;
  if (target.time == null) {
    const calendarDays = SSLECalendarDistance(newYorkDate(now), target.date);
    return {
      ...unknown,
      precision: "date",
      calendarDays,
      days: Math.max(0, calendarDays),
      expired: calendarDays < 0,
    };
  }
  const raw = getSSLEMomentInstant(target);
  if (raw === null) return unknown;
  const targetAt = raw + (options.closingMinuteInclusive ? 60_000 : 0);
  const remainingMs = Math.max(0, targetAt - now.getTime());
  const seconds = Math.ceil(remainingMs / 1000);
  return {
    precision: "instant",
    targetDate: target.date,
    targetAt,
    remainingMs,
    calendarDays: SSLECalendarDistance(newYorkDate(now), target.date),
    days: Math.floor(seconds / 86400),
    hours: Math.floor((seconds % 86400) / 3600),
    minutes: Math.floor((seconds % 3600) / 60),
    seconds: seconds % 60,
    expired: targetAt <= now.getTime(),
  };
}
function withinNotice(countdown: SSLECountdown, days: number) {
  return countdown.precision === "instant"
    ? !countdown.expired && countdown.remainingMs! <= days * SSLE_DAY
    : countdown.precision === "date"
      ? countdown.calendarDays! >= 0 && countdown.calendarDays! <= days
      : false;
}
function termShort(termCode: string) {
  if (!/^\d{4}$/.test(termCode)) return termCode;
  const year = String(1900 + Math.floor(Number(termCode) / 10)).slice(-2);
  return ({ "2": "SP", "4": "SU", "8": "AU" }[termCode.slice(-1)] ?? "") + year;
}
function dateShort(moment: SSLEMoment) {
  return `${Number(moment.date.slice(5, 7))}.${Number(moment.date.slice(8, 10))}`;
}
function emptyNotice(
  cycle: SSLECycle,
  phase: SSLELifecyclePhase = "quiet",
): SSLELifecycleNotice {
  const en = cycle.locale === "en";
  return {
    phase,
    visible: false,
    tone: "neutral",
    title:
      phase === "unknown"
        ? en
          ? "SSLE dates unverified"
          : "SSLE 日程待核实"
        : en
          ? "SSLE schedule"
          : "SSLE 日程",
    description: "",
    compactLabel: "",
    target: null,
    countdown: null,
    action: "none",
    dismissKey: `${cycle.termCode}:${phase}`,
    updatedAt: null,
    expiresAt: null,
    publicationRevision: null,
    openSections: null,
    totalSections: null,
    updatedCourseCount: null,
  };
}
function validPublication(
  publication: SSLEPublication,
  cycle: SSLECycle,
  now: Date,
) {
  if (
    publication.termCode !== cycle.termCode ||
    publication.freshness !== "current" ||
    !publication.revision.trim() ||
    !publication.courseIds.length ||
    !lifecycleValidDate(publication.publishedAt.slice(0, 10)) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      publication.publishedAt,
    )
  )
    return false;
  try {
    if (new URL(publication.sourceUrl).protocol !== "https:") return false;
  } catch {
    return false;
  }
  const publishedAt = Date.parse(publication.publishedAt);
  return Number.isFinite(publishedAt) && publishedAt <= now.getTime();
}
function latestPublication(
  input: SSLELifecycleInput,
  now: Date,
  courseId?: string,
) {
  return [...(input.publications ?? [])]
    .filter(
      (publication) =>
        validPublication(publication, input.cycle, now) &&
        (!courseId || publication.courseIds.includes(courseId)),
    )
    .sort(
      (a, b) =>
        Date.parse(b.publishedAt) - Date.parse(a.publishedAt) ||
        b.revision.localeCompare(a.revision),
    )[0];
}
function publishedNotice(
  input: SSLELifecycleInput,
  now: Date,
  policy: SSLELifecyclePolicy,
  courseId?: string,
) {
  const en = input.cycle.locale === "en";
  const publication = latestPublication(input, now, courseId);
  if (!publication) return null;
  const expiresAt =
    Date.parse(publication.publishedAt) + policy.updatedDays * SSLE_DAY;
  if (now.getTime() >= expiresAt) return null;
  const short = termShort(input.cycle.termCode);
  return {
    ...emptyNotice(input.cycle),
    phase: "updated" as const,
    visible: true,
    tone: "coral" as const,
    title: en ? `${short} SSLE ratings updated` : `${short} SSLE 评价已更新`,
    description: en
      ? "New evaluations for this term are available."
      : "本站已发布本学期的新评价数据。",
    compactLabel: en ? `${short} SSLE updated` : `${short} SSLE 已更新`,
    action: "ratings" as const,
    updatedAt: publication.publishedAt,
    expiresAt,
    publicationRevision: publication.revision,
    updatedCourseCount: new Set(publication.courseIds).size,
    dismissKey: `${input.cycle.termCode}:updated:${publication.revision}`,
  };
}
function scopedWindows(input: SSLELifecycleInput) {
  return input.cycle.windows.filter(
    (window) => getSSLECatalogTermCode(window.term) === input.cycle.termCode,
  );
}
function windowSection(window: SSLEWindow): SSLESection {
  return {
    id: window.id,
    classNumber: "",
    section: "",
    component: "",
    instructors: [],
    listed: true,
    activationDate: window.opens.date,
    window,
    evidence: "verified",
  };
}
function scheduledNotice(
  cycle: SSLECycle,
  window: SSLEWindow,
  now: Date,
  phase: "before-open" | "open" | "closing",
  visible: boolean,
): SSLELifecycleNotice {
  const en = cycle.locale === "en";
  const short = termShort(cycle.termCode),
    target = phase === "before-open" ? window.opens : window.closes;
  return {
    ...emptyNotice(cycle),
    phase,
    visible,
    tone:
      phase === "before-open"
        ? "blue"
        : phase === "closing"
          ? "amber"
          : "green",
    title:
      phase === "before-open"
        ? en
          ? `${short} SSLE opens soon`
          : `${short} SSLE 即将开放`
        : phase === "closing"
          ? en
            ? `${short} SSLE closes soon`
            : `${short} SSLE 即将截止`
          : en
            ? `${short} SSLE open`
            : `${short} SSLE 开放中`,
    description: window.session,
    compactLabel:
      phase === "before-open"
        ? en
          ? `SSLE opens ${dateShort(target)}`
          : `SSLE ${dateShort(target)} 开放`
        : phase === "closing"
          ? en
            ? "SSLE closing"
            : "SSLE 即将截止"
          : "SSLE OPEN",
    target,
    countdown: getSSLECountdown(target, now, {
      closingMinuteInclusive: phase !== "before-open",
    }),
    action: phase === "before-open" ? "schedule" : "survey",
    dismissKey: `${cycle.termCode}:${phase}:${window.id}`,
  };
}
function reportNotice(
  input: SSLELifecycleInput,
  now: Date,
  policy: SSLELifecyclePolicy,
  course = false,
): SSLELifecycleNotice {
  const en = input.cycle.locale === "en";
  const cycle = input.cycle,
    target = cycle.reportsAt,
    short = termShort(cycle.termCode);
  if (!target || !lifecycleValidDate(target.date)) return emptyNotice(cycle);
  const countdown = getSSLECountdown(target, now);
  if (countdown.precision === "unknown") return emptyNotice(cycle, "unknown");
  const dayDelta = SSLECalendarDistance(newYorkDate(now), target.date);
  const before =
    countdown.precision === "date" ? dayDelta > 0 : !countdown.expired;
  const phase = before
    ? withinNotice(countdown, policy.preReportDays)
      ? "release-soon"
      : "awaiting-release"
    : dayDelta === 0
      ? "release-day"
      : "awaiting-release";
  const visible = before
    ? course || phase === "release-soon"
    : dayDelta === 0 || (course && -dayDelta <= policy.postReportGraceDays);
  return {
    ...emptyNotice(cycle),
    phase,
    visible,
    tone: "blue",
    title: before
      ? en
        ? `${short} SSLE reports due soon`
        : `${short} SSLE 官方报告即将发布`
      : dayDelta === 0
        ? en
          ? `${short} SSLE report day`
          : `${short} SSLE 官方报告发布日`
        : en
          ? `${short} SSLE ratings pending`
          : `${short} SSLE 评价待更新`,
    description: before
      ? en
        ? `Official reports are scheduled for ${dateShort(target)}. Site ratings follow a verified publication.`
        : `官方报告计划 ${dateShort(target)} 发布；本站评价以实际更新为准。`
      : en
        ? "The official report date has arrived. New ratings have yet to be confirmed."
        : "已到官方报告安排日期，本站尚未确认新评价数据。",
    compactLabel:
      before || phase === "release-day"
        ? en
          ? `${short} · ${dateShort(target)} SSLE reports`
          : `${short} · ${dateShort(target)} SSLE 报告发布`
        : en
          ? `${short} SSLE pending`
          : `${short} SSLE 待更新`,
    target,
    countdown: before || dayDelta === 0 ? countdown : null,
    action: "schedule",
    dismissKey: `${cycle.termCode}:${phase}:${target.date}`,
  };
}
/** One sitewide announcement. Public schedule notices do not claim personal eligibility. */
export function getSSLEGlobalNotice(
  input: SSLELifecycleInput,
  now: Date,
  requestedPolicy: Partial<SSLELifecyclePolicy> = {},
): SSLELifecycleNotice {
  const notice = primaryGlobalNotice(input, now, requestedPolicy);
  if (!["before-open", "open", "closing"].includes(notice.phase)) return notice;
  const windows = scopedWindows(input);
  const primary = windows.find(
    (window) => window.session === notice.description,
  );
  if (!primary) return notice;
  const sessions = windows
    .filter(
      (window) =>
        window.opens.date <= primary.closes.date &&
        window.closes.date >= primary.opens.date,
    )
    .sort(
      (a, b) =>
        a.opens.date.localeCompare(b.opens.date) ||
        a.session.localeCompare(b.session),
    )
    .map((window) => {
      const { phase } = getSSLESectionState(windowSection(window), now);
      const label: SSLELifecyclePhase =
        phase === "upcoming"
          ? "before-open"
          : phase === "closed"
            ? "quiet"
            : phase === "not-listed"
              ? "unknown"
              : phase;
      return { window, phase: label };
    });
  return {
    ...notice,
    sessions,
    visible: notice.visible || (sessions.length > 1 && notice.phase === "open"),
    dismissKey: [
      notice.dismissKey,
      ...sessions.map(({ window, phase }) =>
        [
          window.id,
          window.opens.date,
          window.opens.time,
          window.closes.date,
          window.closes.time,
          phase,
        ].join("/"),
      ),
    ].join("|"),
  };
}

function au26ReleaseNotice(
  input: SSLELifecycleInput,
  now: Date,
  policy: SSLELifecyclePolicy,
): SSLELifecycleNotice | null {
  const { cycle, release } = input;
  if (cycle.termCode !== "1268") return null;
  const expected = release?.expectedDate ?? cycle.reportsAt?.date;
  if (!expected || !lifecycleValidDate(expected)) return null;
  const en = cycle.locale === "en";
  const base = emptyNotice(cycle);
  const detected = Date.parse(release?.firstDetectedAt ?? "");
  if (Number.isFinite(detected) && detected <= now.getTime()) {
    const synced = Date.parse(release?.syncedAt ?? "");
    const count = release?.courseCount ?? 0;
    if (
      release?.syncedAt &&
      synced >= detected &&
      synced <= now.getTime() &&
      Number.isSafeInteger(count) &&
      count > 0 &&
      (release.rowCount ?? 0) >= count
    ) {
      const expiresAt = synced + policy.updatedDays * SSLE_DAY;
      if (now.getTime() >= expiresAt) return base;
      const title = en
        ? "AU2026 course evaluations published"
        : "AU2026 教学评价已发布";
      return {
        ...base,
        phase: "updated",
        visible: true,
        tone: "green",
        title,
        compactLabel: title,
        action: "ratings",
        updatedAt: release.syncedAt,
        updatedCourseCount: count,
        expiresAt,
        publicationRevision: release.syncedAt,
        dismissKey: "1268:updated:" + release.syncedAt,
      };
    }
    const title = en
      ? "Syncing AU2026 course evaluations"
      : "AU2026 教学评价同步中";
    return {
      ...base,
      phase: "syncing",
      visible: true,
      tone: "blue",
      title,
      compactLabel: title,
      action: "schedule",
      dismissKey: "1268:syncing",
      description: en
        ? "New results are available from Ohio State. We’re collecting and checking them before publication."
        : "已检测到新评价数据，正在采集并核验完整性。核验完成后将在本站发布。",
    };
  }
  // A report date is an all-day Eastern event, not a midnight release guarantee.
  if (newYorkDate(now) <= expected) return null;
  const title = en
    ? "Awaiting AU2026 course evaluations"
    : "AU2026 教学评价等待发布";
  return {
    ...base,
    phase: "delayed",
    visible: true,
    tone: "amber",
    title,
    compactLabel: title,
    action: "schedule",
    dismissKey: "1268:delayed:" + expected,
    description: en
      ? "The expected report date has passed. Student results are still pending. We’ll keep checking and sync them when available."
      : "已超过学校预计报告发布日期，学生端评价数据尚未更新。我们正在持续关注，数据发布后将及时同步。",
  };
}

function primaryGlobalNotice(
  input: SSLELifecycleInput,
  now: Date,
  requestedPolicy: Partial<SSLELifecyclePolicy>,
): SSLELifecycleNotice {
  const policy = SSLEPolicy(requestedPolicy),
    cycle = input.cycle;
  if (!Number.isFinite(now.getTime())) return emptyNotice(cycle, "unknown");
  const windows =
    input.calendarFreshness === "current" ? scopedWindows(input) : [];
  const rows = windows.map((window) => ({
    window,
    state: getSSLESectionState(windowSection(window), now),
  }));
  const active = rows
    .filter((row) => row.state.canOpen)
    .sort((a, b) => a.state.endsAt! - b.state.endsAt!);
  if (
    active.length &&
    active[0].state.endsAt! - now.getTime() <= policy.closingDays * SSLE_DAY
  )
    return scheduledNotice(cycle, active[0].window, now, "closing", true);
  const publication = publishedNotice(input, now, policy);
  if (publication) return publication;
  if (latestPublication(input, now)) return emptyNotice(cycle);
  const releaseNotice = au26ReleaseNotice(input, now, policy);
  if (releaseNotice) return releaseNotice;
  if (input.calendarFreshness !== "current")
    return emptyNotice(cycle, "unknown");
  if (active.length) {
    const recent = active.find(
      (row) =>
        row.state.startsAt !== null &&
        now.getTime() - row.state.startsAt <=
          policy.openingNoticeDays * SSLE_DAY,
    );
    return scheduledNotice(
      cycle,
      (recent ?? active[0]).window,
      now,
      "open",
      Boolean(recent),
    );
  }
  const upcoming = rows
    .filter((row) => row.state.phase === "upcoming")
    .sort((a, b) =>
      (a.window.opens.date + (a.window.opens.time ?? "")).localeCompare(
        b.window.opens.date + (b.window.opens.time ?? ""),
      ),
    )[0];
  if (upcoming) {
    const countdown = getSSLECountdown(upcoming.window.opens, now);
    return scheduledNotice(
      cycle,
      upcoming.window,
      now,
      "before-open",
      withinNotice(countdown, policy.preOpenDays),
    );
  }
  if (rows.some((row) => row.state.phase === "unknown"))
    return emptyNotice(cycle, "unknown");
  if (rows.length && rows.every((row) => row.state.phase === "closed"))
    return reportNotice(input, now, policy);
  return emptyNotice(cycle);
}
/** Course ribbon lifecycle. Planned dates never create the `updated` phase. */
export function getSSLECourseNotice(
  course: SSLECourse,
  input: SSLELifecycleInput,
  now: Date,
  requestedPolicy: Partial<SSLELifecyclePolicy> = {},
): SSLELifecycleNotice {
  const policy = SSLEPolicy(requestedPolicy),
    cycle = input.cycle;
  if (!Number.isFinite(now.getTime()) || course.termCode !== cycle.termCode)
    return emptyNotice(cycle, "unknown");
  const publication = publishedNotice(input, now, policy, course.id);
  // Actual evaluation publication is independent of the roster's polling age.
  // It remains required that this exact course is named by current publication evidence.
  if (publication)
    return { ...publication, totalSections: course.sections.length };
  if (input.calendarFreshness !== "current")
    return emptyNotice(cycle, "unknown");
  const rows = course.sections.map((section) => ({
    section,
    state:
      section.window &&
      getSSLECatalogTermCode(section.window.term) !== cycle.termCode
        ? {
            phase: "unknown" as const,
            canOpen: false,
            startsAt: null,
            endsAt: null,
            reason: "学期不匹配",
          }
        : getSSLESectionState(section, now),
  }));
  const active = rows
    .filter((row) => row.state.canOpen)
    .sort((a, b) => a.state.endsAt! - b.state.endsAt!);
  const scope = { openSections: active.length, totalSections: rows.length };
  if (active.length)
    return {
      ...scheduledNotice(
        cycle,
        active[0].section.window!,
        now,
        active[0].state.endsAt! - now.getTime() <= policy.closingDays * SSLE_DAY
          ? "closing"
          : "open",
        true,
      ),
      ...scope,
    };
  const upcoming = rows
    .filter((row) => row.state.phase === "upcoming")
    .sort((a, b) =>
      (
        a.section.window!.opens.date + (a.section.window!.opens.time ?? "")
      ).localeCompare(
        b.section.window!.opens.date + (b.section.window!.opens.time ?? ""),
      ),
    )[0];
  if (upcoming)
    return {
      ...scheduledNotice(
        cycle,
        upcoming.section.window!,
        now,
        "before-open",
        withinNotice(
          getSSLECountdown(upcoming.section.window!.opens, now),
          policy.preOpenDays,
        ),
      ),
      ...scope,
    };
  if (latestPublication(input, now, course.id))
    return { ...emptyNotice(cycle), ...scope };
  if (rows.some((row) => row.state.phase === "unknown"))
    return { ...emptyNotice(cycle, "unknown"), ...scope };
  if (rows.some((row) => row.section.listed && row.state.phase === "closed"))
    return { ...reportNotice(input, now, policy, true), ...scope };
  return { ...emptyNotice(cycle), ...scope };
}

// ── Roster: a class is a row; co-instructors share that row ────────────────────
export type SSLEClassRow = {
  id: string;
  course: SSLECourse;
  section: SSLESection;
};
export function buildSSLEClassRows(
  courses: readonly SSLECourse[],
): SSLEClassRow[] {
  const rows = new Map<string, SSLEClassRow>();
  for (const course of courses)
    for (const section of course.sections) {
      if (!section.listed) continue;
      const id = JSON.stringify([
        course.termCode,
        course.campusCode,
        course.subject,
        course.catalogNumber,
        section.classNumber || section.id,
        section.component,
      ]);
      const existing = rows.get(id);
      if (existing) {
        const instructors = [
          ...new Set([...existing.section.instructors, ...section.instructors]),
        ];
        const old = existing.section;
        const signature = (window: SSLEWindow | null) =>
          window
            ? JSON.stringify([
                window.term,
                window.session,
                window.sourceUrl,
                window.opens,
                window.closes,
              ])
            : "unknown";
        const activationDates = [
          ...new Set(
            [
              old.activationDate,
              section.activationDate,
              ...(old.activationDates ?? []),
              ...(section.activationDates ?? []),
            ].filter((value): value is string => Boolean(value)),
          ),
        ];
        const conflict =
          signature(old.window) !== signature(section.window) ||
          activationDates.length > 1;
        const evidence: SSLESection["evidence"] =
          old.evidence === "stale" || section.evidence === "stale"
            ? "stale"
            : conflict ||
                old.evidence === "unmatched" ||
                section.evidence === "unmatched"
              ? "unmatched"
              : "verified";
        rows.set(id, {
          ...existing,
          section: {
            ...old,
            instructors,
            evidence,
            window: conflict ? null : old.window,
            activationDate:
              activationDates.length === 1 ? activationDates[0] : null,
            activationDates,
            rosterNotes: [
              ...new Set([
                ...(old.rosterNotes ?? []),
                ...(section.rosterNotes ?? []),
              ]),
            ],
            rosterRowCount:
              (old.rosterRowCount ?? 1) + (section.rosterRowCount ?? 1),
          },
        });
      } else rows.set(id, { id, course, section });
    }
  return [...rows.values()];
}
// ── Calendar file: a real download, not a fake notification subscription ───────
function SSLEICSEscape(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}
function SSLEICSUTC(value: number) {
  return new Date(value)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}
function SSLEICSFold(line: string) {
  const parts: string[] = [];
  let part = "",
    bytes = 0;
  for (const ch of line) {
    const size = new TextEncoder().encode(ch).length;
    if (bytes + size > 73) {
      parts.push(part);
      part = " ";
      bytes = 1;
    }
    part += ch;
    bytes += size;
  }
  parts.push(part);
  return parts.join("\r\n");
}
/** Official cycle dates only. Date-only report events remain all-day events. */
export function createSSLECalendarICS(cycle: SSLECycle, now: Date): string {
  const en = cycle.locale === "en";
  const events: {
    id: string;
    title: string;
    moment: SSLEMoment;
    source: string;
  }[] = [];
  for (const window of cycle.windows) {
    if (getSSLECatalogTermCode(window.term) !== cycle.termCode) continue;
    events.push({
      id: `${window.id}:opens`,
      title: en
        ? `${cycle.termLabel} SSLE opens · ${window.session}`
        : `${cycle.termLabel} SSLE 开放 · ${window.session}`,
      moment: window.opens,
      source: window.sourceUrl,
    });
    events.push({
      id: `${window.id}:closes`,
      title: en
        ? `${cycle.termLabel} SSLE closes · ${window.session}`
        : `${cycle.termLabel} SSLE 截止 · ${window.session}`,
      moment: window.closes,
      source: window.sourceUrl,
    });
  }
  if (cycle.reportsAt && cycle.reportsSourceUrl)
    events.push({
      id: `${cycle.termCode}:reports`,
      title: en
        ? `${cycle.termLabel} SSLE official reports`
        : `${cycle.termLabel} SSLE 官方报告发布`,
      moment: cycle.reportsAt,
      source: cycle.reportsSourceUrl,
    });
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//WahO//SSLE//ZH",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const event of events) {
    if (!ssleValidDate(event.moment.date)) continue;
    const instant = getSSLEMomentInstant(event.moment);
    if (event.moment.time && instant === null) continue;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${encodeURIComponent(event.id)}@ssle.waho`,
      `DTSTAMP:${SSLEICSUTC(now.getTime())}`,
      `SUMMARY:${SSLEICSEscape(event.title)}`,
    );
    if (instant === null) {
      const next = new Date(
        Date.parse(event.moment.date + "T12:00:00Z") + SSLE_DAY,
      )
        .toISOString()
        .slice(0, 10);
      lines.push(
        `DTSTART;VALUE=DATE:${event.moment.date.replace(/-/g, "")}`,
        `DTEND;VALUE=DATE:${next.replace(/-/g, "")}`,
      );
    } else
      lines.push(
        `DTSTART:${SSLEICSUTC(instant)}`,
        `DTEND:${SSLEICSUTC(instant + 60_000)}`,
      );
    lines.push(
      `DESCRIPTION:${SSLEICSEscape(event.id.endsWith(":reports") ? (en ? "Official report schedule for instructors and departments. Site ratings follow verified publication." : "官方向教师与部门提供报告的安排。本站评价数据以实际发布为准。") : en ? "Sign in to SSLE to see your available surveys." : "个人可填问卷以登录 SSLE 后显示为准。")}`,
      `URL:${SSLEICSEscape(event.source)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  return [...lines, "END:VCALENDAR"].map(SSLEICSFold).join("\r\n") + "\r\n";
}
