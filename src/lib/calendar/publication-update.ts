import type { PoolClient } from "pg";
import { isDeepStrictEqual } from "node:util";
import { planSchema, type Plan } from "../planning/model.ts";
import { timetableSelection } from "./timetable.ts";
import { planningTable } from "../planning/namespace.ts";
import { userDataTable as table } from "../user-data/namespace.ts";
import type { PublicationRecorder } from "../user-data/publication.ts";
import {
  academicForCalendar,
  academicDaySchema,
  officialCalendars,
  isOfficialCalendar,
  selectionIncludesAcademic,
  type AcademicDay,
} from "./academic.ts";
import {
  combinedEvents,
  calendarSchema,
  DEFAULT_OFFICIAL_CALENDAR_PRESENTATION,
  officialCalendarPresentationSchema,
  reachableCalendarIds,
  type UserCalendar,
  type OfficialCalendarPresentation,
} from "./model.ts";

// Public reads and the audit must agree on inherited reminders, duplicate IDs,
// category filtering and the information visible through combined calendars.
export function calendarView(
  all: UserCalendar[],
  days: AcademicDay[],
  presentation: OfficialCalendarPresentation,
) {
  const sources = [
    ...all.filter((c) => !isOfficialCalendar(c.id)),
    ...officialCalendars(days, presentation.locale, presentation),
  ];
  const feeds = sources.filter((c) => c.kind === "feed" && c.feedUrl);
  function project(id: string) {
    const c = sources.find((c) => c.id === id);
    if (!c) return;
    const events = combinedEvents(sources, c);
    const combined = [
      ...new Map(
        [...events, ...academicForCalendar(c, events, days, presentation)].map(
          (event) => [event.id, event],
        ),
      ).values(),
    ];
    return {
      id: c.id,
      title: c.title,
      description: c.description,
      icon: c.icon,
      color: c.color,
      includeAcademic: false,
      events: combined.map((event) => ({
        ...event,
        reminders: event.reminders ?? c.reminders,
      })),
    };
  }
  // A new feed can publish later without another user request. Only compare
  // the binding in memory. Never include the URL in a response or audit event.
  function bindings(id: string) {
    const ids = reachableCalendarIds(sources, [id]);
    return new Map(
      feeds.filter((c) => ids.has(c.id)).map((c) => [c.id, c.feedUrl]),
    );
  }
  return { sources, project, bindings };
}

export function visibleCalendar(
  view: ReturnType<ReturnType<typeof calendarView>["project"]>,
  categories: string[],
) {
  if (!view) return;
  return {
    ...view,
    events: view.events.filter((e) => categories.includes(e.category)),
  };
}

type ActiveLink = {
  id: string;
  calendar_ids: string[];
  categories: string[];
  timetable_term?: string;
};

export async function auditCalendarUpdates(
  db: PoolClient,
  owner: string,
  beforePresentation: unknown,
  calendars: UserCalendar[],
  afterPresentation: OfficialCalendarPresentation | undefined,
  audit: PublicationRecorder,
  afterPlan?: Plan | null,
) {
  // publishCalendar takes this lock before checking ownership or issuing a token.
  // Row locks additionally serialize revocation and expiry renewal.
  await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
    "calendar-publish:" + owner,
  ]);
  const { rows: active } = await db.query<ActiveLink>(
    `SELECT id,calendar_ids,categories,author->>'timetableTerm' AS timetable_term FROM ${table("calendar_link")}
     WHERE owner_id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())
     ORDER BY id FOR UPDATE`,
    [owner],
  );
  const timetables = active.filter((l) => l.timetable_term);
  if (timetables.length && afterPlan !== undefined) {
    const {
      rows: [row],
    } = await db.query(
      `SELECT plan FROM ${table("planning_backup")} WHERE account_id=$1`,
      [owner],
    );
    const before = row?.plan ? planSchema.parse(row.plan) : null;
    for (const target of timetables) {
      const term = target.timetable_term!;
      if (
        timetableSelection(before, term) !== timetableSelection(afterPlan, term)
      )
        await audit(db, "calendar.update", target.id);
    }
  }
  const links = active.filter((l) => !l.timetable_term);
  if (!links.length) return;
  const old = (
    await db.query(`SELECT data FROM ${table("calendar")} WHERE owner_id=$1`, [
      owner,
    ])
  ).rows.map((row) => calendarSchema.parse(row.data));
  const previous = officialCalendarPresentationSchema.parse(
    beforePresentation ?? DEFAULT_OFFICIAL_CALENDAR_PRESENTATION,
  );
  const current = afterPresentation ?? DEFAULT_OFFICIAL_CALENDAR_PRESENTATION;
  if (
    isDeepStrictEqual(current, previous) &&
    isDeepStrictEqual(
      new Map(old.map((c) => [c.id, c])),
      new Map(calendars.map((c) => [c.id, c])),
    )
  )
    return;
  const ids = [...new Set(links.flatMap((l) => l.calendar_ids))];
  const days =
    selectionIncludesAcademic(old, ids) ||
    selectionIncludesAcademic(calendars, ids)
      ? (
          await db.query(
            `SELECT data FROM ${planningTable("academic_calendar")}`,
          )
        ).rows.map((row) => academicDaySchema.parse(row.data))
      : [];
  const before = calendarView(old, days, previous),
    after = calendarView(calendars, days, current);
  const changes = new Set<string>();
  // Bound memory to one calendar's projection, even with overlapping links.
  for (const id of ids) {
    const targets = links.filter(
      (l) => !changes.has(l.id) && l.calendar_ids.includes(id),
    );
    if (!targets.length) continue;
    const left = before.project(id),
      right = after.project(id);
    const newSource = !isDeepStrictEqual(
      before.bindings(id),
      after.bindings(id),
    );
    if (!newSource && isDeepStrictEqual(left, right)) continue;
    const changed = new Map<string, boolean>();
    for (const target of targets) {
      const key = [...target.categories].sort().join(",");
      if (!changed.has(key))
        changed.set(
          key,
          newSource ||
            !isDeepStrictEqual(
              visibleCalendar(left, target.categories),
              visibleCalendar(right, target.categories),
            ),
        );
      if (changed.get(key)) changes.add(target.id);
    }
  }
  for (const id of changes) await audit(db, "calendar.update", id);
}
