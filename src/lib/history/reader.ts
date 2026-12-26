import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { domainSchema } from "../user-data/namespace.ts";
import { latest } from "../planning/reference-offerings.ts";
import { safeHistoryUrl } from "./source-link.ts";
import { factsSql, stockSql } from "./history-sql.ts";
import { summarizeGrades } from "./grade-summary.ts";
import { classifyHistory } from "./identity.ts";
import { reviewDisplay } from "./review.ts";
import { approvedHistorySections } from "./review-store.ts";
import type {
  GradeSummary,
  HistoryCourse,
  HistoryDetail,
  HistoryObservation,
  HistoryQuery,
  HistorySource,
  OfferingHistory,
} from "./offerings.ts";

type Fact = {
  code: string;
  term: string;
  sections: number | null;
  listed: number | null;
  pos: number | null;
  zeros: number | null;
  graded: number | null;
  inferred: boolean | null;
  grade: string[] | null;
  schedule: string[] | null;
  eari: string | null;
  basis: HistoryDetail["basis"];
  scheduled: number | null;
  places: number | null;
  total: number | null;
  original: string | null;
  locators: string[] | null;
  bins: [string[], (number | null)[]][] | null;
  enrolled_sections: number | null;
  enrollment: number | null;
  capacity: number | null;
  row_no: number | null;
  title: string | null;
  bulletin: string | null;
  title_locator: string | null;
};
type Stock = {
  code: string;
  term: string;
  kind: "catalog" | "evaluation" | "conflict";
  course_id: string | null;
  offering: string | null;
  career: string | null;
  course_career: string | null;
  cancelled: boolean;
  cancelled_grade?: boolean;
  n: number;
  disputed_key: string | null;
  evaluation_keys?: string[] | null;
};

// Reassign only the reviewed physical class. Other sections under either
// spelling retain their counts even when the two codes are fetched together.
function displayStock(
  rows: Stock[],
  codes: string[],
  approvals: Awaited<ReturnType<typeof approvedHistorySections>>,
) {
  if (!approvals.length) return rows;
  const requested = new Set(codes);
  const approved = new Set<string>();
  const sources = new Map<string, Stock>();
  const targets = new Map<string, Stock>();
  for (const row of rows) {
    if (row.kind !== "evaluation") continue;
    targets.set(row.term + "/" + row.code, row);
    for (const key of row.evaluation_keys ?? [])
      sources.set(key + "/" + row.code, row);
  }
  for (const { evaluation, code, key, term } of approvals) {
    if (approved.has(key)) continue;
    approved.add(key);
    if (evaluation === code) continue;
    const previous = sources.get(key + "/" + evaluation);
    if (previous) previous.n--;
    if (!requested.has(code)) continue;
    const id = term + "/" + code;
    const target = targets.get(id);
    if (target) target.n++;
    else {
      const created: Stock = {
        kind: "evaluation",
        term,
        code,
        n: 1,
        disputed_key: null,
        course_id: null,
        offering: null,
        career: null,
        course_career: null,
        cancelled: false,
      };
      targets.set(id, created);
      rows.push(created);
    }
  }
  return rows.filter(
    (r) =>
      !(r.disputed_key && approved.has(r.disputed_key)) &&
      (r.kind !== "evaluation" || r.n > 0),
  );
}
const letters = new Set([
  "A",
  "A-",
  "B+",
  "B",
  "B-",
  "C+",
  "C",
  "C-",
  "D+",
  "D",
  "E",
]);

function distribution(bins: Fact["bins"]) {
  if (!bins?.length) return { marks: null, lettersAE: null };
  const marks: Record<string, number | null> = Object.create(null);
  let lettersAE: number | null = null;
  for (const [labels, counts] of bins) {
    if (labels.length !== counts.length) throw Error("history_corrupt");
    for (const [i, label] of labels.entries()) {
      const n = counts[i];
      marks[label] =
        n === null ? (marks[label] ?? null) : (marks[label] ?? 0) + n;
      if (n !== null && letters.has(label)) lettersAE = (lettersAE ?? 0) + n;
    }
  }
  return { marks, lettersAE };
}

function evidence(f: Fact): HistoryObservation["evidence"] {
  const positive = !!f.eari || !!f.pos;
  if (f.graded) return positive ? "grade_and_enrolled" : "grade_observed";
  if (positive) return "enrolled";
  return f.zeros && f.zeros === f.listed ? "listed_zero" : "schedule_only";
}
function cite(
  kind: HistorySource["kind"],
  urls: string[] | null,
): HistorySource[] {
  return (urls ?? []).sort().map((u) => {
    const url = safeHistoryUrl(kind, u);
    if (!url) throw Error("history_source");
    return { kind, url };
  });
}
function project(
  f: Fact & { campus_url?: string; campus_locator?: string },
  detail: boolean,
): HistoryObservation | HistoryDetail {
  const entry: HistoryObservation = {
    term: f.term,
    inferred: !!f.inferred,
    evidence: evidence(f),
    sources: [
      ...cite("grade", f.grade),
      ...cite("schedule", f.schedule),
      ...cite("eari", f.eari ? [f.eari] : null),
    ],
  };
  if (!detail) return entry;
  if (f.bulletin) entry.sources.push(...cite("bulletin", [f.bulletin]));
  if (f.campus_url) entry.sources.push(...cite("bulletin", [f.campus_url]));
  return {
    ...entry,
    identifiedSections: f.sections ?? 0,
    gradeSections: f.graded ?? 0,
    listedSections: f.listed ?? 0,
    schedulePositive: f.pos ?? 0,
    scheduleEnrolled: f.scheduled,
    scheduleCapacity: f.places,
    eariSections: f.enrolled_sections,
    eariEnrolled: f.enrollment,
    eariCapacity: f.capacity,
    reportTerm: f.eari?.slice(-4) ?? null,
    basis: f.basis,
    reportedTotal: f.total,
    ...distribution(f.bins),
    catalogSections: 0,
    evalSections: 0,
    originalTerm: f.original,
    historyTitle: f.title,
    locators: [
      ...(f.locators ?? []),
      ...(f.title_locator ? [f.title_locator] : []),
      ...(f.campus_locator ? [f.campus_locator] : []),
      ...(f.row_no ? ["EARI #" + f.row_no] : []),
    ],
  };
}
function stockOnly(
  row: Stock,
  detail: boolean,
): HistoryObservation | HistoryDetail {
  const entry: HistoryObservation = {
    term: row.term,
    evidence: row.cancelled
      ? "cancelled"
      : row.kind === "catalog"
        ? "catalog"
        : "evaluation",
    inferred: false,
    sources: [],
  };
  return detail
    ? {
        ...entry,
        identifiedSections: 0,
        gradeSections: 0,
        listedSections: 0,
        schedulePositive: 0,
        scheduleEnrolled: null,
        scheduleCapacity: null,
        eariSections: null,
        eariEnrolled: null,
        eariCapacity: null,
        reportTerm: null,
        basis: null,
        reportedTotal: null,
        lettersAE: null,
        marks: null,
        catalogSections: 0,
        evalSections: 0,
        originalTerm: null,
        locators: [],
      }
    : entry;
}
// Copy each mutable child once. Only the finished result can be shared
// with the caller, never an object retained by the pool's projection.
function copyObservation(e: HistoryObservation): HistoryObservation {
  const sources = e.sources.map((source) => ({ ...source }));
  if ("locators" in e) {
    const detail = e as HistoryDetail;
    const copy: HistoryDetail = {
      ...detail,
      sources,
      locators: [...detail.locators],
      marks: detail.marks && { ...detail.marks },
    };
    return copy;
  }
  return { ...e, sources };
}

function copySummary(g: GradeSummary): GradeSummary {
  return {
    ...g,
    bands: { ...g.bands },
    sources: [...g.sources],
    otherLabels: [...g.otherLabels],
  };
}

function forCourse(
  q: HistoryQuery,
  code: string,
  entries: HistoryObservation[],
  stock: Stock[],
  summaries?: GradeSummary[],
): HistoryCourse {
  const identity = q.identities?.find((i) => i.code === code);
  const catalog = stock.filter((r) => r.kind === "catalog");
  const anchors = new Set(
    catalog.map((r) => JSON.stringify([r.course_id, r.offering, r.career])),
  );
  const careers = new Set(catalog.map((r) => r.career).filter(Boolean));
  const classification = classifyHistory(catalog);
  const historyScope = reviewDisplay(q) ? classification.scope : undefined;
  if (!historyScope) {
    const conflict = (
      reason: NonNullable<HistoryCourse["conflictReason"]>,
      terms: string[],
    ): HistoryCourse => ({
      code,
      identity: "conflict",
      observations: [],
      missingReason: "identity_conflict",
      conflictReason: reason,
      conflictTerms: [...new Set(terms)].sort().reverse(),
    });
    if (classification.reason)
      return conflict(classification.reason, classification.terms);
    if (q.career && careers.size && !careers.has(q.career))
      return conflict(
        "career_mismatch",
        catalog.filter((r) => r.career).map((r) => r.term),
      );
    if (identity) {
      const mismatches = catalog.filter(
        (r) =>
          r.course_id !== identity.courseId || r.offering !== identity.offering,
      );
      if (mismatches.length)
        return conflict(
          "identity_mismatch",
          mismatches.map((r) => r.term),
        );
    }
  }
  const matched =
    !!identity && !!q.career && anchors.size === 1 && careers.has(q.career);
  // Package-only codes may be inspected, but must never establish eligibility.
  if (identity && !matched)
    return {
      code,
      identity: "unknown",
      observations: [],
      missingReason: "unverified_identity",
    };
  const disputed = new Set(
    stock.filter((x) => x.kind === "conflict").map((x) => x.term),
  );
  const terms = new Map(
    entries
      .filter((e) => !identity || !disputed.has(e.term))
      .map((e) => [e.term, copyObservation(e)]),
  );
  for (const row of stock) {
    if (row.kind === "conflict" || disputed.has(row.term)) continue;
    if (identity && !row.cancelled) continue;
    const e = terms.get(row.term) ?? stockOnly(row, !!q.detail);
    if (row.cancelled) e.evidence = "cancelled";
    if (!e.sources.some((s) => s.kind === row.kind))
      e.sources.push({ kind: row.kind, url: null });
    if ("catalogSections" in e) {
      const value = e as HistoryDetail;
      if (row.kind === "catalog") value.catalogSections += row.n;
      else value.evalSections += row.n;
    }
    terms.set(row.term, e);
  }
  if (q.detail)
    for (const term of disputed) {
      const partial = terms.get(term) as HistoryDetail | undefined;
      if (partial)
        partial.conflictedSections = stock.filter(
          (x) => x.term === term && x.kind === "conflict",
        ).length;
    }
  const observations = [...terms.values()]
    .filter((r) => !q.latestBefore || r.term < q.latestBefore)
    .sort((a, b) => b.term.localeCompare(a.term));
  // Release eligibility changes with live heads, even on a projection hit.
  // Keep single-term evidence when the printed code has changed identity,
  // but do not pool grades from distinct courses or offerings.
  const series = summaries
    ?.filter(
      (g) =>
        q.latestBefore &&
        g.term < q.latestBefore &&
        !disputed.has(g.term) &&
        terms.has(g.term) &&
        terms.get(g.term)?.evidence !== "cancelled" &&
        !catalog.some((row) => row.term === g.term && row.cancelled_grade),
    )
    .sort((a, b) => b.term.localeCompare(a.term))
    .map(copySummary);
  return {
    code,
    identity: matched ? "matched" : "unknown",
    ...(historyScope && observations.length ? { historyScope } : {}),
    ...(!observations.length && disputed.size
      ? {
          conflictReason: "section_mismatch" as const,
          conflictTerms: [...disputed].sort().reverse(),
        }
      : {}),
    ...(series?.length ? { gradeSummary: series[0] } : {}),
    ...(series && series.length > 1 && anchors.size <= 1
      ? { gradeSeries: series }
      : {}),
    coverage: observations.length
      ? {
          terms: observations.length,
          first: observations.at(-1)!.term,
          last: observations[0].term,
        }
      : undefined,
    missingReason: observations.length
      ? undefined
      : disputed.size
        ? "identity_conflict"
        : "no_observations",
    observations: q.latestBefore ? observations.slice(0, 1) : observations,
  };
}

// Start one repeatable-read snapshot and check the same ACLs before every
// cache lookup. No user values are interpolated into the startup statements.
async function beginHistoryRead(client: PoolClient, schema: string) {
  const metadata = (evaluationHead: string) => `SELECT revision,
   current_user AS cache_role,
   NOT EXISTS (
     SELECT FROM (VALUES ('section'),('source'),('enrollment'),('title')) AS r(name)
     LEFT JOIN pg_catalog.pg_class c ON c.oid=('${schema}.'||r.name)::regclass
     WHERE c.relkind IS DISTINCT FROM 'r'
       OR has_table_privilege(c.oid,'SELECT') IS NOT TRUE
       OR row_security_active(c.oid) IS NOT FALSE
   ) AS cache_ok,
   has_table_privilege(to_regclass('osu_catalog.course_snapshots')::oid,'SELECT') AS verify_courses,
   EXISTS(SELECT FROM ${schema}.source,${schema}.enrollment,${schema}.title WHERE false) acl,
   (SELECT max(published_at) FROM ${schema}.batch WHERE rolled_back_at IS NULL) last,
   (SELECT row_to_json(e) FROM ${evaluationHead} e) evaluations,
   (SELECT string_agg(term_code||':'||run_id::text,',' ORDER BY term_code) FROM osu_catalog.term_archives) catalog
   FROM ${schema}.publication WHERE schema_version=1`;
  try {
    const results = await client.query(`
      BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
      SET LOCAL statement_timeout='3500ms';
      SET LOCAL lock_timeout='500ms';
      SAVEPOINT history_decisions;
      ${metadata(schema + ".evaluation_head")}`);
    if (!Array.isArray(results)) throw Error("history_snapshot_unavailable");
    return results.at(-1).rows[0];
  } catch (error) {
    // Only older loopback sandboxes may lack the marker view. Do not
    // substitute a direct table read for a revoked view or a production error.
    if (
      schema !== "osu_history_dev" ||
      (error as { code?: string }).code !== "42P01"
    )
      throw error;
    await client.query("ROLLBACK TO SAVEPOINT history_decisions");
    const probe = await client.query(`SELECT current_user='waho_local'
        AND inet_server_addr()='127.0.0.1'::inet
        AND to_regclass('osu_history_dev.evaluation_head') IS NULL AS legacy`);
    if (!probe.rows[0]?.legacy) throw error;
    const legacy = await client.query(
      metadata(`(SELECT count(*) completed_runs, max(id) newest_id,
           extract(epoch FROM max(completed_at)) last_completion
           FROM osu_eval.ingest_run WHERE status='completed')`),
    );
    return legacy.rows[0];
  }
}

// Only public package projections are cached, scoped to the database pool
// and publication. Current archive heads and active evaluations are read
// every time under the same snapshot, including on a package cache hit.
type Projection = Map<
  string,
  { entries: HistoryObservation[]; summaries?: GradeSummary[] }
>;
const cache = new WeakMap<
  Pool,
  Map<string, { data: Projection; size: number }>
>();
const maxObservations = 24000;
export async function readOfferingHistory(
  pool: Pool,
  query: HistoryQuery,
  signal?: AbortSignal,
): Promise<OfferingHistory> {
  signal?.throwIfAborted();
  const codes = [...new Set(query.codes)];
  const schema = domainSchema("history_section");
  const args = [
    codes.toSorted(),
    query.campus,
    Number(query.from ?? 1002),
    // Apply the exclusive card cutoff to the live identity and conflict
    // lookups as well as the facts, including in the cache key.
    Math.min(
      Number(query.through ?? 1998),
      query.latestBefore ? Number(query.latestBefore) - 1 : 1998,
    ),
  ];
  const client = await pool.connect();
  let inTransaction = false;
  let discard = false;
  try {
    signal?.throwIfAborted();
    inTransaction = true;
    // A column-only grant may suffice for this exact query. Let PostgreSQL
    // decide on the real SELECT, without reusing or seeding shared results.
    const { cache_role, cache_ok, ...head } = await beginHistoryRead(
      client,
      schema,
    );
    const reusable = cache_ok === true && typeof cache_role === "string";
    signal?.throwIfAborted();
    if (query.publication) {
      const expected = await latest(client);
      signal?.throwIfAborted();
      if (!expected?.complete || expected.run_id !== query.publication)
        throw Error("history_stale");
    }
    const version = createHash("sha256")
      .update(JSON.stringify(head))
      .digest("hex")
      .slice(0, 24);
    // An as-of before the complete batch or before now cannot safely replay
    // present-day publication/activation flags. Never infer historical dates.
    if (query.asOf && Date.parse(query.asOf) < Date.now()) {
      await client.query("COMMIT");
      inTransaction = false;
      signal?.throwIfAborted();
      return {
        version,
        campus: query.campus,
        courses: codes.map((code) => ({
          code,
          identity: "unknown",
          missingReason: "unknown_at_cutoff",
          observations: [],
        })),
      };
    }
    const { rows } = await client.query<Stock>(
      stockSql(
        schema,
        !!query.latestBefore,
        reviewDisplay(query) && head.verify_courses === true,
        reviewDisplay(query),
        // Indexed class probes win for small requests. Large batches
        // instead share one filtered evaluation input across both joins.
        codes.length > 8,
      ),
      args,
    );
    signal?.throwIfAborted();
    const held = rows
      .flatMap((row) => (row.disputed_key ? [row.disputed_key] : []))
      .sort();
    // Discover a stale schedule even when only the new code was requested,
    // and a stale evaluation even when only its old code was requested.
    const candidates = new Set(held);
    for (const row of rows)
      for (const k of row.evaluation_keys ?? []) candidates.add(k);
    const approved =
      candidates.size && reviewDisplay(query)
        ? await approvedHistorySections(client, [...candidates], signal)
        : [];
    signal?.throwIfAborted();
    const stock = displayStock(rows, codes, approved);
    const key = JSON.stringify([
      cache_role,
      approved,
      version,
      args,
      !!query.detail,
      !!query.latestBefore,
      query.career,
      query.asOf,
      query.publication,
      !!query.excludeInferred,
      !!query.identities,
      held,
    ]);
    const hit = reusable ? cache.get(pool)?.get(key)?.data : undefined;
    const data: Projection = hit ?? new Map();
    if (!hit) {
      const { rows } = await client.query<Fact>(
        factsSql(
          schema,
          !!query.detail,
          !!query.latestBefore,
          approved.length > 0,
        ),
        [
          ...args,
          !!query.excludeInferred,
          !!query.identities,
          held,
          ...(approved.length ? [JSON.stringify(approved)] : []),
        ],
      );
      signal?.throwIfAborted();
      for (const row of rows) {
        if (!data.has(row.code)) data.set(row.code, { entries: [] });
        const group = data.get(row.code)!;
        group.entries.push(project(row, !!query.detail));
        if (
          query.latestBefore &&
          row.bins &&
          row.total &&
          row.grade &&
          !row.inferred
        ) {
          const summary = summarizeGrades(
            row.term,
            row.grade,
            row.bins,
            row.total,
          );
          if (summary) (group.summaries ??= []).push(summary);
        }
      }
    }
    signal?.throwIfAborted();
    await client.query("COMMIT");
    inTransaction = false;
    signal?.throwIfAborted();
    if (reusable && !hit) {
      // Other requests can finish while we await facts or COMMIT. Merge into
      // the latest pool map, never a detached map from before those awaits.
      const recent =
        cache.get(pool) ??
        new Map<string, { data: Projection; size: number }>();
      let size = 0;
      for (const group of data.values()) size += group.entries.length;
      if (size <= maxObservations && !recent.has(key)) {
        let retained = 0;
        for (const item of recent.values()) retained += item.size;
        while (recent.size >= 32 || retained + size > maxObservations) {
          const first = recent.keys().next().value!;
          retained -= recent.get(first)!.size;
          recent.delete(first);
        }
        recent.set(key, { data, size });
        cache.set(pool, recent);
      }
    }
    const byCode = new Map<string, Stock[]>();
    for (const row of stock) {
      const group = byCode.get(row.code);
      if (group) group.push(row);
      else byCode.set(row.code, [row]);
    }
    return {
      version,
      campus: query.campus,
      courses: codes.map((code) =>
        forCourse(
          query,
          code,
          data.get(code)?.entries ?? [],
          byCode.get(code) ?? [],
          data.get(code)?.summaries,
        ),
      ),
    };
  } catch (err) {
    if (inTransaction)
      await client.query("ROLLBACK").catch(() => {
        discard = true;
      });
    signal?.throwIfAborted();
    throw err;
  } finally {
    client.release(discard);
  }
}
