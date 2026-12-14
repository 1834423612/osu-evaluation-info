import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import {
  academicDaySchema,
  normalizeAcademicEntries,
} from "../../src/lib/calendar/academic.ts";
import { planningSchema } from "../../src/lib/planning/namespace.ts";

const contentUrl = "https://content.osu.edu/v2/calendar/academic";

async function readJson(url, parse, attempts, timeout) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) throw Error("HTTP " + response.status);
      return await parse(await response.json());
    } catch (error) {
      if (attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}
export async function loadSources(sourceUrl) {
  const supplemental = readJson(
    contentUrl,
    (json) => {
      if (
        json.status !== "success" ||
        !Array.isArray(json.data?.calendar) ||
        !json.data.calendar.length
      )
        throw Error("Incomplete OSU Content calendar response");
      return json.data.calendar;
    },
    2,
    10000,
  ).then(
    (data) => ({ data }),
    (error) => ({ error }),
  );
  const canonical = await readJson(
    sourceUrl,
    async (json) => {
      if (!Array.isArray(json.Entries) || json.Entries.length < 20)
        throw Error("Incomplete Registrar calendar response");
      const content = (await supplemental).data ?? [];
      const ambiguousIds = new Set();
      const days = normalizeAcademicEntries(
        json.Entries,
        content,
        ambiguousIds,
      );
      if (days.length < 20)
        throw Error("Incomplete Registrar calendar response");
      return {
        days,
        ambiguousIds: [...ambiguousIds],
        contentRows: content.length,
        matched: days.filter((day) => day.content).length,
      };
    },
    3,
    45000,
  );
  const { error } = await supplemental;
  if (error) throw Error("Incomplete OSU Content calendar: " + error.message);
  return canonical;
}

async function storedRevision(client, table) {
  const relation = await client.query("SELECT to_regclass($1) AS name", [
    table,
  ]);
  if (!relation.rows[0].name) return null;
  const state = await client.query(
    `SELECT md5(string_agg(md5(jsonb_build_array(id,data,source_url)::text), '' ORDER BY id)) AS revision FROM ${table}`,
  );
  return state.rows[0].revision;
}
export async function applyAcademicCalendar(
  client,
  schema,
  load,
  { sourceUrl, start, end, ssle = false },
) {
  const table =
    '"' + planningSchema({ PLANNING_SCHEMA: schema }) + '".academic_calendar';
  // Compare state across the HTTP request, then serialize only SQL work. This
  // works with transaction pooling and never holds a transaction across fetches.
  for (let attempt = 0; attempt < 2; attempt++) {
    const before = await storedRevision(client, table);
    const { days, ambiguousIds = [], contentRows, matched } = await load();
    const terms = ssle
      ? [
          ...new Set(
            days.map((day) => {
              const parsed = academicDaySchema.parse(day);
              if (!parsed.ssle || !parsed.id.startsWith("ssle-"))
                throw Error("Unexpected SSLE calendar record");
              return parsed.ssle.term;
            }),
          ),
        ]
      : [];
    if (ssle && !terms.length)
      throw Error("Empty SSLE schedule; retained previous dates.");
    await client.query("BEGIN");
    try {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        "academic_calendar:" + schema,
      ]);
      if ((await storedRevision(client, table)) !== before) {
        await client.query("ROLLBACK");
        continue;
      }
      await client.query('CREATE SCHEMA IF NOT EXISTS "' + schema + '"');
      await client.query(
        "CREATE TABLE IF NOT EXISTS " +
          table +
          " (id text PRIMARY KEY, data jsonb NOT NULL, source_url text NOT NULL, fetched_at timestamptz NOT NULL DEFAULT now())",
      );
      const ids = days.map((day) => day.id);
      // Each source may withdraw rows only from the inventory it just verified.
      const scope = ssle
        ? "(data ? 'ssle' AND data->'ssle'->>'term' = ANY($1::text[]))"
        : "(NOT (data ? 'ssle') AND data->>'date' BETWEEN $1 AND $2)";
      const scopeArgs = ssle ? [terms] : [start, end];
      const idsParam = "$" + (scopeArgs.length + 1) + "::text[]";
      if (!ssle) {
        const coverage = await client.query(
          `SELECT count(*)::int AS previous, count(*) FILTER (WHERE NOT(id=ANY(${idsParam})))::int AS missing FROM ${table} WHERE ${scope}`,
          [...scopeArgs, ids],
        );
        const { previous, missing } = coverage.rows[0];
        // A valid JSON response can contain only a single semester. Permit small
        // withdrawals, but keep the last complete snapshot on a large disappearance.
        if (missing > Math.max(5, Math.floor(previous * 0.1)))
          throw Error(
            `Incomplete Registrar snapshot: ${missing} of ${previous} stored entries missing in ${start} through ${end}`,
          );
      }
      const changed = await client.query(
        `WITH incoming AS (SELECT value AS data FROM jsonb_array_elements($1::jsonb)),
       resolved AS (
         SELECT n.data->>'id' AS id, CASE WHEN NOT (n.data ? 'content')
           AND old.data ? 'content' AND NOT (old.id = ANY($3::text[]))
           AND (old.data - 'content' - 'kind' - 'noClasses') = (n.data - 'kind' - 'noClasses')
           THEN n.data || jsonb_build_object('content',old.data->'content')
           ELSE n.data END AS data
         FROM incoming n LEFT JOIN ${table} old ON old.id = n.data->>'id'
       )
       INSERT INTO ${table} AS current(id,data,source_url)
       SELECT id,data,COALESCE(data->'ssle'->>'sourceUrl',$2) FROM resolved
       ON CONFLICT(id) DO UPDATE SET data=excluded.data, source_url=excluded.source_url, fetched_at=now()
       WHERE (current.data,current.source_url) IS DISTINCT FROM (excluded.data,excluded.source_url)`,
        [JSON.stringify(days), sourceUrl, ambiguousIds],
      );
      const removed = await client.query(
        `DELETE FROM ${table} WHERE ${scope} AND NOT (id = ANY(${idsParam}))`,
        [...scopeArgs, ids],
      );

      await client.query("COMMIT");
      return {
        entries: days.length,
        contentRows,
        matched,
        upserted: changed.rowCount ?? changed.affectedRows,
        removed: removed.rowCount ?? removed.affectedRows,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
  throw Error(
    "Academic calendar changed during both source fetches; retry the sync",
  );
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  for (const path of [".env.local", ".env"])
    if (existsSync(path)) process.loadEnvFile(path);
  if (process.argv.includes("--production"))
    process.env.NODE_ENV = "production";
  const year = new Date().getUTCFullYear();
  const start = year - 1 + "-01-01",
    end = year + 5 + "-12-31";
  const url = new URL(
    "https://registrar.osu.edu/umbraco/api/calendar/getentries",
  );
  url.search = new URLSearchParams({
    start,
    end,
    selected: "year",
    filters: "",
  }).toString();
  const load = () => loadSources(url.href);
  if (process.argv.includes("--apply")) {
    const schema = planningSchema();
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 10_000,
      max: 1,
    });
    try {
      const client = await pool.connect();
      try {
        const stats = await applyAcademicCalendar(client, schema, load, {
          sourceUrl: url.href,
          start,
          end,
        });
        console.log(JSON.stringify({ ...stats, schema, applied: true }));
      } finally {
        client.release();
      }
    } finally {
      await pool.end();
    }
  } else {
    const { days, contentRows, matched } = await load();
    console.log(
      JSON.stringify({
        entries: days.length,
        contentRows,
        matched,
        apply: false,
      }),
    );
  }
}
