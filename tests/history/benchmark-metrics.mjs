import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";

// Fail on SQL shape drift instead of reporting a disappearing stage as a speed-up.
export function phase(sql) {
  const q = sql.trim();
  if (/^BEGIN\b/i.test(q)) return "head";
  if (/^ROLLBACK TO/i.test(q)) return "fallback";
  if (/^ROLLBACK\b/i.test(q)) return "rollback";
  if (/^COMMIT\b/i.test(q)) return "commit";
  if (/\.publication WHERE schema_version/i.test(q)) return "head";
  if (/^SELECT v.run_id/i.test(q)) return "latest";
  if (
    /^(SAVEPOINT|RELEASE SAVEPOINT|WITH (released|keys)\b)|course_conflict_review|^SELECT to_regclass/i.test(
      q,
    )
  )
    return "review";
  if (/^WITH wanted\b/i.test(q)) {
    if (/\.enrollment\b/i.test(q)) return "facts";
    if (/\.catalog_heads\b/i.test(q)) return "stock";
  }
  throw Error("Unclassified history SQL");
}

export function meter(pool) {
  const context = new AsyncLocalStorage();
  function domain(afterHead) {
    return {
      async connect() {
        const row = context.getStore();
        const start = performance.now();
        const c = await pool.connect();
        row.queue = performance.now() - start;
        return {
          async query(sql, values) {
            const stage = phase(sql);
            row.calls++;
            if (stage === "fallback") row.degraded++;
            if (row.capture) row.capture.push({ stage, sql, values });
            const t = performance.now();
            try {
              const result = await c.query(sql, values);
              if (afterHead && stage === "head" && sql.includes(".publication"))
                await afterHead();
              if (stage === "facts") row.projected = result.rowCount;
              if (stage === "stock") row.stockRows = result.rowCount;
              if (stage === "review") row.reviewRows = result.rowCount;
              return result;
            } catch (e) {
              if (e.code === "57014") row.timeouts++;
              throw e;
            } finally {
              row.parts[stage] =
                (row.parts[stage] ?? 0) + performance.now() - t;
            }
          },
          release() {
            c.release();
            row.returned++;
          },
        };
      },
    };
  }
  return {
    domain,
    run(row, fn) {
      Object.assign(row, {
        parts: {},
        queue: 0,
        calls: 0,
        returned: 0,
        degraded: 0,
        timeouts: 0,
      });
      return context.run(row, fn);
    },
  };
}

export function stats(values) {
  const a = values.filter(Number.isFinite).sort((a, b) => a - b);
  const q = (p) => a[Math.ceil(p * a.length) - 1] ?? null;
  return {
    n: a.length,
    p50: q(0.5),
    p95: q(0.95),
    p99: a.length >= 1000 ? q(0.99) : null,
    max: q(1),
  };
}

export function summarize(rows) {
  const good = rows.filter((s) => s.ok);
  const total = (k) => rows.reduce((n, s) => n + (s[k] ?? 0), 0);
  return {
    n: rows.length,
    failures: rows.length - good.length,
    errors: Object.fromEntries(
      Object.entries(
        Object.groupBy(
          rows.filter((r) => !r.ok),
          (r) => r.error,
        ),
      ).map(([k, a]) => [k, a.length]),
    ),
    degraded: total("degraded"),
    timeouts: total("timeouts"),
    unreturned: rows.filter((s) => s.returned !== 1).length,
    hits: good.filter((s) => s.hit).length,
    hitRate: good.length
      ? good.filter((s) => s.hit).length / good.length
      : null,
    calls: Object.fromEntries(
      Object.entries(Object.groupBy(rows, (r) => r.calls)).map(([k, a]) => [
        k,
        a.length,
      ]),
    ),
    reader: stats(good.map((s) => s.ms)),
    ...Object.fromEntries(
      [
        "queue",
        "js",
        "json",
        "bytes",
        "total",
        "http",
        "rss",
        "heap",
        "loop",
        "stockRows",
        "reviewRows",
        "projected",
      ].map((k) => [k, stats(good.map((s) => s[k]))]),
    ),
    parts: Object.fromEntries(
      [...new Set(rows.flatMap((s) => Object.keys(s.parts ?? {})))].map((k) => [
        k,
        stats(good.map((s) => s.parts[k])),
      ]),
    ),
  };
}

export function planMetrics(plan) {
  const root = plan.Plan;
  const nodes = [];
  function visit(n) {
    const loops = n["Actual Loops"] ?? 0;
    const estimate = n["Plan Rows"] ?? 0;
    nodes.push({
      type: n["Node Type"],
      index: n["Index Name"],
      relation: n["Relation Name"],
      loops,
      est: estimate * loops,
      rows: n["Actual Rows"] * loops,
      ratio: estimate ? n["Actual Rows"] / estimate : null,
      filtered:
        ((n["Rows Removed by Filter"] ?? 0) +
          (n["Rows Removed by Join Filter"] ?? 0)) *
        loops,
      sort: n["Sort Method"],
      diskKB: n["Sort Space Type"] === "Disk" ? n["Sort Space Used"] : 0,
    });
    for (const child of n.Plans ?? []) visit(child);
  }
  visit(root);
  return {
    planning: plan["Planning Time"],
    execution: plan["Execution Time"],
    hits: root["Shared Hit Blocks"],
    reads: root["Shared Read Blocks"],
    tempRead: root["Temp Read Blocks"],
    tempWrite: root["Temp Written Blocks"],
    nodes,
  };
}
