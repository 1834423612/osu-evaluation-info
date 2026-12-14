import { Client } from "pg";
import { readFileSync, lstatSync, writeFileSync, mkdirSync } from "node:fs";
import { parseEnv } from "node:util";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function connectionOptions(raw) {
  const url = new URL(raw);
  if (!["postgres:", "postgresql:"].includes(url.protocol))
    throw Error("Expected PostgreSQL URL");
  url.searchParams.set(
    "options",
    "-c default_transaction_read_only=on -c search_path=pg_catalog -c statement_timeout=15000 -c lock_timeout=1500 -c idle_in_transaction_session_timeout=30000",
  );
  return {
    connectionString: url.href,
    connectionTimeoutMillis: 8000,
    application_name: "waho_inventory",
    query_timeout: 20000,
  };
}

const schemas = "n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'";
const relations = `FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace AND ${schemas}
 WHERE c.relkind IN ('r','p','v','m','f','S')`;
const tables = `SELECT c.oid ${relations}`;
const queries = {
  schemas: `SELECT n.nspname name FROM pg_catalog.pg_namespace n WHERE ${schemas} ORDER BY 1`,
  relations: `SELECT c.oid,n.nspname schema,c.relname name,c.relkind kind,c.relpersistence persistence,
 c.relispartition partition_child,c.relrowsecurity rls,c.relforcerowsecurity forced_rls,c.relreplident replica_identity,
 c.reltuples estimated_rows,c.relpages estimated_pages,
 CASE WHEN c.relkind IN ('r','m','S') THEN pg_catalog.pg_total_relation_size(c.oid) ELSE 0 END total_bytes,
 CASE WHEN c.relkind IN ('r','m') THEN pg_catalog.pg_indexes_size(c.oid) ELSE 0 END index_bytes,
 CASE WHEN c.relkind IN ('r','m') THEN pg_catalog.pg_table_size(c.oid) ELSE 0 END table_bytes,
 s.seq_scan,s.seq_tup_read,s.idx_scan,s.idx_tup_fetch,s.n_tup_ins,s.n_tup_upd,s.n_tup_del,s.n_tup_hot_upd,
 s.n_live_tup,s.n_dead_tup,s.n_mod_since_analyze,s.last_vacuum,s.last_autovacuum,s.last_analyze,s.last_autoanalyze,
 s.vacuum_count,s.autovacuum_count,s.analyze_count,s.autoanalyze_count,
 to_jsonb(s)->>'last_seq_scan' last_seq_scan,to_jsonb(s)->>'last_idx_scan' last_idx_scan,
 io.heap_blks_read,io.heap_blks_hit,io.idx_blks_read,io.idx_blks_hit
 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 LEFT JOIN pg_catalog.pg_stat_user_tables s ON s.relid=c.oid
 LEFT JOIN pg_catalog.pg_statio_user_tables io ON io.relid=c.oid
 WHERE ${schemas} AND c.relkind IN ('r','p','v','m','f','S') ORDER BY n.nspname,c.relname`,
  columns: `SELECT a.attrelid relation,a.attnum position,a.attname name,
 CASE WHEN n.nspname='pg_catalog' THEN pg_catalog.format_type(a.atttypid,a.atttypmod) ELSE n.nspname||'.'||t.typname END AS type,
 a.atttypid type_oid,a.atttypmod type_modifier,a.attndims dimensions,NOT (a.attnotnull OR t.typnotnull) nullable,
 a.atthasdef AND a.attgenerated='' AS has_default,a.attidentity identity,a.attgenerated generated,
 a.attcollation collation_oid
 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_type t ON t.oid=a.atttypid
 JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
 WHERE a.attnum>0 AND NOT a.attisdropped AND a.attrelid IN (${tables}) ORDER BY 1,2`,
  constraints: `SELECT k.oid,k.conrelid relation,k.conname name,k.contype kind,k.convalidated validated,
 k.condeferrable is_deferrable,k.condeferred deferred,k.conindid index_oid,k.conkey columns,
 k.confrelid target,k.confkey target_columns,k.confupdtype on_update,k.confdeltype on_delete,k.confmatchtype match
 FROM pg_catalog.pg_constraint k WHERE k.conrelid IN (${tables}) ORDER BY 2,3`,
  indexes: `SELECT i.indexrelid oid,i.indrelid relation,c.relname name,m.amname method,
 i.indisprimary is_primary,i.indisunique is_unique,i.indnullsnotdistinct nulls_equal,i.indisexclusion excludes,
 i.indisvalid valid,i.indisready ready,i.indislive live,i.indisreplident replica_identity,i.indisclustered clustered,
 i.indpred IS NOT NULL partial,i.indexprs IS NOT NULL expressions,i.indnkeyatts key_count,
 i.indkey::smallint[] columns,i.indclass::oid[] operators,i.indoption::smallint[] flags,i.indcollation::oid[] collations,
 pg_catalog.pg_relation_size(i.indexrelid) bytes,s.idx_scan,s.idx_tup_read,s.idx_tup_fetch,
 to_jsonb(s)->>'last_idx_scan' last_idx_scan,io.idx_blks_read,io.idx_blks_hit
 FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid=i.indexrelid
 JOIN pg_catalog.pg_am m ON m.oid=c.relam
 LEFT JOIN pg_catalog.pg_stat_user_indexes s ON s.indexrelid=i.indexrelid
 LEFT JOIN pg_catalog.pg_statio_user_indexes io ON io.indexrelid=i.indexrelid
 WHERE i.indrelid IN (${tables}) ORDER BY 2,3`,
  triggers: `SELECT t.oid,t.tgrelid relation,t.tgname name,t.tgtype flags,t.tgenabled enabled,t.tgisinternal internal,
 t.tgconstraint constraint_oid,t.tgfoid routine_oid,t.tgattr::smallint[] columns,t.tgqual IS NOT NULL conditional
 FROM pg_catalog.pg_trigger t WHERE t.tgrelid IN (${tables}) ORDER BY 2,3`,
  inheritance: `SELECT inhrelid child,inhparent parent,inhseqno position FROM pg_catalog.pg_inherits
 WHERE inhrelid IN (SELECT c.oid FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON c.relnamespace=n.oid WHERE ${schemas}) ORDER BY 1,3`,
};

// Resolve only object names and numeric dependency addresses. Deparsers can
// embed constants, procedure source and policy predicates in their output.
const namespaced = [
  ["pg_class", "relnamespace", "relname"],
  ["pg_proc", "pronamespace", "proname"],
  ["pg_type", "typnamespace", "typname"],
  ["pg_constraint", "connamespace", "conname"],
  ["pg_collation", "collnamespace", "collname"],
  ["pg_operator", "oprnamespace", "oprname"],
  ["pg_extension", "extnamespace", "extname"],
  ["pg_statistic_ext", "stxnamespace", "stxname"],
  ["pg_opclass", "opcnamespace", "opcname"],
  ["pg_opfamily", "opfnamespace", "opfname"],
  ["pg_conversion", "connamespace", "conname"],
  ["pg_ts_config", "cfgnamespace", "cfgname"],
  ["pg_ts_dict", "dictnamespace", "dictname"],
  ["pg_ts_parser", "prsnamespace", "prsname"],
  ["pg_ts_template", "tmplnamespace", "tmplname"],
];
const attached = [
  ["pg_attrdef", "adrelid", "adnum"],
  ["pg_rewrite", "ev_class", "rulename"],
  ["pg_trigger", "tgrelid", "tgname"],
  ["pg_policy", "polrelid", "polname"],
];
queries.objects =
  [
    `SELECT 'pg_namespace' AS catalog,n.oid,n.nspname schema,n.nspname::text AS name,NULL::oid relation FROM pg_catalog.pg_namespace n WHERE ${schemas}`,
    ...namespaced.map(
      ([
        catalog,
        namespace,
        name,
      ]) => `SELECT '${catalog}',o.oid,n.nspname,o.${name}::text,NULL::oid
 FROM pg_catalog.${catalog} o JOIN pg_catalog.pg_namespace n ON n.oid=o.${namespace} WHERE ${schemas}`,
    ),
    ...attached.map(
      ([
        catalog,
        relation,
        name,
      ]) => `SELECT '${catalog}',o.oid,n.nspname,o.${name}::text,c.oid
 FROM pg_catalog.${catalog} o JOIN pg_catalog.pg_class c ON c.oid=o.${relation}
 JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE ${schemas}`,
    ),
  ].join(" UNION ALL ") + " ORDER BY 1,2";
queries.dependencies = `WITH nodes AS MATERIALIZED (SELECT catalog::regclass::oid classid,oid FROM (${queries.objects}) named)
 SELECT d.classid::regclass::text catalog,d.objid oid,d.objsubid subid,d.deptype kind,
 d.refclassid::regclass::text target_catalog,d.refobjid target,d.refobjsubid target_subid
 FROM pg_catalog.pg_depend d WHERE EXISTS (SELECT FROM nodes n WHERE (n.classid,n.oid)=(d.classid,d.objid))
 OR EXISTS (SELECT FROM nodes n WHERE (n.classid,n.oid)=(d.refclassid,d.refobjid))
 ORDER BY 1,2,3,4,5,6,7`;

export async function inspectDatabase(db) {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const {
      rows: [meta],
    } =
      await db.query(`SELECT current_setting('server_version_num')::int version,
   current_setting('default_transaction_read_only') AS default_read_only,
   current_setting('transaction_read_only') AS read_only,current_setting('transaction_isolation') AS isolation,
   current_setting('statement_timeout') AS statement_timeout,current_setting('track_counts') AS track_counts,
   pg_catalog.pg_is_in_recovery() AS recovery,transaction_timestamp() sampled_at,
   pg_catalog.pg_postmaster_start_time() started_at`);
    if (
      meta.default_read_only !== "on" ||
      meta.read_only !== "on" ||
      meta.isolation !== "repeatable read"
    )
      throw Error("Required read-only isolation unavailable");
    if (meta.version < 150000) throw Error("PostgreSQL 15+ required");
    await db.query("SET LOCAL search_path=pg_catalog");
    await db.query("SET LOCAL stats_fetch_consistency='snapshot'");
    const {
      rows: [stats],
    } =
      await db.query(`SELECT stats_reset,blks_read,blks_hit,tup_returned,tup_fetched,tup_inserted,tup_updated,tup_deleted,temp_files,temp_bytes,deadlocks
    FROM pg_catalog.pg_stat_database WHERE datname=current_database()`);
    const report = { meta, stats };
    for (const [key, sql] of Object.entries(queries)) {
      report[key] = (await db.query(sql)).rows;
    }
    report.schemas = report.schemas.map((row) => row.name);
    return report;
  } finally {
    await db.query("ROLLBACK");
  }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const usable = (i) => i.live && i.valid && i.ready && !i.partial;
function groupBy(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const k = key(row);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(row);
  }
  return map;
}
export function findings(report) {
  const { indexes, relations, constraints, columns } = report;
  const columnsByRelation = groupBy(columns, (c) => c.relation);
  const indexGroups = groupBy(indexes, (i) => i.relation);
  const protectedIds = new Set(constraints.map((c) => c.index_oid));
  const protectedIndex = (i) =>
    protectedIds.has(i.oid) ||
    i.is_primary ||
    i.is_unique ||
    i.excludes ||
    i.replica_identity ||
    i.clustered;
  const label = (oid) => {
    const r = relations.find((row) => row.oid === oid);
    return r ? r.schema + "." + r.name : "#" + oid;
  };
  const foreignKeys = constraints
    .filter(
      (c) =>
        c.kind === "f" &&
        c.columns?.length &&
        !(indexGroups.get(c.relation) ?? []).some(
          (i) =>
            usable(i) &&
            i.method === "btree" &&
            i.key_count >= c.columns.length &&
            c.columns.every((n) =>
              i.columns.slice(0, c.columns.length).includes(n),
            ),
        ),
    )
    .map((c) => ({
      table: label(c.relation),
      constraint: c.name,
      columns: c.columns.map(
        (n) =>
          columnsByRelation.get(c.relation)?.find((a) => a.position === n)
            ?.name ?? n,
      ),
      target: label(c.target),
    }));
  const duplicateIndexes = [],
    prefixIndexes = [];
  for (const group of indexGroups.values()) {
    const simple = group.filter(
      (i) => usable(i) && !i.expressions && i.method === "btree",
    );
    for (const a of simple) {
      for (const b of simple) {
        if (a.oid === b.oid || a.key_count > b.key_count) continue;
        if (
          !["operators", "flags", "collations"].every((k) =>
            same(a[k], b[k].slice(0, a.key_count)),
          )
        )
          continue;
        const result = {
          table: label(a.relation),
          index: a.name,
          other: b.name,
          protected: protectedIndex(a) || protectedIndex(b),
        };
        if (a.key_count === b.key_count) {
          if (
            a.oid < b.oid &&
            same(a.columns, b.columns) &&
            a.is_unique === b.is_unique &&
            a.nulls_equal === b.nulls_equal
          )
            duplicateIndexes.push(result);
        } else if (
          !protectedIndex(a) &&
          a.columns.length === a.key_count &&
          same(a.columns, b.columns.slice(0, a.key_count))
        )
          prefixIndexes.push(result);
      }
    }
  }
  const shape = groupBy(
    relations.filter(
      (r) =>
        r.kind === "r" && !r.partition_child && columnsByRelation.has(r.oid),
    ),
    (r) =>
      JSON.stringify(
        columnsByRelation
          .get(r.oid)
          .map((c) => [
            c.name,
            c.type_oid,
            c.type_modifier,
            c.nullable,
            c.has_default,
            c.identity,
            c.generated,
            c.collation_oid,
          ]),
      ),
  );
  const lookalikeTables = [...shape.values()]
    .filter((group) => group.length > 1)
    .map((rs) => rs.map((r) => label(r.oid)));
  const ranked = (measure) =>
    relations
      .filter((r) => r.kind === "r" || r.kind === "m")
      .map((r) => ({ table: label(r.oid), value: measure(r) }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 12);
  return {
    duplicateIndexes,
    prefixIndexes,
    foreignKeys,
    lookalikeTables,
    unavailableIndexes: indexes
      .filter((i) => !i.live || !i.ready || !i.valid)
      .map((i) => [label(i.relation), i.name]),
    zeroScanIndexes: indexes
      .filter(
        (i) =>
          i.idx_scan != null &&
          Number(i.idx_scan) === 0 &&
          Number(i.bytes) >= 1048576 &&
          !protectedIndex(i),
      )
      .map((i) => ({ table: label(i.relation), index: i.name, bytes: i.bytes }))
      .sort((a, b) => b.bytes - a.bytes),
    largestBytes: ranked((r) => Number(r.total_bytes)),
    sequentialRows: ranked((r) => Number(r.seq_tup_read)),
    writes: ranked(
      (r) => Number(r.n_tup_ins) + Number(r.n_tup_upd) + Number(r.n_tup_del),
    ),
    deadTuples: ranked((r) => Number(r.n_dead_tup)),
  };
}

const code = (value) =>
  "`" +
  String(value)
    .replace(/[`\r\n]/g, " ")
    .replaceAll("|", "&#124;") +
  "`";
export function render(report) {
  const {
    meta,
    stats,
    schemas,
    relations,
    columns,
    indexes,
    constraints,
    triggers,
    dependencies,
  } = report;
  const lines = [
    "# PostgreSQL catalog inventory",
    "",
    "Sampled " +
      new Date(meta.sampled_at).toISOString() +
      " · server " +
      meta.version +
      " · read only · " +
      meta.isolation,
    "",
    "Database statistics reset " +
      (stats.stats_reset ?? "unknown") +
      " · track_counts " +
      meta.track_counts +
      " · standby " +
      meta.recovery,
    "",
    schemas.length +
      " schemas · " +
      relations.length +
      " relations · " +
      columns.length +
      " columns · " +
      indexes.length +
      " indexes · " +
      constraints.length +
      " constraints · " +
      triggers.length +
      " triggers · " +
      dependencies.length +
      " dependency edges.",
    "",
    "## Review candidates",
    "",
    "Review these with application owners and representative plans. No deletion or schema change is authorized. Counts are cumulative estimates and individual objects may have a shorter observation window. Physical size includes partitions only at the leaf. Similar layouts may serve separate workloads. Partial and expression indexes require manual review. Zero scans only includes unprotected indexes of at least 1 MiB.",
    "",
  ];
  for (const [key, items] of Object.entries(findings(report))) {
    lines.push(
      "### " + key + " (" + items.length + ")",
      "",
      ...items.map((item) => "- " + code(JSON.stringify(item))),
      "",
    );
  }
  lines.push(
    "## Relations",
    "",
    "Full metadata and dependency addresses are in the companion JSON. Column markers include ? for nullable, ! for required, D for a default, I for identity and G for generated. Index attributes after the key count are included columns. An expression occupies slot 0. SQL definitions and literal values are omitted.",
    "",
  );
  for (const schema of schemas) {
    lines.push("### " + code(schema), "");
    for (const r of relations.filter((r) => r.schema === schema)) {
      const own = (rows) => rows.filter((c) => c.relation === r.oid);
      const cols = own(columns);
      const list = (numbers, table = r.oid) =>
        numbers
          ?.map(
            (n) =>
              columns.find((c) => c.relation === table && c.position === n)
                ?.name ?? n,
          )
          .join(", ") ?? "";
      lines.push(
        "#### " + code(r.name) + " (" + r.kind + ")",
        "",
        r.total_bytes +
          " bytes · live " +
          (r.n_live_tup ?? "-") +
          " · dead " +
          (r.n_dead_tup ?? "-") +
          " · seq scans " +
          (r.seq_scan ?? "-") +
          " · index scans " +
          (r.idx_scan ?? "-"),
        "",
        cols
          .map((c) =>
            code(
              c.name +
                " " +
                c.type +
                (c.nullable ? "?" : "!") +
                (c.has_default ? " D" : "") +
                (c.identity ? " I" : "") +
                (c.generated ? " G" : ""),
            ),
          )
          .join(" "),
        "",
      );
      for (const k of own(constraints)) {
        const target = relations.find((t) => t.oid === k.target);
        lines.push(
          "- " +
            code(
              k.kind +
                " " +
                k.name +
                " (" +
                list(k.columns) +
                ")" +
                (target
                  ? " → " +
                    target.schema +
                    "." +
                    target.name +
                    " (" +
                    list(k.target_columns, k.target) +
                    ")"
                  : ""),
            ),
        );
      }
      for (const i of own(indexes))
        lines.push(
          "- " +
            code(
              i.name +
                " " +
                i.method +
                " (" +
                list(i.columns.slice(0, i.key_count)) +
                ")" +
                (i.columns.length > i.key_count
                  ? " INCLUDE (" + list(i.columns.slice(i.key_count)) + ")"
                  : "") +
                (i.partial ? " partial" : "") +
                (i.is_unique ? " unique" : ""),
            ) +
            " · " +
            i.bytes +
            " bytes · scans " +
            (i.idx_scan ?? "-"),
        );
      for (const t of own(triggers))
        lines.push(
          "- Trigger " +
            code(t.name) +
            " · " +
            t.enabled +
            (t.internal ? " internal" : ""),
        );
      lines.push("");
    }
  }
  return lines.join("\n");
}

async function main() {
  process.umask(0o077);
  const root = resolve(
    process.argv[2] ?? join(homedir(), ".local/state/waho/db-audit"),
  );
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const dir = lstatSync(root);
  if (
    !dir.isDirectory() ||
    dir.uid !== process.getuid() ||
    (dir.mode & 0o777) !== 0o700
  )
    throw Error("Private output directory required");
  const raw = parseEnv(readFileSync(".env.local", "utf8")).DATABASE_URL;
  const client = new Client(connectionOptions(raw));
  let report;
  try {
    await client.connect();
    report = await inspectDatabase(client);
  } finally {
    await client.end();
  }
  const path = join(
    root,
    "inventory-" + new Date().toISOString().replaceAll(":", "-"),
  );
  for (const [ext, content] of [
    [
      "json",
      JSON.stringify({ ...report, findings: findings(report) }, null, 2),
    ],
    ["md", render(report)],
  ])
    writeFileSync(path + "." + ext, content + "\n", {
      mode: 0o600,
      flag: "wx",
    });
  console.log(
    JSON.stringify({
      path,
      version: report.meta.version,
      schemas: report.schemas.length,
      relations: report.relations.length,
      indexes: report.indexes.length,
    }),
  );
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
)
  main().catch((error) => {
    const code =
      typeof error.code === "string" && /^[A-Z0-9_]{3,32}$/.test(error.code)
        ? error.code
        : "CONFIG_OR_SESSION";
    console.error(
      "Inventory failed (" +
        code +
        "). Check the private directory, .env.local, PostgreSQL version and read-only startup support.",
    );
    process.exitCode = 1;
  });
