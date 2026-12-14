import { z } from "zod";
import type { PoolClient } from "pg";
import { getDatabasePool } from "../db.ts";
import { userDataTable as table } from "../user-data/namespace.ts";
import type { Topic } from "./model.ts";

// Context is opt-in. Never infer it from a viewer's search, history or plan.
// This is called only after target authorization, never for count previews.
export async function discussionTerms(
  target: Topic,
  client: Pick<PoolClient, "query">,
): Promise<string[]> {
  if (target.kind === "section") return [];
  const course = target.kind === "course";
  const result = await client.query<{ term_code: string }>(
    `SELECT DISTINCT a.term_code FROM osu_catalog.term_archives a
      WHERE a.term_code ~ '^1[0-9]{2}[248]$'
      ${
        course
          ? `AND EXISTS (SELECT 1 FROM osu_catalog.course_snapshots c
        WHERE c.last_seen_run=a.run_id AND c.term_code=a.term_code
        AND c.subject=$1 AND c.catalog_number=$2 AND c.campus_code=$3)`
          : ""
      }
      ORDER BY a.term_code DESC`,
    course ? target.id.split(":") : [],
  );
  return result.rows.map((row) => row.term_code);
}

// A target key identifies one source. An official profile and an RMP page never
// inherit each other's comments, including when their display names match.
export async function canReadCommunityTarget(
  { kind, id }: { kind: string; id: string },
  _accountId: string | null,
  client?: Pick<PoolClient, "query">,
): Promise<boolean> {
  const exists = async (sql: string, args: string[]) =>
    !!(await (client ?? getDatabasePool()).query(sql, args)).rows.length;
  if (kind === "list" || kind === "list-item") {
    const keys = id.split(":");
    if (
      keys.length !== (kind === "list" ? 1 : 2) ||
      keys.some((k) => !z.uuid().safeParse(k).success || k !== k.toLowerCase())
    )
      return false;
    return exists(
      `SELECT 1 FROM ${table("course_list")} l WHERE l.visibility='public' AND l.id=$1
    ${kind === "list" ? "" : `AND EXISTS(SELECT 1 FROM ${table("list_entry")} e WHERE e.snapshot=l.head AND e.item_id=$2)`}
    ${client ? "FOR SHARE OF l" : ""}`,
      keys,
    );
  }
  if (kind === "rmp-profile" || kind === "rmp-review") {
    if (!/^[1-9]\d{0,17}$/.test(id)) return false;
    return exists(
      kind === "rmp-profile"
        ? "SELECT 1 FROM osu_rmp.professor WHERE legacy_id=$1"
        : "SELECT 1 FROM osu_rmp.review WHERE legacy_id=$1",
      [id],
    );
  }
  if (kind === "instructor") {
    if (!/^[a-z][a-z0-9_-]*\.\d+$/.test(id)) return false;
    return exists(
      "SELECT 1 FROM osu_eval.instructor WHERE name_dot_number=$1 UNION ALL SELECT 1 FROM osu_rmp.instructor_identity WHERE name_dot_number=$1 LIMIT 1",
      [id],
    );
  }
  if (kind === "course") {
    // Campus-specific teaching context, persistent across semesters.
    if (!/^[A-Z0-9 &_-]{1,24}:[A-Z0-9. -]{1,24}:[A-Z0-9]{1,12}$/.test(id))
      return false;
    return exists(
      `SELECT 1 FROM osu_catalog.term_archives a JOIN osu_catalog.course_snapshots c
   ON c.last_seen_run=a.run_id AND c.term_code=a.term_code
   WHERE c.subject=$1 AND c.catalog_number=$2 AND c.campus_code=$3 LIMIT 1`,
      id.split(":"),
    );
  }
  if (kind === "section") {
    if (!/^\d{4}:\d{1,10}$/.test(id)) return false;
    return exists(
      `SELECT 1 FROM osu_catalog.term_archives a JOIN osu_catalog.section_snapshots s
   ON s.last_seen_run=a.run_id AND s.term_code=a.term_code
   WHERE s.term_code=$1 AND s.class_number=$2 LIMIT 1`,
      id.split(":"),
    );
  }
  return false;
}
