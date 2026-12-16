// Validate a recorded benchmark independently of the solver and grader.
// Read only manifest/results and the public scenario, never reference labels.
import assert from "node:assert/strict";
import { refCodeParts } from "../../src/lib/planning/reference-model.ts";

const identity = ({
  id,
  code,
  title,
  college,
  version,
  versionLabel,
  sample,
}) => [id, code, title, college, version, versionLabel, sample];
const programIdentity = ({
  id,
  code,
  title,
  college,
  career,
  category,
  degree,
  hold,
}) => [id, code, title, college, career, category, degree, hold];

export function solverResults(saved, corpus, cohort, selected) {
  const m = saved?.manifest;
  assert(
    m &&
      m.format === 1 &&
      m.cohort === cohort &&
      m.edition === corpus.edition &&
      m.publication === corpus.publication &&
      m.publishedAt === corpus.publishedAt &&
      m.campus === "COL" &&
      m.career === "UGRD" &&
      ["default", "math", "light", "gentle", "coding", "confident"].includes(
        m.scenario,
      ),
    "Incompatible solver manifest or cohort",
  );
  const { results } = saved;
  assert(
    Array.isArray(results) && results.length === selected.length,
    "Wrong solver cohort size",
  );
  for (const [i, r] of results.entries()) {
    assert.deepEqual(
      identity(r),
      identity(selected[i]),
      "Wrong solver program, version or cohort order at " + (i + 1),
    );
  }
  return results;
}

export function observation(term, published) {
  if (published.includes(term)) return term;
  // A missing past term cannot borrow a neighboring year's schedule.
  if (term > published[0]) return published.find((t) => t[3] === term[3]);
}

function checkScenario(result, scenario, question, program, target) {
  const light = scenario === "light",
    math = scenario === "math";
  const { tracks, language } = question;
  assert.deepEqual(
    programIdentity(result.program),
    programIdentity(program),
    "Wrong solver program for " + result.code,
  );
  assert.deepEqual(
    result.options,
    {
      start: "1268",
      count: 8,
      forecast: true,
      summer: false,
      limit: light ? 14 : 18,
      sensitive: light
        ? ["MATH", "STAT", "PHYSICS"]
        : math
          ? ["MATH", "STAT"]
          : [],
      heavyLimit: math || light ? 1 : 20,
      honors: false,
      priorCredits: 0,
      degree: {
        entry: "1268",
        admission: "1268",
        graduation: "1302",
        education: "auto",
        entryReady: true,
        complete: true,
        target,
        ...(["gentle", "confident"].includes(scenario) && {
          pace: { quantitative: scenario },
        }),
        ...(scenario === "coding" && { pace: { coding: "gentle" } }),
        tracks,
        ...(language && { language }),
      },
    },
    "Wrong solver scenario for " + result.code,
  );
}

const units = (n) => Number.isFinite(n) && n >= 0;
const strings = (xs) =>
  Array.isArray(xs) && xs.every((x) => typeof x === "string");
const issue = (x) =>
  x &&
  typeof x.kind === "string" &&
  typeof x.title === "string" &&
  typeof x.path === "string";
const equalHours = (a, b) => Math.abs(a - b) < 1e-6;

// Numerical/timing contradictions are reportable findings. A malformed
// scope or horizon makes it unsafe to interpret the recorded placements.
export function auditSolverPlan(
  result,
  scenario,
  question,
  { program, tree, catalog, target, horizon, checkExample },
) {
  const { id, code, version, plan, options } = result;
  checkScenario(result, scenario, question, program, target);
  const { picks, terms, gaps, checks = [], limited } = plan;
  assert(
    plan.publication === catalog.publication &&
      typeof limited === "boolean" &&
      (plan.blockedByExisting === undefined ||
        typeof plan.blockedByExisting === "boolean") &&
      (plan.priorCredits ?? 0) === 0 &&
      [plan.matched, plan.matches, plan.reservations].every(
        (x) => x === undefined || (Array.isArray(x) && !x.length),
      ) &&
      [picks, terms, gaps, checks].every(Array.isArray) &&
      gaps.every(issue) &&
      checks.every(issue),
    "Invalid solver plan for " + code,
  );
  const solver = {
    limited,
    target,
    limit: options.limit,
    gaps,
    checks,
    reviews: [],
    terms: [],
  };
  if (!terms.length && limited && gaps.length && !picks.length) {
    assert(
      !gaps.some((g) => g.kind === "practicum"),
      "Practicum reservation without a term",
    );
    return {
      id,
      code,
      version,
      solver,
      loads: [],
      hours: 0,
      findings: [{ severity: "review", kind: "no_plan" }],
    };
  }
  assert.deepEqual(
    terms.map((t) => t.term),
    horizon,
    "Unexpected solver horizon for " + code,
  );
  assert(
    terms.every(
      (t) =>
        units(t.load) &&
        t.locked === 0 &&
        (t.blocked === undefined || typeof t.blocked === "boolean") &&
        (t.heavy === undefined ||
          (Number.isInteger(t.heavy) && t.heavy >= 0)) &&
        (t.knownCredits === undefined || units(t.knownCredits)),
    ),
    "Invalid solver loads for " + code,
  );
  assert(
    picks.every(
      (p) =>
        typeof p.code === "string" &&
        refCodeParts(p.code) &&
        horizon.includes(p.term) &&
        (p.campus === undefined || p.campus === "COL") &&
        units(p.credits ?? p.estimatedHours) &&
        (p.credits ?? p.estimatedHours) <= 99 &&
        (p.heavy === undefined || typeof p.heavy === "boolean") &&
        strings(p.review) &&
        strings(p.prerequisites ?? []) &&
        (p.minimumPrior === undefined || units(p.minimumPrior)) &&
        (p.conditional === undefined || typeof p.conditional === "boolean"),
    ),
    "Invalid solver pick for " + code,
  );

  const groups = horizon.map((t) => picks.filter((p) => p.term === t));
  const example = {
    id,
    code,
    version,
    minimum: 0,
    edges: [],
    milestones: [],
    terms: groups.map((group) => group.map((p) => p.code)),
    units: groups.map((group) =>
      group.map((p) => p.credits ?? p.estimatedHours),
    ),
  };
  // A BSSW variable-credit practicum occupies time only. Verify the
  // reference for the pairing independently. No proposal may grant it.
  const published = [...catalog.terms].sort().reverse();
  const reservations = new Set();
  const field = terms.map((term, i) => {
    const r = term.practicum;
    if (r === undefined && term.reservedHours === undefined) return null;
    const observed = observation(term.term, published);
    const pair = term.term.endsWith("8")
      ? "SOCWORK 4188.01"
      : "SOCWORK 4188.02";
    const seminar = groups[i].find((p) => p.code === pair);
    const rows = catalog.offerings.filter(
      (x) => x.term === observed && x.code === "SOCWORK 4189",
    );
    const row = rows[0];
    const seminars = catalog.offerings.filter(
      (x) => x.term === observed && x.code === pair,
    );
    const title = term.term.endsWith("8") ? "Autumn Year 4" : "Spring Year 4";
    const periods = tree.nodes.filter((n) => !n.check && n.title === title);
    const listed = (course, path) =>
      periods.length === 1 &&
      tree.nodes.some(
        (n) =>
          n.path === path &&
          n.path.startsWith(periods[0].path + ".") &&
          !n.check &&
          n.options.length === 1 &&
          n.options[0] === course &&
          !n.excluded.includes(course),
      );
    const paired = (source, course) =>
      source?.verifiedRules &&
      source.rules.some((rule) => {
        if (rule.kind !== "concurrent" || rule.parse !== "exact_expression")
          return false;
        const expr = rule.expression;
        return (expr?.op === "any" ? expr.args : [expr]).some(
          (q) => q?.op === "course" && q.code === course && !q.grade,
        );
      });
    assert(
      code === "SOCWORK-BS" &&
        result.versionLabel === "AU2024" &&
        r?.code === "SOCWORK 4189" &&
        r.seminar === pair &&
        r.hours === 5 &&
        term.reservedHours === r.hours &&
        seminar?.conditional &&
        !picks.some((p) => p.code === r.code) &&
        rows.length === 1 &&
        row.status === "variable" &&
        row.verifiedRules &&
        units(row.min) &&
        units(row.max) &&
        row.min <= 5 &&
        row.max >= 5 &&
        !reservations.has(r.path) &&
        listed(r.code, r.path) &&
        listed(pair, seminar.path) &&
        seminars.length === 1 &&
        paired(seminars[0], r.code) &&
        paired(row, pair) &&
        gaps.some(
          (g) =>
            g.kind === "practicum" && g.title === r.code && g.path === r.path,
        ),
      "Unverified field load for " + term.term,
    );
    reservations.add(r.path);
    return { code: r.code, hours: r.hours, seminar: r.seminar, path: r.path };
  });
  assert.equal(
    gaps.filter((g) => g.kind === "practicum").length,
    reservations.size,
    "Missing or duplicate practicum reservation for " + code,
  );
  const audit = checkExample(example, catalog, {
    field,
    limit: options.limit,
    solver: true,
  });
  if (plan.blockedByExisting && picks.length)
    audit.findings.push({
      severity: "error",
      kind: "blocked_plan",
      text: "New courses in a blocked preview",
    });
  let prior = 0;
  for (const [i, group] of groups.entries()) {
    const { term, load, knownCredits } = terms[i];
    const observed = observation(term, published);
    const future = term > published[0];
    const expected = audit.loads[i];
    const error = (kind, text, p, related) =>
      audit.findings.push({
        severity: "error",
        kind,
        term,
        observed,
        code: p?.code,
        text,
        related,
      });
    if (terms[i].blocked && group.length)
      error(
        "blocked_term",
        "New courses in a blocked term",
        undefined,
        group.map((p) => p.code),
      );
    if (!equalHours(load, expected))
      error("term_load", load + " vs " + expected);
    const known = observed === term ? expected : 0;
    if (knownCredits !== undefined && !equalHours(knownCredits, known))
      error("known_credits", knownCredits + " vs " + known);
    // Subject caps are explicit in math/light. Recount from the actual
    // codes even if the saved flags are missing or disagree. Soft pace
    // preferences still use the recorded flags, without re-running scoring.
    const tagged = (p) => options.sensitive.includes(p.code.split(" ")[0]);
    const heavy = group.filter((p) => p.heavy || tagged(p)).length;
    const recorded = terms[i].heavy;
    const unmarked = group.some((p) => tagged(p) && p.heavy === false);
    if (
      unmarked ||
      (recorded !== undefined &&
        (recorded < heavy ||
          (group.every((p) => p.heavy !== undefined) && recorded !== heavy)))
    )
      error(
        "heavy_count",
        unmarked
          ? "Subject marked outside the cap"
          : (recorded ?? "unreported") + " vs " + heavy,
        undefined,
        group.filter(tagged).map((p) => p.code),
      );
    if (heavy > options.heavyLimit)
      error("heavy_limit", heavy + " > " + options.heavyLimit);
    solver.terms.push({
      term,
      observed,
      published: observed === term ? group.length : 0,
      forecast: future ? group.length : 0,
      publishedHours: known,
      estimatedHours: future ? expected : 0,
      ...(field[i] && { reserved: field[i].hours, field: field[i] }),
      conditional: group.filter((p) => p.conditional).length,
      reviewed: group.filter((p) => p.review.length).length,
    });
    for (const p of group) {
      if (p.review.length || p.conditional)
        solver.reviews.push({
          term,
          code: p.code,
          path: p.path,
          conditional: !!p.conditional,
          review: p.review,
        });
      if (!observed || observed !== p.observedTerm)
        error(
          "wrong_observation",
          String(p.observedTerm) + " vs " + (observed ?? "unavailable"),
          p,
        );
      if (
        future
          ? p.credits !== null || !units(p.estimatedHours)
          : !units(p.credits) || p.estimatedHours !== undefined
      )
        error(
          "forecast_credits",
          future
            ? "Expected estimated hours only"
            : "Expected published credits only",
          p,
        );
      if (p.minimumPrior > prior)
        error("standing", prior + " < " + p.minimumPrior, p);
      // Claimed supports may be concurrent. The catalog audit independently
      // enforces stricter time windows even when no support was declared.
      const missing = (p.prerequisites ?? []).filter(
        (c) =>
          c === p.code || !picks.some((x) => x.code === c && x.term <= term),
      );
      if (missing.length)
        error(
          "unsupported_dependency",
          "Missing or late declared support",
          p,
          missing,
        );
    }
    prior += expected;
  }
  // Bounded schedules can legitimately fall short of a target, particularly
  // with a reduced load cap. Expose the gap separately from contradictions.
  if (audit.hours < target)
    audit.findings.push({
      severity: "review",
      kind: "target_gap",
      text: audit.hours + " < " + target,
    });
  for (const finding of audit.findings) {
    if (finding.severity === "manual" || !finding.code) continue;
    const pick = picks.find(
      (p) => p.code === finding.code && p.term === finding.term,
    );
    if (!pick) continue;
    if (pick.path) finding.path = pick.path;
    if (finding.related?.length) {
      // Include candidates, without promoting a bare course family to a
      // prerequisite match. Text equality only indicates a quoted warning.
      finding.relatedPlacements = picks
        .filter((p) =>
          finding.related.some(
            (c) => c === p.code || p.code.startsWith(c + "."),
          ),
        )
        .map(({ code, term }) => ({ code, term }));
      if (finding.text)
        finding.verbatimReview = pick.review.includes(finding.text);
    }
  }
  return { ...audit, solver };
}

export function byKind(rows) {
  return Object.fromEntries(
    Object.entries(Object.groupBy(rows, (r) => r.kind)).map(([kind, list]) => [
      kind,
      list.length,
    ]),
  );
}

export function solverSummary(programs) {
  const terms = programs.flatMap((p) => p.solver.terms);
  const sum = (key) => terms.reduce((n, t) => n + t[key], 0);
  return {
    published: sum("published"),
    forecast: sum("forecast"),
    publishedHours: sum("publishedHours"),
    estimatedHours: sum("estimatedHours"),
    reservedHours: terms.reduce((n, t) => n + (t.reserved ?? 0), 0),
    conditional: sum("conditional"),
    reviewed: sum("reviewed"),
    limited: programs.filter((p) => p.solver.limited).length,
    gaps: byKind(programs.flatMap((p) => p.solver.gaps)),
    checks: byKind(programs.flatMap((p) => p.solver.checks)),
  };
}
