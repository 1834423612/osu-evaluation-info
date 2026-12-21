// Audit the hand-authored comparison inputs against one public release.
// No solver or grading code is involved. A clean chronology alone never
// establishes permission, standing, eligibility or future availability.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { planningHorizon } from "../../src/lib/planning/degree-policy.ts";
import { degreeTarget } from "../../src/lib/planning/degree-targets.ts";
import {
  referenceEdition,
  refCodeParts,
} from "../../src/lib/planning/reference-model.ts";
import { loadStudyCatalog } from "../../src/lib/planning/study-catalog.ts";
import {
  auditSolverPlan,
  byKind,
  observation,
  solverResults,
  solverSummary,
} from "./check-study-solver.mjs";

const benchmarkHorizon = planningHorizon("1268", 8, false);
const relation = {
  prerequisite: (taken, owner) => taken < owner,
  concurrent: (taken, owner) => taken === owner,
  prerequisite_or_concurrent: (taken, owner) => taken <= owner,
};
const total = (xs) => xs.reduce((n, v) => n + v, 0);
const unique = (xs) => [...new Set(xs)];
const structured = new Set([
  "exact_expression",
  "conditional_expression",
  "reference_expression",
]);
const split = (rule) =>
  ["linked_clause", "scope_header"].includes(rule.expression?.op) ||
  /(?:\b(?:and|or)|[,;:])\s*$|(?:^|\n)\s*(?:if|and|or)\b|\bOption\s+\d+\b/i.test(
    rule.text,
  );

function literalExpression(node) {
  if (node.grade) return false;
  if (node.op === "course") return true;
  return ["all", "any"].includes(node.op) && node.args.every(literalExpression);
}

// Some imports keep a course list but leave the grade or section scope
// in the wording. A literal course match cannot settle that extra test.
const externalCondition = /\b(?:G\.?P\.?A|sections?|class\s+number)\b/i;
const qualification =
  /\b(?:grades?|class\s+standing|permission|consent|approval|placement)\b|\b[A-DF][+-]?\s+or\s+(?:better|higher|above)\b/i;

// Match literal semester codes only. A numbered family and a placeholder
// can justify a question for the author but can never establish a match.
function family(code, selected) {
  const stem = code.replace(/\.XXH?$/, "");
  return / \d{4}$/.test(stem)
    ? selected.filter((c) => c.startsWith(stem + "."))
    : [];
}

const yes = { state: "yes", missing: [] };
const unknown = (missing = []) => ({ state: "unknown", missing });
function evaluate(node, match) {
  if (!node) return unknown();
  if (node.grade && node.op !== "minimum_grade") {
    const operand = evaluate({ ...node, grade: undefined }, match);
    return unknown(operand.missing);
  }
  if (node.op === "course") return match(node.code);
  if (node.op === "pattern")
    return typeof node.code === "string" ? match(node.code, true) : unknown();
  if (node.op === "all" || node.op === "any") {
    if (!node.args?.length) return unknown();
    const children = node.args.map((child) => evaluate(child, match));
    const every = node.op === "all";
    if (
      every
        ? children.every((x) => x.state === "yes")
        : children.some((x) => x.state === "yes")
    )
      return yes;
    // Failed alternatives are not missing requirements when a different
    // route awaits e.g. a grade or placement. Still surface a missing
    // course if the only alternative is special permission.
    if (
      !every &&
      children.some(
        (x, i) =>
          x.state === "unknown" &&
          !x.missing.length &&
          node.args[i].op !== "permission",
      )
    )
      return unknown();
    const missing = children.filter((x) => x.state === "no");
    const failed = every
      ? missing.length > 0
      : missing.length === children.length;
    return {
      state: failed ? "no" : "unknown",
      missing: unique(children.flatMap((x) => x.missing)),
    };
  }
  // A minimum grade still requires its operand. It cannot be confirmed
  // from an example schedule. All other wrappers remain conditional.
  const inner = node.arg && evaluate(node.arg, match);
  if (node.op === "minimum_grade" && inner?.state === "no") return inner;
  return unknown(inner?.missing);
}

function exclusion(rule, owner, entries, emit) {
  const prefix = /^Not open to students with credit for /i;
  const single = rule.text.match(
    /^Not open to students with credit for (?:([A-Za-z][A-Za-z& ]{1,11}) )?(\d{4}(?:\.\d{1,2})?[A-Za-z]?)\.?$/i,
  );
  const exact =
    single &&
    (
      (single[1] ?? refCodeParts(owner.code).subject) +
      " " +
      single[2]
    ).toUpperCase();
  const cited = unique([
    ...rule.mentions,
    ...(rule.expression?.op === "course" ? [rule.expression.code] : []),
  ]);
  const direct = exact && cited.length === 1 && cited[0] === exact;
  const candidates = entries.filter(
    (e) =>
      e !== owner &&
      e.code !== owner.code &&
      cited.some((c) => c === e.code || family(c, [e.code]).length),
  );
  const prior =
    direct &&
    candidates.some((e) => e.code === exact && e.at < owner.at && e.usable);
  const overlap = candidates.filter(
    (e) => e.at <= owner.at || !prefix.test(rule.text),
  );
  if (prior || overlap.length)
    emit(
      prior && !owner.placeholder ? "error" : "review",
      "exclusion",
      owner,
      rule.text,
      unique(overlap.map((e) => e.code)),
    );
  else if (!direct) {
    // A number range can be relevant even when the mentioned floor is
    // absent. Only raise a question for an explicit semester range.
    const range =
      prefix.test(rule.text) &&
      rule.text.match(
        /\b(?:for(?: any)?|any) (?:([a-z]+) )?(?:courses?|class(?:es)?) (?:numbered )?(\d{4})(?: \(\d+\))? or (?:above|higher)\b/i,
      );
    if (range) {
      const subject = (
        range[1] ?? refCodeParts(owner.code).subject
      ).toUpperCase();
      const related = entries.filter((e) => {
        const parts = refCodeParts(e.code);
        return (
          e.at < owner.at &&
          parts?.subject === subject &&
          Number.parseInt(parts.number, 10) >= Number(range[2])
        );
      });
      if (related.length)
        return emit(
          "review",
          "exclusion_range",
          owner,
          rule.text,
          unique(related.map((e) => e.code)),
        );
    }
    emit("manual", "exclusion", owner, rule.text);
  }
}

function auditRules(entry, entries, emit) {
  const { row } = entry;
  if (!row.verifiedRules) return emit("manual", "unverified_rules", entry);
  const positive = row.rules.filter((r) => Object.hasOwn(relation, r.kind));
  const linked =
    positive.some(split) ||
    row.rules.some((r) => r.kind === "scoped_prerequisite");
  const selected = entries.map((e) => e.code);
  for (const rule of row.rules) {
    if (rule.kind === "exclusion") {
      exclusion(rule, entry, entries, emit);
      continue;
    }
    if (!Object.hasOwn(relation, rule.kind)) {
      emit("manual", rule.kind, entry, rule.text);
      continue;
    }
    const onTime = (other) => relation[rule.kind](other.at, entry.at);
    const match = (code, pattern = false) => {
      const literal = entries.filter((e) => e.code === code);
      if (pattern)
        return unknown(
          entries.some(
            (e) => e.usable && onTime(e) && family(code, [e.code]).length,
          )
            ? []
            : [code],
        );
      if (code === entry.code) return unknown([code]);
      if (literal.some((e) => e.usable && onTime(e))) return yes;
      if (
        literal.some((e) => !e.usable) ||
        family(code, selected).length ||
        entries.some((e) => e.unspecified && onTime(e))
      )
        return unknown([code]);
      return { state: "no", missing: [code] };
    };
    const parsed = rule.expression && structured.has(rule.parse);
    const result = parsed ? evaluate(rule.expression, match) : unknown();
    const qualified =
      parsed &&
      (externalCondition.test(rule.text) ||
        (literalExpression(rule.expression) && qualification.test(rule.text)));
    if (linked || !parsed) {
      // Mention order, punctuation and adjacent parser fragments cannot
      // establish where an alternative or an exception begins or ends.
      const misplaced = rule.mentions.filter(
        (c) => selected.includes(c) && match(c).state === "no",
      );
      const suspect = unique([...result.missing, ...misplaced]);
      emit(
        suspect.length ? "review" : "manual",
        linked ? "split_rule" : "unparsed_rule",
        entry,
        rule.text,
        suspect,
      );
    } else if (
      qualified ||
      result.state !== "yes" ||
      rule.parse === "reference_expression"
    ) {
      const certain =
        !qualified &&
        result.state === "no" &&
        rule.parse === "exact_expression" &&
        literalExpression(rule.expression) &&
        !entry.placeholder;
      emit(
        certain ? "error" : result.missing.length ? "review" : "manual",
        rule.kind,
        entry,
        rule.text,
        result.missing,
      );
    }
  }
}

function entryCode(value) {
  if (typeof value !== "string") return null;
  if (refCodeParts(value)) return { code: value };
  const slot = value.match(/^@(.+)\|(\d+(?:\.\d+)?)$/);
  if (!slot) return null;
  const candidate = slot[1].match(
    /^([A-Z][A-Z& ]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?)(?: |$)/,
  );
  return {
    code: candidate?.[1] ?? value,
    placeholder: true,
    stated: Number(slot[2]),
  };
}

export function checkExample(
  example,
  catalog,
  {
    limit = 18,
    solver = false,
    field = [],
    horizon = benchmarkHorizon,
    external,
  } = {},
) {
  const findings = [],
    entries = [];
  const report = {
    id: example.id,
    code: example.code,
    version: example.version,
    findings,
  };
  function emit(severity, kind, entry = {}, text, related) {
    const { code, term, observed } = entry;
    findings.push({ severity, kind, code, term, observed, text, related });
  }
  const { terms, units, minimum } = example;
  const pairs = (xs) =>
    Array.isArray(xs) && xs.every((p) => Array.isArray(p) && p.length === 2);
  const valid =
    pairs(example.milestones) &&
    pairs(example.edges) &&
    Array.isArray(terms) &&
    Array.isArray(units) &&
    Array.isArray(horizon) &&
    horizon.length > 0 &&
    horizon.every(
      (term, i) =>
        typeof term === "string" &&
        /^1\d{2}[248]$/.test(term) &&
        (!i || term > horizon[i - 1]),
    ) &&
    terms.length === horizon.length &&
    units.length === horizon.length &&
    terms.every(
      (list, i) =>
        Array.isArray(list) &&
        Array.isArray(units[i]) &&
        list.length === units[i].length &&
        units[i].every((n) => Number.isFinite(n) && n >= 0 && n <= 99),
    ) &&
    Number.isFinite(minimum) &&
    minimum >= 0;
  if (!valid) {
    emit("error", "structure");
    return report;
  }
  report.loads = units.map(total);
  report.hours = total(report.loads);
  if (report.hours < minimum)
    emit("error", "credit_floor", {}, report.hours + " < " + minimum);
  const published = [...catalog.terms].sort().reverse();
  const byTerm = new Map();
  for (const row of catalog.offerings) {
    const key = row.term + "|" + row.code;
    byTerm.set(key, byTerm.has(key) ? null : row);
  }
  terms.forEach((list, i) => {
    const term = horizon[i],
      load = report.loads[i] + (field[i]?.hours ?? 0);
    if (load > limit) emit("error", "overload", { term }, load + " > " + limit);
    if (load < 12 && !term.endsWith("4"))
      emit("review", "low_load", { term }, load + " < 12");
    const projected = term > published[0];
    const observed = observation(term, published);
    list.forEach((value, j) => {
      const parsed = entryCode(value);
      if (!parsed)
        return emit("error", "course_code", { term, code: String(value) });
      const hours = units[i][j];
      // An approved external equivalent can use the OSU fallback for target
      // credit and rules. This does not create an OSU offering in that season.
      const evidence =
        external?.target === parsed.code && external.term === term
          ? external.referenceTerm
          : observed;
      const e = {
        ...parsed,
        term,
        observed: evidence,
        at: i + 1,
        usable: false,
      };
      const { code, placeholder, stated } = e;
      if (placeholder) {
        emit("review", "placeholder", e, value);
        if (hours !== stated)
          emit("error", "placeholder_credits", e, hours + " vs " + stated);
        if (!refCodeParts(code)) {
          entries.push({ ...e, unspecified: true });
          return;
        }
      }
      const previous = entries.filter((other) => other.code === code);
      if (
        previous.some(
          (other) => other.term === term && !other.placeholder && !placeholder,
        )
      )
        emit("error", "duplicate", e);
      else if (previous.length) emit(solver ? "error" : "review", "repeat", e);
      entries.push(e);
      if (!evidence)
        return emit(
          "review",
          projected ? "forecast_unavailable" : "unpublished_term",
          e,
        );
      const row = byTerm.get(evidence + "|" + code);
      if (row === undefined || row?.status === "inactive") {
        emit(
          !solver && (projected || placeholder) ? "review" : "error",
          projected ? "forecast_unavailable" : "not_offered",
          e,
        );
        return;
      }
      if (!row || !["fixed", "variable"].includes(row.status))
        return emit("review", "uncertain_identity", e);
      e.row = row;
      if (hours < row.min || hours > row.max) {
        emit(
          "error",
          row.status === "fixed" ? "credit_mismatch" : "credit_range",
          e,
          hours +
            " vs " +
            (row.status === "fixed" ? row.credits : row.min + "–" + row.max),
        );
      } else if (row.status === "variable")
        emit(
          "review",
          "variable_credit",
          e,
          hours + " in " + row.min + "–" + row.max,
        );
      else e.usable = !placeholder && row.verifiedRules;
    });
  });
  for (const [i, r] of field.entries())
    if (r) {
      const term = horizon[i],
        observed = observation(term, published);
      const row = byTerm.get(observed + "|" + r.code);
      const e = {
        term,
        observed,
        at: i + 1,
        row,
        code: r.code,
        usable: false,
        placeholder: true,
      };
      entries.push(e);
      emit("review", "variable_credit", e, "Reserved workload " + r.hours);
    }
  for (const e of entries) if (e.row) auditRules(e, entries, emit);
  const when = new Map(
    entries.filter((e) => !e.placeholder).map((e) => [e.code, e.at]),
  );
  const milestones = new Set();
  for (const [code, due] of example.milestones) {
    if (milestones.has(code)) emit("error", "duplicate_milestone", { code });
    milestones.add(code);
    if (
      !Number.isInteger(due) ||
      due < 1 ||
      due > horizon.length ||
      !when.has(code) ||
      when.get(code) > due
    )
      emit("error", "milestone", { code }, "Due by term " + due);
  }
  const edges = new Set();
  for (const [a, b] of example.edges) {
    const key = JSON.stringify([a, b]);
    if (edges.has(key))
      emit("error", "duplicate_edge", { code: b }, "Duplicate pair", [a]);
    edges.add(key);
    if (!(when.get(a) < when.get(b)))
      emit("error", "edge", { code: b }, "Expected " + a + " before " + b, [a]);
  }
  return report;
}

export async function frozen(dir) {
  const sums = new Map(),
    cache = new Map();
  let manifest;
  try {
    manifest = await readFile(join(dir, "SHA256SUMS"), "utf8");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  if (manifest !== undefined) {
    for (const line of manifest.trimEnd().split(/\r?\n/)) {
      const part = /^([a-f0-9]{64})  ([a-z0-9.-]+)$/i.exec(line);
      assert(part && !sums.has(part[2]), "Invalid SHA256SUMS");
      sums.set(part[2], part[1]);
    }
  }
  async function get(name) {
    if (!cache.has(name)) {
      const bytes = await readFile(join(dir, name));
      if (manifest !== undefined)
        assert.equal(
          createHash("sha256").update(bytes).digest("hex"),
          sums.get(name),
          "SHA256 mismatch for " + name,
        );
      cache.set(name, bytes);
    }
    return cache.get(name);
  }
  async function readExample(item, corpus) {
    const { id, version } = item;
    const tree = JSON.parse(await get("tree-" + id + "-" + version + ".json"));
    assert.deepEqual(
      [
        tree.edition,
        tree.program.id,
        tree.program.code,
        tree.program.title,
        tree.program.college,
        tree.version.id,
        tree.version.label,
      ],
      [
        corpus.edition,
        id,
        item.code,
        item.title,
        item.college,
        version,
        item.versionLabel,
      ],
      "Tree mismatch for " + id,
    );
    assert(
      tree.program.career === "UGRD" &&
        tree.program.campuses.includes("COL") &&
        tree.program.hold === false &&
        tree.program.category === "major" &&
        typeof tree.program.degree === "string" &&
        tree.program.degree.length &&
        tree.nodes.length &&
        tree.nodes.length + tree.omitted === tree.version.nodeCount &&
        !["hold", "metadata_only"].includes(tree.version.state),
      "Invalid program or reference tree for " + id,
    );
    const raw = await get("catalog-" + id + "-" + version + "-COL.json");
    const header = JSON.parse(raw);
    assert(
      header.publication === corpus.publication &&
        header.publishedAt === corpus.publishedAt,
      "Wrong publication for " + id,
    );
    const abort = new AbortController();
    const transport = async (path) => {
      const q = new URL(path, "https://offline.invalid").searchParams;
      if (q.get("view") === "catalog") return new Response(raw);
      assert(
        q.get("view") === "workload" && /^\d{4}$/.test(q.get("term")),
        "Unexpected offline request",
      );
      try {
        return new Response(
          await get("workload-COL-" + q.get("term") + "-UGRD.json"),
        );
      } catch (error) {
        // Preserve the failing file and checksum in the CLI diagnostic.
        abort.abort(error);
        throw error;
      }
    };
    const { catalog } = await loadStudyCatalog(
      tree,
      "COL",
      [],
      abort.signal,
      transport,
    );
    return { catalog, program: tree.program, tree };
  }
  return {
    readExample,
    integrity: manifest !== undefined ? "sha256" : "no_manifest",
  };
}

export async function checkExamples(
  corpus,
  dir,
  cohort = "development",
  saved,
) {
  assert(["development", "holdout", "all"].includes(cohort), "Unknown cohort");
  assert(
    corpus.edition === referenceEdition &&
      typeof corpus.publication === "string" &&
      corpus.publication.trim() &&
      Number.isFinite(Date.parse(corpus.publishedAt)),
    "Invalid publication",
  );
  assert(
    corpus.cases.every(
      (c) =>
        ["development", "holdout"].includes(c.sample) &&
        [c.id, c.version].every(
          (n) => Number.isInteger(n) && n > 0 && n <= 999999999,
        ),
    ),
    "Invalid sample",
  );
  const selected = corpus.cases.filter(
    (c) => cohort === "all" || c.sample === cohort,
  );
  assert(
    selected.length &&
      new Set(corpus.cases.map((c) => c.id)).size === corpus.cases.length,
    "Invalid sample",
  );
  const results =
    saved === undefined ? null : solverResults(saved, corpus, cohort, selected);
  const { readExample, integrity } = await frozen(dir);
  const programs = [];
  let terms;
  for (const [i, item] of selected.entries()) {
    const { catalog, program, tree } = await readExample(item, corpus);
    terms ??= catalog.terms;
    assert.deepEqual(catalog.terms, terms, "Publication terms changed");
    const target = degreeTarget(program, "1268", item.versionLabel);
    const report = results
      ? auditSolverPlan(results[i], saved.manifest.scenario, item.scenario, {
          program,
          tree,
          catalog,
          horizon: benchmarkHorizon,
          target: target.hours,
          checkExample,
        })
      : checkExample(item, catalog);
    if (!results && target.verified && target.hours !== item.minimum)
      report.findings.push({
        severity: "review",
        kind: "different_floor",
        text: item.minimum + " vs " + target.hours,
      });
    programs.push(report);
  }
  const all = programs.flatMap((p) => p.findings);
  const counts = { error: 0, review: 0, manual: 0 };
  for (const row of all) counts[row.severity]++;
  const classified = Object.fromEntries(
    Object.keys(counts).map((k) => [
      k,
      byKind(all.filter((f) => f.severity === k)),
    ]),
  );
  const digest = createHash("sha256")
    .update(JSON.stringify(results ?? selected))
    .digest("hex");
  return {
    edition: corpus.edition,
    publication: corpus.publication,
    publishedAt: corpus.publishedAt,
    ...(results
      ? {
          mode: "solver",
          scenario: saved.manifest.scenario,
          resultsSha256: digest,
          solver: solverSummary(programs),
        }
      : { mode: "examples", sampleSha256: digest }),
    cohort,
    terms,
    integrity,
    counts,
    byKind: classified,
    programs,
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const usage = `node scripts/planning/check-study-examples.mjs --snapshot-dir DIR
  [--solver-report REPORT.json] [--cohort development|holdout|all] [--json]
Defaults to development examples. --solver-report audits raw placements from the
matching cohort offline, with no solving or grading. --json includes full manual
checks and reported warnings. Exit 1 indicates contradictions, 2 invalid input.`;
  try {
    const { values: v } = parseArgs({
      options: {
        "snapshot-dir": { type: "string" },
        "solver-report": { type: "string" },
        cohort: { type: "string" },
        json: { type: "boolean" },
        help: { type: "boolean" },
      },
    });
    if (v.help) console.log(usage);
    else {
      assert(v["snapshot-dir"], usage);
      const corpus = JSON.parse(
        await readFile(
          new URL("../../tests/planning/study-examples.json", import.meta.url),
          "utf8",
        ),
      );
      const saved =
        v["solver-report"] === undefined
          ? undefined
          : JSON.parse(await readFile(v["solver-report"], "utf8"));
      const checked = await checkExamples(
        corpus,
        v["snapshot-dir"],
        v.cohort,
        saved,
      );
      if (v.json) console.log(JSON.stringify(checked, null, 2));
      else {
        const { error, review, manual } = checked.counts;
        console.log(
          checked.cohort,
          checked.programs.length,
          "programs,",
          error,
          "errors,",
          review,
          "review flags,",
          manual,
          "manual checks,",
          checked.integrity,
        );
        for (const [severity, groups] of Object.entries(checked.byKind))
          console.log(severity, JSON.stringify(groups));
        if (checked.solver)
          console.log(
            "solver",
            checked.scenario,
            JSON.stringify(checked.solver),
          );
        for (const p of checked.programs) {
          for (const f of p.findings)
            if (f.severity !== "manual")
              console.log(
                p.code,
                f.severity,
                f.kind,
                f.term ?? "",
                f.observed && f.term !== f.observed
                  ? "(source " + f.observed + ")"
                  : "",
                f.code ?? "",
                f.related?.join(", ") ?? "",
                f.relatedPlacements
                  ?.map((q) => q.code + "@" + q.term)
                  .join(", ") ?? "",
                f.path ?? "",
                f.text ?? "",
              );
          for (const gap of p.solver?.gaps ?? [])
            console.log(
              p.code,
              "solver gap",
              gap.kind,
              gap.path,
              gap.title,
              gap.detail ?? "",
              gap.distribution ? JSON.stringify(gap.distribution) : "",
            );
        }
      }
      if (checked.counts.error) process.exitCode = 1;
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
