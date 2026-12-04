import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import pg from "pg";
import { syncReviewedCache } from "./reviewed_cache.mjs";

const { values } = parseArgs({
  options: {
    file: { type: "string" },
    apply: { type: "boolean" },
    "expected-sha256": { type: "string" },
  },
});
if (!values.file)
  throw new Error("Provide --file with reviewed JSONL records.");
const bytes = await readFile(values.file);
const hash = (data) => createHash("sha256").update(data).digest("hex");
const digest = hash(bytes);
if (values.apply && digest !== values["expected-sha256"])
  throw new Error("Reviewed file fingerprint differs.");
const kinds = new Set([
  "department_directory",
  "archived_directory",
  "official_teaching",
  "academic_document",
]);
function verifiedUrl(value, archive = false) {
  if (value === null) return true;
  try {
    const url = new URL(value);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.port
    )
      return false;
    if (archive && url.hostname === "web.archive.org") {
      const original = url.pathname.match(
        /^\/web\/\d{6,14}(?:[a-z_]+)?\/(https?:\/\/.+)$/i,
      );
      return Boolean(original && verifiedUrl(original[1]));
    }
    return /(^|\.)(osu|ohio-state)\.edu$/i.test(url.hostname);
  } catch {
    return false;
  }
}
const fields = [
  "name_dot_number",
  "display_name",
  "source_kind",
  "source_ref",
  "source_url",
  "archive_url",
  "observed_on",
  "term",
  "title",
  "organization",
  "campus_code",
  "course_key",
  "verified_on",
];
const rows = new Map();
for (const [index, line] of bytes.toString("utf8").split(/\r?\n/).entries()) {
  if (!line.trim()) continue;
  const source = JSON.parse(line);
  const r = Object.fromEntries(fields.map((key) => [key, source[key] ?? null]));
  const date = (value) =>
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (
    !/^[a-z0-9_-]+\.\d{1,10}$/.test(r.name_dot_number) ||
    !kinds.has(r.source_kind) ||
    !r.display_name ||
    !r.source_ref ||
    !date(r.verified_on) ||
    (r.observed_on && !date(r.observed_on)) ||
    (r.source_kind === "archived_directory" && !r.observed_on) ||
    (r.source_kind !== "official_teaching" && !r.source_url) ||
    (r.source_kind === "official_teaching" &&
      !(r.term && r.course_key && r.campus_code)) ||
    !verifiedUrl(r.source_url) ||
    !verifiedUrl(r.archive_url, true) ||
    fields.some(
      (k) =>
        r[k] !== null &&
        (typeof r[k] !== "string" ||
          r[k].length >
            (["source_ref", "source_url", "archive_url"].includes(k)
              ? 2048
              : 180)),
    )
  )
    throw new Error(`Invalid public evidence at line ${index + 1}.`);
  const identity = fields.filter(
    (f) =>
      f !== "verified_on" &&
      !(f === "observed_on" && r.source_kind === "department_directory"),
  );
  const key = hash(JSON.stringify(identity.map((field) => r[field])));
  const previous = rows.get(key);
  if (!previous || r.verified_on > previous.verified_on)
    rows.set(key, { ...r, evidence_key: key });
}
if (!rows.size) throw new Error("The reviewed file is empty.");
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  application_name: "reviewed-directory-evidence",
});
await client.connect();
try {
  await client.query(values.apply ? "BEGIN" : "BEGIN READ ONLY");
  // Concurrent reviewed imports may contain different appointments for one person.
  if (values.apply)
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('osu_directory.reviewed_import', 0))",
    );
  const {
    rows: [state],
  } = await client.query(
    "select count(*)::int as existing from osu_directory.person_evidence where evidence_key = any($1::text[])",
    [[...rows.keys()]],
  );
  let affected = 0;
  if (values.apply) {
    const result = await client.query(
      `INSERT INTO osu_directory.person_evidence (evidence_key,${fields.join(",")})
      SELECT evidence_key,${fields.join(",")} FROM jsonb_populate_recordset(NULL::osu_directory.person_evidence, $1::jsonb)
      ON CONFLICT (evidence_key) DO UPDATE SET verified_on = EXCLUDED.verified_on,
        observed_on = CASE WHEN EXCLUDED.source_kind = 'department_directory' THEN EXCLUDED.observed_on ELSE osu_directory.person_evidence.observed_on END
      WHERE osu_directory.person_evidence.verified_on < EXCLUDED.verified_on`,
      [JSON.stringify([...rows.values()])],
    );
    affected = result.rowCount;
  }
  const cacheRows = await syncReviewedCache(
    client,
    [...rows.values()],
    Boolean(values.apply),
  );
  await client.query("COMMIT");
  console.log(
    JSON.stringify({
      applied: Boolean(values.apply),
      sha256: digest,
      uniqueFacts: rows.size,
      existing: state.existing,
      affected,
      cacheRows,
      accounts: new Set([...rows.values()].map((r) => r.name_dot_number)).size,
    }),
  );
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
