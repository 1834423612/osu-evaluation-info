// Use the planning database connection and schema of the target deployment.
// "plan" validates locally. All writes require a reviewed target and baseline.
import { parseArgs } from "node:util";
import { Client } from "pg";
import { databaseUrl } from "../../src/lib/database-url.ts";
import { planningSchema } from "../../src/lib/planning/namespace.ts";
import {
  activatePathways,
  pathwayStatus,
  publishPathways,
} from "./pathway-publication.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    apply: { type: "boolean" },
    "expected-current": { type: "string" },
    "expected-sha256": { type: "string" },
    schema: { type: "string" },
  },
});
const [action = "plan"] = positionals;
const schema = planningSchema();
if (
  positionals.length > 1 ||
  !["plan", "status", "publish", "activate"].includes(action)
)
  throw Error("Use plan | status | publish | activate");
if (schema.startsWith("osu_planning_reference_"))
  throw Error("Reference schemas are read-only");
const write = action === "publish" || action === "activate";
const expected = values["expected-current"];
const target = values["expected-sha256"];
const digest = /^[a-f0-9]{64}$/;
if (
  write &&
  (!values.apply ||
    values.schema !== schema ||
    !digest.test(target) ||
    !(expected === "none" || digest.test(expected)))
)
  throw Error(
    "Writes require --apply --schema <planning schema> --expected-current <none|sha256> --expected-sha256 <target sha256>",
  );
if (!write && values.apply) throw Error("Read-only action");
const publication =
  action === "plan" || action === "publish"
    ? (await import("./substitution-publication.mjs")).prepareSubstitutions(
        (await import("./pathway-fixture.mjs")).pathwaySource,
      )
    : undefined;
if (action === "plan") {
  const {
    release,
    payload: { format, meta, programs, courses },
  } = publication;
  console.log(
    JSON.stringify({
      schema,
      release,
      format,
      meta,
      programs: programs.length,
      substitutionCourses: Object.keys(
        publication.payload.substitutions.catalog,
      ).length,
      surveys: publication.payload.substitutions.surveys.length,
      variants: programs.reduce((n, p) => n + p.program.variants.length, 0),
      catalog: courses.filter((c) => c.evidence).length,
      guideLookups: courses.filter((c) => c.guides.length).length,
      sectionLookups: courses.filter((c) => c.sections.length).length,
    }),
  );
} else {
  if (action === "publish" && publication.release !== target)
    throw Error("Reviewed pathway digest no longer matches the input");
  const connectionString = process.env.PLANNING_DATABASE_URL || databaseUrl();
  if (!connectionString)
    throw Error("Configure PLANNING_DATABASE_URL or DATABASE_URL");
  const db = new Client({
    connectionString,
    connectionTimeoutMillis: 8000,
    statement_timeout: 30000,
    application_name: "waho-pathway-publication",
  });
  const current = expected === "none" ? null : expected;
  try {
    await db.connect();
    const result =
      action === "status"
        ? await pathwayStatus(db)
        : action === "publish"
          ? await publishPathways(db, publication, current)
          : await activatePathways(db, target, current);
    console.log(JSON.stringify({ schema, ...result }));
  } catch (error) {
    // Do not expose connection details, application rows or supplied values.
    const reason =
      /^(Active pathway release changed|Stored pathway release failed|Unknown or incompatible pathway)/.test(
        error.message,
      )
        ? error.message
        : "Database operation failed" +
          (/^[0-9A-Z]{5}$/.test(error.code) ? " (" + error.code + ")" : "");
    console.error("Pathway " + action + " failed. " + reason);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
