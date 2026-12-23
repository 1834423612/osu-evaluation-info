import { isDeepStrictEqual } from "node:util";
import { facet, catalogError } from "./upstream.mjs";
import { preparePage } from "./rows.mjs";
import { partitionKey } from "./plan.mjs";
import { writeRecoveredRows } from "./writer.mjs";

// Some official pages use a non-unique sort. Equal total hits can mask both
// a repeated class on two pages and a missing class on another campus.
const dimensions = [
  "campus",
  "academic-career",
  "catalog-number",
  "component",
  "class-session",
];
const offering = (r) =>
  JSON.stringify([r.term_code, r.course_id, r.offering_number, r.campus_code]);
const scope = (term, subject) => JSON.stringify([term, subject.toLowerCase()]);
function conflict() {
  throw catalogError(
    "Conflicting official class identities during coverage replay.",
    "CATALOG_IDENTITY_CONFLICT",
  );
}
function invalid(message) {
  throw catalogError(message, "CATALOG_DATA_INVALID");
}

function addCount(map, key, n) {
  map.set(key, (map.get(key) ?? 0) + n);
}
function addDistribution(output, counts) {
  for (const [key, n] of counts) addCount(output, key, n);
}
function verifyCampuses(expected, actual) {
  if (expected && !isDeepStrictEqual(expected, actual))
    invalid("Official campus counts conflict with observed coverage.");
}

function inSession(row, session) {
  const code = row.data?.sessionCode;
  return (
    typeof code === "string" &&
    code.trim().toLowerCase() === session.toLowerCase()
  );
}

// OSU sometimes omits facet entries. An incomplete breakdown cannot prove
// a distribution. Once a complete one exists, later pages must agree.
export function campusEvidence(partition, data, previous) {
  const { query, expected_sections: expected } = partition;
  if (query.campus) return new Map([[query.campus.toUpperCase(), expected]]);
  const values = facet(data, "campus").filter((x) => x.count > 0);
  if (
    !values.length ||
    values.reduce((total, x) => total + x.count, 0) !== expected
  )
    return previous;
  const next = new Map(values.map((x) => [x.term.toUpperCase(), x.count]));
  if (next.size !== values.length) invalid("Ambiguous campus coverage facet.");
  verifyCampuses(previous, next);
  return next;
}

function splitScope(query, expected, data) {
  const alternatives = [];
  for (const dimension of dimensions) {
    if (Object.hasOwn(query, dimension)) continue;
    const values = facet(data, dimension).filter((x) => x.count > 0);
    if (
      values.length < 2 ||
      values.reduce((sum, x) => sum + x.count, 0) !== expected
    )
      continue;
    if (!values.every((x) => /^[\w.-]{1,40}$/.test(x.term))) continue;
    if (
      dimension === "class-session" &&
      new Set(values.map((x) => x.term.toLowerCase())).size !== values.length
    )
      continue;
    // Prefer fewer multi-page children, then fewer total requests.
    const cost = values.reduce(
      (n, x) => n + Math.ceil(x.count / 200) + (x.count > 200 ? 2 : 0),
      0,
    );
    alternatives.push({ cost, dimension, values });
  }
  const best = alternatives.sort((a, b) => a.cost - b.cost)[0];
  if (!best) return null;
  return best.values.map(({ term, count }) => ({
    query: { ...query, [best.dimension]: term },
    expected_sections: count,
  }));
}

function combine(result, rows) {
  addDistribution(result.campuses, rows.campuses);
  for (const [key, row] of rows.courses) {
    if (
      result.courses.has(key) &&
      !isDeepStrictEqual(result.courses.get(key), row)
    )
      conflict();
    result.courses.set(key, row);
  }
  for (const [key, row] of rows.sections) {
    if (result.sections.has(key))
      invalid("Duplicate class across supposedly disjoint coverage facets.");
    result.sections.set(key, row);
  }
  result.duplicates += rows.duplicates;
}
const empty = () => ({
  campuses: new Map(),
  courses: new Map(),
  sections: new Map(),
  duplicates: 0,
});

// Never mix partial rereads. A fresh pass must account for every hit and cover
// every already staged identity. The CLI provides pacing and cancellation.
export async function recoverSubject(partitions, existing, search) {
  let budget = 128;
  const staged = new Map(existing.map((row) => [row.class_number, row]));
  async function read(
    { query, expected_sections, campusEvidence: known },
    retryPages = null,
  ) {
    const partition = {
      query,
      expected_sections,
      partition_key: partitionKey(query),
    };
    const rows = empty();
    let first,
      pages = retryPages,
      hits = 0;
    for (let p = 1; p <= (pages ?? 1); p++) {
      if (--budget < 0) invalid("Coverage reread exceeded its request budget.");
      const data = await search({ ...query, p: String(p) });
      for (const key of dimensions) {
        if (!Object.hasOwn(query, key)) continue;
        const selected = facet(data, key).filter((f) => f.selected);
        if (
          selected.length !== 1 ||
          selected[0].selected !== true ||
          selected[0].term !== query[key]
        )
          invalid("Coverage facet scope changed during replay.");
        // actualCount uses the minimum across selected filters, which can
        // mask a session count that drifted above the planned bucket size.
        if (key === "class-session" && selected[0].count !== expected_sections)
          throw catalogError(
            "Official class-session count changed during replay.",
            "CATALOG_INDEX_CHANGED",
            {
              path: "filters[class-session].count",
              expected: expected_sections,
              actual: selected[0].count,
            },
          );
      }
      const page = preparePage(data, partition, p);
      known = campusEvidence(partition, data, known);
      for (const { course, sections } of data.courses) {
        for (const s of sections)
          addCount(
            rows.campuses,
            String(s.secCampus ?? course.campusCode)
              .trim()
              .toUpperCase(),
            1,
          );
      }
      if (p === 1) first = data;
      pages ??= page.totalPages;
      if (pages !== page.totalPages)
        invalid("Page count changed during replay.");
      hits += page.sectionCount;
      for (const row of page.courses) {
        const key = offering(row);
        if (
          rows.courses.has(key) &&
          !isDeepStrictEqual(rows.courses.get(key), row)
        )
          conflict();
        rows.courses.set(key, row);
      }
      for (const row of page.sections) {
        if (
          query.campus &&
          query.campus.toLowerCase() !== row.campus_code.toLowerCase()
        )
          invalid("Coverage campus scope changed during replay.");
        const session = query["class-session"];
        if (session) {
          if (!inSession(row, session))
            invalid("Coverage class-session scope changed during replay.");
          // Staged rows stay in the publication. Only missing rows are inserted.
          const prior = staged.get(row.class_number);
          if (prior && !inSession(prior, session)) conflict();
        }
        const old = rows.sections.get(row.class_number);
        if (old && !isDeepStrictEqual(old, row)) conflict();
        rows.sections.set(row.class_number, row);
      }
    }
    if (hits !== expected_sections)
      invalid("Incomplete coverage hit count during replay.");
    if (rows.sections.size === hits || pages === 1)
      verifyCampuses(known, rows.campuses);
    if (rows.sections.size === hits) return rows;
    // A static duplicate entirely within one complete response is observable.
    // A duplicate between pages could instead conceal a missing identity.
    if (pages === 1) {
      rows.duplicates = hits - rows.sections.size;
      return rows;
    }
    if (retryPages !== null)
      invalid("Unresolved page overlap without a complete disjoint facet.");
    const children = splitScope(query, expected_sections, first);
    if (!children) {
      // Tied results can move between pages. Give an unsplittable leaf one
      // clean pass from page one, carrying forward evidence but never rows.
      if (pages > budget)
        invalid("Coverage reread exceeded its request budget.");
      return read({ query, expected_sections, campusEvidence: known }, pages);
    }
    const fresh = empty();
    for (const part of children) combine(fresh, await read(part));
    verifyCampuses(known, fresh.campuses);
    return fresh;
  }
  const confirmed = empty();
  for (const partition of partitions) combine(confirmed, await read(partition));
  for (const old of existing) {
    const row = confirmed.sections.get(old.class_number);
    if (
      !row ||
      offering(old) !== offering(row) ||
      old.subject !== row.subject ||
      old.catalog_number !== row.catalog_number
    )
      conflict();
    confirmed.sections.delete(old.class_number);
  }
  const sections = [...confirmed.sections.values()];
  const keys = new Set(sections.map(offering));
  const courses = [...keys].map((key) => confirmed.courses.get(key));
  return { sections, courses, duplicates: confirmed.duplicates };
}

// Inspect persisted rows so a resumed run gets the same checks as a new one.
export async function reconcilePages(
  client,
  runId,
  plan,
  search,
  campusByPartition,
) {
  const counts = await client.query(
    `SELECT term_code,lower(subject) AS subject,campus_code,count(*)::int AS n
  FROM osu_catalog.section_snapshot_rows WHERE last_seen_run=$1 GROUP BY 1,2,3`,
    [runId],
  );
  const saved = new Map();
  for (const row of counts.rows) {
    const key = scope(row.term_code, row.subject);
    if (!saved.has(key)) saved.set(key, new Map());
    addCount(saved.get(key), row.campus_code, row.n);
  }
  const groups = new Map();
  for (const part of plan.partitions) {
    const { term, subject } = part.query,
      key = scope(term, subject);
    if (!groups.has(key))
      groups.set(key, { term, subject, expected: 0, partitions: [] });
    const group = groups.get(key);
    group.partitions.push({
      ...part,
      campusEvidence: campusByPartition.get(part.partition_key),
    });
    group.expected += part.expected_sections;
  }
  let duplicates = 0;
  for (const [key, { term, subject, expected, partitions }] of groups) {
    const observed = saved.get(key) ?? new Map();
    const n = [...observed.values()].reduce((a, b) => a + b, 0);
    saved.delete(key);
    if (n === expected) {
      if (partitions.every((p) => p.campusEvidence)) {
        const breakdown = new Map();
        for (const part of partitions)
          addDistribution(breakdown, part.campusEvidence);
        verifyCampuses(breakdown, observed);
      }
      continue;
    }
    if (n === 0 || n > expected)
      invalid("Staged subject count conflicts with the official plan.");
    const existing = await client.query(
      `SELECT term_code,class_number,course_id,offering_number,campus_code,subject,catalog_number,
             jsonb_build_object('sessionCode',data->'sessionCode') AS data
     FROM osu_catalog.section_snapshots WHERE last_seen_run=$1 AND term_code=$2 AND lower(subject)=lower($3)`,
      [runId, term, subject],
    );
    if (existing.rowCount !== n)
      invalid("Staged coverage changed during replay.");
    const data = await recoverSubject(partitions, existing.rows, search);
    if (data.sections.length + data.duplicates !== expected - n)
      invalid("Incomplete coverage after class identity checks.");
    if (data.sections.length) await writeRecoveredRows(client, runId, data);
    duplicates += data.duplicates;
    console.log(
      JSON.stringify({
        event: "catalog.page_reconciled",
        term,
        subject,
        expected,
        initial: n,
        recovered: data.sections.length,
        confirmedDuplicates: data.duplicates,
      }),
    );
  }
  if (saved.size) invalid("Unexpected subject in the staged catalog.");
  return duplicates;
}
