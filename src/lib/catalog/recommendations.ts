import { offeringSQL } from "./recommendation-offerings.ts";
import { queryDatabase } from "../db.ts";
import { normalizeOfficialCourse } from "./official-client";
import {
  LIST_CATALOG_TERMS_SQL,
  FIND_CATALOG_SNAPSHOT_SQL,
} from "./snapshot-policy";
import { buildMetrics, nameDotNumberFromEmail } from "../evaluations/scoring";
import type { EvaluationAggregateRow } from "../evaluations/types";
import { rmpServingSQL } from "../rmp/admin-namespace";
import { popularFavorites, type PopularKind } from "../user-data/statistics";
import type {
  Candidate,
  Index,
  PeerRating,
  Rating,
} from "./recommendation-score";
import { favoriteSignals } from "./recommendation-score";
import type { CatalogTerm } from "./types";
import { UserDataError } from "../user-data/http";

// Same active-record and time-decay policy as the course drawer, grouped before transport.
async function official(campus: string) {
  const rows = await queryDatabase<EvaluationAggregateRow>(
    `
 SELECT subj.code AS subject,c.catalog,e.instrument,t.label AS term,t.sort_key AS term_sort_key,
 sum(e.n_responses)::int AS responses,sum(e.invited_count)::int AS invited,
 sum(e.rating*e.n_responses)::float8 AS weighted_rating_total,count(*)::int AS records
 FROM osu_eval.subject subj
 JOIN osu_eval.course c ON c.subject_id=subj.id
 JOIN osu_eval.section sec ON sec.course_id=c.id
 JOIN osu_eval.term t ON t.id=sec.term_id
 JOIN osu_eval.evaluation e ON e.section_id=sec.id
 WHERE sec.campus_code=$1 AND EXISTS(SELECT 1 FROM osu_eval.evaluation_source_state state WHERE state.evaluation_id=e.id AND state.active)
 GROUP BY subj.code,c.catalog,e.instrument,t.label,t.sort_key`,
    [campus],
  );
  const byCode = new Map<string, EvaluationAggregateRow[]>();
  for (const row of rows.rows) {
    const key = row.subject + " " + row.catalog;
    if (!byCode.has(key)) byCode.set(key, []);
    byCode.get(key)!.push(row);
  }
  const result = new Map<string, Rating>();
  for (const [key, list] of byCode) {
    const metric = buildMetrics(list)[0];
    if (!metric) continue;
    const {
      score,
      instrument,
      lastTerm,
      weightedResponseCount,
      responseCount,
      confidence,
    } = metric;
    result.set(key, {
      score,
      instrument,
      lastTerm,
      weightedResponseCount,
      responseCount,
      confidence,
    });
  }
  return result;
}
// A matching display name or course token is insufficient evidence of teaching identity.
async function reviews(campus: string) {
  const rows = await queryDatabase<PeerRating & { code: string }>(
    rmpServingSQL(`
 WITH verified AS (
 SELECT r.matched_course_key AS code, coalesce((r.helpful_rating+r.clarity_rating)/2.0,r.helpful_rating,r.clarity_rating) AS quality,r.difficulty_rating AS difficulty
 FROM osu_rmp.course_review_query r
 JOIN osu_rmp.professor p ON p.legacy_id=r.professor_id AND p.active
 WHERE r.campus_code=$1 AND r.review_date BETWEEN current_date-interval '2 years' AND current_date
 AND EXISTS(SELECT 1 FROM osu_rmp.professor_school ps JOIN osu_rmp.school s ON s.legacy_id=ps.school_id WHERE ps.professor_id=p.legacy_id AND s.campus_code=$1)
 AND EXISTS(SELECT 1 FROM osu_rmp.professor_identity_map m
 JOIN osu_rmp.instructor_identity i USING(name_dot_number)
 JOIN osu_rmp.instructor_course ic USING(name_dot_number)
 WHERE m.professor_id=p.legacy_id AND m.state='accepted' AND (m.method='manual' OR m.evidence->'campus_codes' ? $1)
 AND ic.active AND ic.campus_code=$1 AND ic.course_key=r.matched_course_key)
 )
 SELECT code,round(avg(quality)::numeric,2)::float8 AS quality,count(quality)::int AS reviews,
 round(avg(difficulty)::numeric,2)::float8 AS difficulty,count(difficulty)::int AS reports
 FROM (SELECT code,CASE WHEN quality BETWEEN 1 AND 5 THEN quality END quality,
 CASE WHEN difficulty BETWEEN 1 AND 5 THEN difficulty END difficulty FROM verified) v
 WHERE quality IS NOT NULL OR difficulty IS NOT NULL GROUP BY code`),
    [campus],
  );
  return new Map(rows.rows.map(({ code, ...rating }) => [code, rating]));
}
type Offering = {
  data: Record<string, unknown>;
  classes: string[];
  staff: { email: string; name: string; section: string }[];
};
async function offerings(run: string, term: string, campus: string) {
  return (await queryDatabase<Offering>(offeringSQL, [run, term, campus])).rows;
}

async function load(selectedTerm: string, selectedCampus: string) {
  const available = (await queryDatabase<CatalogTerm>(LIST_CATALOG_TERMS_SQL))
    .rows;
  const terms = available.filter((t) => t.sourceStatus !== "not-listed");
  const current = selectedTerm
    ? terms.find((t) => t.code === selectedTerm)
    : (terms.find((t) => t.sourceStatus === "listed") ?? terms[0]);
  if (!current)
    throw new UserDataError("term_unavailable", selectedTerm ? 400 : 503);
  const term = current.code;
  const run = (
    await queryDatabase<{ id: string; completed_at: Date }>(
      FIND_CATALOG_SNAPSHOT_SQL,
      [term, null],
    )
  ).rows[0];
  if (!run) throw new UserDataError("snapshot_unavailable", 503);
  const campuses = (
    await queryDatabase<{ code: string; name: string }>(
      `SELECT campus_code AS code,coalesce(nullif(min(data->>'campus'),''),campus_code) AS name FROM osu_catalog.course_snapshots
 WHERE last_seen_run=$1::uuid AND term_code=$2 GROUP BY campus_code ORDER BY count(*) DESC,campus_code`,
      [run.id, term],
    )
  ).rows;
  const campus = selectedCampus || campuses[0]?.code;
  if (!campus || !campuses.some((x) => x.code === campus))
    throw new UserDataError("campus_unavailable", selectedCampus ? 400 : 503);
  const [rows, ratings, peer] = await Promise.all([
    offerings(run.id, term, campus),
    official(campus).catch(() => null),
    reviews(campus).catch(() => null),
  ]);
  const subjects = new Map<string, string>();
  const candidates: Candidate[] = rows.map(({ data, classes, staff }) => {
    const {
      subject,
      subjectName,
      catalogNumber,
      title,
      courseId,
      creditsMin,
      creditsMax,
      description,
      academicCareer,
      attributes,
    } = normalizeOfficialCourse({ course: data }, term);
    subjects.set(subject, subjectName || subject);
    const teachers = (staff ?? []).flatMap(({ email, name, section }) => {
      const id = nameDotNumberFromEmail(email);
      return id && name ? [{ id, name, section }] : [];
    });
    return {
      course: {
        subject,
        catalogNumber,
        title,
        courseId,
        creditsMin,
        creditsMax,
        description,
        academicCareer,
        attributes,
      },
      count: classes.length,
      classes,
      teachers,
      rating: ratings?.get(subject + " " + catalogNumber),
      peer: peer?.get((subject + catalogNumber).replace(/[\s_-]/g, "")),
    };
  });
  return {
    terms,
    campuses,
    subjects: Array.from(subjects, ([code, title]) => ({ code, title })),
    term,
    campus,
    asOf: new Date(run.completed_at).toISOString(),
    revision: run.id,
    candidates,
    favorites: [],
    missing: [...(!ratings ? ["SSLE / SEI"] : []), ...(!peer ? ["RMP"] : [])],
  } satisfies Index;
}
const cache = new Map<string, { until: number; value: Promise<Index> }>();
export async function recommendationIndex(
  term: string,
  campus: string,
  kind: PopularKind,
): Promise<Index> {
  const key = term + ":" + campus;
  let entry = cache.get(key);
  if (!entry || entry.until < Date.now()) {
    const value = load(term, campus);
    entry = { until: Date.now() + 120000, value };
    cache.set(key, entry);
    if (cache.size > 6) cache.delete(cache.keys().next().value!);
    void value.catch(() => {
      if (cache.get(key)?.value === value) cache.delete(key);
    });
  }
  const [index, popular] = await Promise.all([
    entry.value,
    popularFavorites(kind).catch(() => null),
  ]);
  const valid = new Set<string>();
  const candidates = index.candidates.map(
    ({ classes, teachers, ...candidate }) => {
      const { subject, catalogNumber } = candidate.course;
      const id = [index.term, subject, catalogNumber, index.campus].join("-");
      if (kind === "section")
        for (const n of classes ?? []) valid.add("section:" + id + ":" + n);
      if (kind === "instructor")
        for (const t of teachers ?? []) valid.add("instructor:" + t.id);
      if (kind === "course") valid.add("course:" + id);
      return {
        ...candidate,
        ...(kind === "section" ? { classes } : {}),
        ...(kind === "instructor" ? { teachers } : {}),
      };
    },
  );
  return {
    ...index,
    candidates,
    favorites: favoriteSignals(
      popular?.items.map((item) => item.key) ?? [],
      index.term,
      valid,
    ),
  };
}
