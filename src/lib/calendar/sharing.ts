import { calendarView, visibleCalendar } from "./publication-update.ts";
import {
  requireRecorder,
  type PublicationRecorder,
} from "../user-data/publication.ts";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getDatabasePool } from "../db.ts";
import { userDataTable as table } from "../user-data/namespace.ts";
import { privateDigest, checkBudget } from "../user-data/rate-limit.ts";
import { UserDataError } from "../user-data/http.ts";
import {
  calendarSchema,
  officialCalendarPresentationSchema,
  DEFAULT_OFFICIAL_CALENDAR_PRESENTATION,
} from "./model.ts";
import { planningTable } from "../planning/namespace.ts";
import {
  academicDaySchema,
  isOfficialCalendar,
  selectionIncludesAcademic,
} from "./academic.ts";
import { refreshStoredFeeds } from "./refresh.ts";
import { planSchema } from "../planning/model.ts";
import {
  publicTimetable,
  registeredCourses,
  resolveTimetable,
  semesterPattern,
  timetableCalendar,
  type TimetableLookup,
} from "./timetable.ts";
const calendarInput = z.strictObject({
  calendarIds: z.array(z.string().min(1).max(100)).min(1).max(30),
  categories: z
    .array(z.enum(["class", "assignment", "exam", "holiday", "event"]))
    .min(1)
    .max(5),
  nickname: z.string().trim().max(80).default(""),
  expiresIn: z
    .union([
      z.literal(0),
      z.literal(86400),
      z.literal(604800),
      z.literal(2592000),
    ])
    .default(604800),
});
const timetableInput = z.strictObject({
  timetableTerm: z.string().regex(semesterPattern),
  planningVersion: z.int().nonnegative(),
  includeLocations: z.boolean().default(false),
  expiresIn: calendarInput.shape.expiresIn,
});
export const calendarLinkInput = z.union([calendarInput, timetableInput]);
type LinkRow = {
  id: string;
  owner_id: string;
  seed: string;
  calendar_ids: string[];
  categories: string[];
  author: {
    nickname?: string;
    timetableTerm?: string;
    includeLocations?: boolean;
  };
  expires_at: string | null;
};
const token = (row: LinkRow) =>
  Buffer.from(
    privateDigest(`${row.id}:${row.owner_id}:${row.seed}`, "calendar-link"),
    "hex",
  ).toString("base64url");
const intentProof = (row: LinkRow) =>
  privateDigest(row.id + ":" + row.seed, "calendar-intent");
export async function calendarLinks(
  owner: string,
  scope: "calendar" | "timetable" = "calendar",
) {
  const result = await getDatabasePool().query(
    `SELECT * FROM ${table("calendar_link")} WHERE owner_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC`,
    [owner],
  );
  return result.rows
    .filter(
      (row: LinkRow) => !!row.author.timetableTerm === (scope === "timetable"),
    )
    .map((row: LinkRow) => ({
      id: row.id,
      calendarIds: row.calendar_ids,
      categories: row.categories,
      author: row.author,
      expiresAt: row.expires_at,
      token: token(row),
      intentProof: intentProof(row),
    }));
}
export async function publishCalendar(
  owner: string,
  input: z.infer<typeof calendarLinkInput>,
  audit: PublicationRecorder = requireRecorder,
) {
  await checkBudget("calendar-publish", owner, 3600, 30);
  const timetable = "timetableTerm" in input;
  // A timetable grant contains no private calendar id, even on older readers.
  const ids = timetable ? [] : [...new Set(input.calendarIds)].sort();
  const privateIds = ids.filter((id) => !isOfficialCalendar(id));
  const key = privateDigest(
    timetable ? "timetable:" + input.timetableTerm : JSON.stringify(ids),
    "calendar-selection",
  );
  const db = await getDatabasePool().connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      "calendar-publish:" + owner,
    ]);
    if (timetable) {
      const {
        rows: [snapshot],
      } = await db.query(
        `SELECT plan FROM ${table("planning_backup")} WHERE account_id=$1 AND version=$2`,
        [owner, input.planningVersion],
      );
      const seats =
        snapshot?.plan &&
        registeredCourses(planSchema.parse(snapshot.plan), input.timetableTerm);
      if (!seats?.length || seats.length > 40)
        throw new UserDataError("calendar_not_synced", 409);
    }
    if (privateIds.length) {
      const owned = await db.query(
        `SELECT id FROM ${table("calendar")} WHERE owner_id=$1 AND id=ANY($2::text[])`,
        [owner, privateIds],
      );
      if (owned.rows.length !== privateIds.length)
        throw new UserDataError("calendar_not_synced", 409);
    }
    const capacity = await db.query(
      `SELECT count(*) AS n FROM ${table("calendar_link")} WHERE owner_id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now()) AND selection_key<>$2`,
      [owner, key],
    );
    if (Number(capacity.rows[0].n) >= 50)
      throw new UserDataError("calendar_link_capacity", 409);
    const result = await db.query(
      `INSERT INTO ${table("calendar_link")}(id,owner_id,selection_key,calendar_ids,categories,author,seed,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT(owner_id,selection_key) DO UPDATE SET categories=excluded.categories,author=excluded.author,expires_at=excluded.expires_at,
        seed=CASE WHEN ${table("calendar_link")}.revoked_at IS NULL
          AND (${table("calendar_link")}.expires_at IS NULL OR ${table("calendar_link")}.expires_at>now())
          AND (${table("calendar_link")}.author->'includeLocations') IS NOT DISTINCT FROM (excluded.author->'includeLocations')
          THEN ${table("calendar_link")}.seed ELSE excluded.seed END,revoked_at=NULL RETURNING *`,
      [
        randomUUID(),
        owner,
        key,
        JSON.stringify(ids),
        JSON.stringify(timetable ? ["class"] : input.categories),
        JSON.stringify(
          timetable
            ? {
                timetableTerm: input.timetableTerm,
                includeLocations: input.includeLocations,
              }
            : input.nickname
              ? { nickname: input.nickname }
              : {},
        ),
        randomUUID(),
        input.expiresIn ? new Date(Date.now() + input.expiresIn * 1000) : null,
      ],
    );
    const row = result.rows[0] as LinkRow;
    await audit(db, "calendar.create", row.id);
    await db.query("COMMIT");
    return {
      id: row.id,
      token: token(row),
      intentProof: intentProof(row),
      expiresAt: row.expires_at,
    };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
const roster: TimetableLookup = async (input) => {
  const { getCatalogCourseMirror } = await import("../catalog/mirror.ts");
  const result = await getCatalogCourseMirror(input);
  if (!result) throw new UserDataError("unavailable", 503);
  return result.course;
};

async function readTimetable(row: LinkRow, lookup: TimetableLookup) {
  const term = row.author.timetableTerm;
  if (
    !term ||
    !semesterPattern.test(term) ||
    row.calendar_ids.length ||
    row.categories.join() !== "class"
  )
    throw new UserDataError("unavailable", 404);
  const db = getDatabasePool();
  const {
    rows: [snapshot],
  } = await db.query(
    `SELECT version,plan FROM ${table("planning_backup")} WHERE account_id=$1`,
    [row.owner_id],
  );
  if (!snapshot) throw new UserDataError("unavailable", 404);
  const { rows: academic } = await db.query(
    `SELECT data FROM ${planningTable("academic_calendar")} WHERE (data->>'noClasses')='true' OR data->>'kind' IN ('term','holiday') ORDER BY data->>'date'`,
  );
  const days = academic.map((r) => academicDaySchema.parse(r.data));
  const data = await resolveTimetable(
    snapshot.plan ? planSchema.parse(snapshot.plan) : null,
    term,
    days,
    lookup,
  );
  const timetable = publicTimetable(data, row.author.includeLocations === true);
  // A revocation, new privacy setting or synced schedule while resolving
  // sections invalidates this read. No stale grant may publish that snapshot.
  const {
    rows: [active],
  } = await db.query(
    `SELECT l.expires_at FROM ${table("calendar_link")} l JOIN ${table("planning_backup")} p ON p.account_id=l.owner_id
    WHERE l.id=$1 AND l.seed=$2 AND p.version=$3 AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>now())`,
    [row.id, row.seed, snapshot.version],
  );
  if (!active) throw new UserDataError("unavailable", 404);
  return {
    id: row.id,
    intentProof: intentProof(row),
    author: {},
    expiresAt: active.expires_at,
    timetable,
    calendars: [timetableCalendar(timetable)],
  };
}
export async function publicCalendar(
  id: string,
  provided: string,
  lookup: TimetableLookup = roster,
) {
  if (!z.uuid().safeParse(id).success || !/^[A-Za-z0-9_-]{43}$/.test(provided))
    throw new UserDataError("unavailable", 404);
  const row = (
    await getDatabasePool().query(
      `SELECT link.*, backup.plan #> '{schedule,officialCalendarPresentation}' AS presentation
       FROM ${table("calendar_link")} link
       LEFT JOIN ${table("planning_backup")} backup ON backup.account_id=link.owner_id
       WHERE link.id=$1 AND link.revoked_at IS NULL AND (link.expires_at IS NULL OR link.expires_at>now())`,
      [id],
    )
  ).rows[0] as (LinkRow & { presentation: unknown }) | undefined;
  if (!row || !timingSafeEqual(Buffer.from(token(row)), Buffer.from(provided)))
    throw new UserDataError("unavailable", 404);
  if (row.author.timetableTerm) return readTimetable(row, lookup);
  const presentation = officialCalendarPresentationSchema.parse(
    row.presentation ?? DEFAULT_OFFICIAL_CALENDAR_PRESENTATION,
  );
  const rows = row.calendar_ids.some((id) => !isOfficialCalendar(id))
    ? await getDatabasePool().query(
        `SELECT data FROM ${table("calendar")} WHERE owner_id=$1`,
        [row.owner_id],
      )
    : { rows: [] };
  const all = await refreshStoredFeeds(
    row.owner_id,
    row.calendar_ids,
    rows.rows.map((record) => calendarSchema.parse(record.data)),
  );
  const academic = selectionIncludesAcademic(all, row.calendar_ids)
    ? await getDatabasePool().query(
        `SELECT data FROM ${planningTable("academic_calendar")}`,
      )
    : { rows: [] };
  const days = academic.rows.map((record) =>
    academicDaySchema.parse(record.data),
  );
  // A remote refresh may take several seconds. Confirm the link still grants
  // this selection before returning the now-current private calendar rows.
  const active = (
    await getDatabasePool().query<Pick<LinkRow, "author" | "expires_at">>(
      `SELECT author,expires_at FROM ${table("calendar_link")} WHERE id=$1 AND seed=$2
       AND calendar_ids=$3::jsonb AND categories=$4::jsonb AND revoked_at IS NULL
       AND (expires_at IS NULL OR expires_at>now())`,
      [
        row.id,
        row.seed,
        JSON.stringify(row.calendar_ids),
        JSON.stringify(row.categories),
      ],
    )
  ).rows[0];
  if (!active) throw new UserDataError("unavailable", 404);
  const view = calendarView(all, days, presentation);
  return {
    id,
    intentProof: intentProof(row),
    author: active.author,
    expiresAt: active.expires_at,
    calendars: view.sources
      .filter((c) => row.calendar_ids.includes(c.id))
      .map((c) => visibleCalendar(view.project(c.id), row.categories)!),
  };
}
