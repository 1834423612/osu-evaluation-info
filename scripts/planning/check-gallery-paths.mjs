// Offline audit of proposed schedules. Only submitted courses can supply a
// candidate for a BDP node. A match never proves admission or earned credit.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { additionalChecks } from "../../src/lib/planning/degree-advisory.ts";
import { checkDegree } from "../../src/lib/planning/degree-check.ts";
import {
  balancePools,
  distributionGaps,
} from "../../src/lib/planning/degree-distribution.ts";
import { degreeCreditKey } from "../../src/lib/planning/degree-overlap.ts";
import { guideTerms } from "../../src/lib/planning/degree-policy.ts";
import { fieldReserve } from "../../src/lib/planning/degree-practicum.ts";
import { studyDegreeTarget } from "../../src/lib/planning/degree-targets.ts";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { referenceEdition } from "../../src/lib/planning/reference-model.ts";
import { ruleRoutes } from "../../src/lib/planning/reference-needs.ts";
import { units as scaledHours } from "../../src/lib/planning/reference-optimizer.ts";
import { prepareStudy } from "../../src/lib/planning/reference-profile.ts";
import {
  campusIndex,
  exactHours,
} from "../../src/lib/planning/study-campus.ts";
import { checkExample, frozen } from "./check-study-examples.mjs";

function counts(findings) {
  const result = { error: 0, review: 0, manual: 0 };
  for (const f of findings) result[f.severity]++;
  return result;
}

// The ASC attribute-only requirement doesn't enumerate first-year sections.
// Match the AU26 public offering and discipline only as a conditional proposal.
// Permission and applicability still require review. Never alias a number family.
// https://registrar.osu.edu/media/1cojczyq/course-offerings-bulletin-2025-2026-final.pdf#page=42
// https://content.osu.edu/v2/classes/search?q=&client=class-search-ui&sort=subject&term=1268&campus=col&subject=artssci
const surveys = new Map([
  [
    "ARTSSCI 1100.06",
    ["160190", "Arts and Humanities", ["ENGLISH-BA", "HISTORY-BA"]],
  ],
  ["ARTSSCI 1100.07", ["160191", "Biological Sciences", ["BIOLOGY-BS"]]],
  [
    "ARTSSCI 1100.10",
    ["160155", "Mathematical and Physical Sciences", ["MATH-BS", "BIOCHEM-BS"]],
  ],
  [
    "ARTSSCI 1100.14",
    ["160158", "Social and Behavioral Sciences BA", ["COMM-BA", "CRIMINO-BA"]],
  ],
  [
    "ARTSSCI 1100.15",
    [
      "160194",
      "Social and Behavioral Sciences BA/BS",
      ["PSYCH-BS", "ECON-BS", "INTSTD-BA", "POLSCI-BA"],
    ],
  ],
]);

function surveyProposal(tree, picks) {
  if (tree.program.college !== "Arts and Sciences") return tree;
  const candidate = picks.find(({ code, term, row }) => {
    const section = surveys.get(code);
    return (
      section &&
      term === "1268" &&
      row.term === term &&
      row.courseId === section[0] &&
      row.title === "Arts and Sciences Survey: " + section[1] &&
      section[2].includes(tree.program.code) &&
      row.credits === 1
    );
  });
  if (!candidate) return tree;
  const nodes = tree.nodes.map((n) => {
    const [r] = n.rules;
    return n.title === "College Survey" &&
      !n.check &&
      !n.review &&
      !n.options.length &&
      !n.excluded.length &&
      !n.unresolved.length &&
      n.rules.length === 1 &&
      r.kind === "xfromcourseset" &&
      r.metric === "courses" &&
      !r.manual &&
      !r.variable &&
      (r.comparison === "count_all_matching" ||
        (r.comparison === "at_least" && r.threshold === 1)) &&
      r.wording.split("\n").slice(1).join("\n") ===
        "Course with an attribute University Survey Course - University Survey Course"
      ? { ...n, options: [candidate.code] }
      : n;
  });
  return { ...tree, nodes };
}

function placements(
  { codes, terms, units },
  { tree, catalog },
  findings,
  external,
) {
  const index = campusIndex({ tree, catalog, options: { forecast: true } });
  const picks = [],
    identities = new Map();
  const reservations = new Set();
  const totals = {
    published: 0,
    forecast: 0,
    publishedHours: 0,
    estimatedHours: 0,
    reservedHours: 0,
  };
  for (const [i, term] of codes.entries()) {
    for (const [j, code] of terms[i].entries()) {
      const observed =
        external?.target === code && term === external.term
          ? external.referenceTerm
          : index.observed(term);
      const at = (code) => index.at(code, observed, "COL");
      const hours = units[i][j];
      const error = (kind) =>
        findings.push({ severity: "error", kind, code, term, observed });
      if (typeof code !== "string") continue;
      if (code.startsWith("@")) {
        // Repeated BSSW field work needs a different audit path and a
        // reciprocal, same-term seminar each time. It remains unallocated.
        const seminar = terms[i].find((c) => /^SOCWORK 4188\.0[12]$/.test(c));
        const row = at(seminar);
        const reserve =
          row && fieldReserve(tree, index, row, new Set(terms.flat()))?.reserve;
        if (
          !reserve ||
          !code.startsWith("@" + reserve.code + " ") ||
          hours !== reserve.hours ||
          reservations.has(reserve.path)
        ) {
          error("unsupported_reservation");
          continue;
        }
        reservations.add(reserve.path);
        totals.reservedHours += hours;
        const repeat = findings.find(
          (f) =>
            f.kind === "repeat" && f.term === term && f.code === reserve.code,
        );
        if (repeat) repeat.severity = "review";
        continue;
      }
      const row = at(code);
      if (!row?.verifiedRules || exactHours(row) === null) {
        if (
          !findings.some(
            (f) => f.term === term && f.code === code && f.severity === "error",
          )
        )
          error("unsupported_offering");
        continue;
      }
      if (hours !== row.credits) continue;
      const key = degreeCreditKey(code);
      if (identities.has(key)) {
        if (identities.get(key) !== code) error("duplicate_credit");
        continue;
      }
      identities.set(key, code);
      const published = observed === term;
      totals[published ? "published" : "forecast"]++;
      totals[published ? "publishedHours" : "estimatedHours"] += hours;
      picks.push({ code, term, observedTerm: observed, row });
    }
  }
  return { picks, totals };
}

function checkPath(item, { tree, catalog }) {
  const { path, codes, scenario } = item;
  assert(Array.isArray(codes), "Missing term codes for " + path);
  assert(
    scenario?.tracks &&
      typeof scenario.tracks === "object" &&
      !Array.isArray(scenario.tracks),
    "Invalid tracks for " + path,
  );
  const request = item.design?.transfer;
  let external;
  if (request?.referenceTerm) {
    const { target, referenceTerm, fallback } = request;
    assert(
      referenceTerm === fallback && catalog.terms.includes(referenceTerm),
      "Invalid transfer reference for " + path,
    );
    external = { target, referenceTerm, term: item.design.moves?.[target] };
  }
  const report = checkExample(item, catalog, {
    horizon: codes,
    solver: true,
    external,
  });
  const { findings } = report;
  assert(report.loads, "Invalid terms, units or milestones for " + path);
  const { picks, totals } = placements(
    item,
    { tree, catalog },
    findings,
    external,
  );
  // Model an approved equivalency to test the sequence. Until approved these
  // hours and all dependent placements must stay conditional, even in exports.
  let transfer;
  let pendingHours = 0;
  if (request) {
    const { target, fallback } = request;
    const slot = picks.find((p) => p.code === target);
    assert(
      slot &&
        slot.term.endsWith("4") &&
        slot.term === item.design.moves?.[target] &&
        /^[0-9]{3}[28]$/.test(fallback) &&
        codes.includes(fallback),
      "Invalid transfer for " + path,
    );
    const { term, observedTerm, row } = slot;
    pendingHours = row.credits;
    totals[term === observedTerm ? "publishedHours" : "estimatedHours"] -=
      pendingHours;
    totals[term === observedTerm ? "published" : "forecast"]--;
    const successors = picks
      .filter(
        (p) =>
          p.term >= term &&
          p.code !== target &&
          (item.edges.some(([a, b]) => a === target && b === p.code) ||
            // Flag unsuffixed mentions for human review only. They cannot grant credit.
            p.row.rules.some(
              (r) =>
                r.kind !== "exclusion" &&
                r.mentions?.some(
                  (c) => c === target || c === target.replace(/\.\d+$/, ""),
                ),
            )),
      )
      .map((p) => p.code);
    transfer = {
      status: "pending",
      target,
      fallback,
      term,
      successors,
      referenceTerm: observedTerm,
    };
    findings.push({
      severity: "review",
      kind: "transfer_approval",
      term,
      code: target,
      text: "BDP matches and successor eligibility assume approved equivalent credit and final grade proof.",
    });
  }
  const degree = {
    entry: codes[0],
    admission: codes[0],
    graduation: codes.at(-1),
    education: "auto",
    tracks: scenario.tracks,
    language: scenario.language,
  };
  const summer = codes.some((c) => c.endsWith("4"));
  const periods = guideTerms(degree.entry, degree.graduation, summer);
  assert(periods.length, "Unsupported time span for " + path);
  const input = {
    tree: degree.entry === "1268" ? surveyProposal(tree, picks) : tree,
    catalog: { ...catalog, offerings: picks.map((p) => p.row) },
    plan: emptyPlan(),
    options: {
      start: degree.entry,
      count: periods.length,
      summer,
      forecast: true,
      limit: 18,
      sensitive: [],
      heavyLimit: 20,
      degree,
    },
  };
  // Give branch matching only the selected rows in their actual periods.
  // No existing records, course search or automatic scheduling are involved.
  const profile = prepareStudy(input);
  const { projection } = profile;
  const tracks = projection.tracks.map((t) => t.selected);
  for (const [group, choice] of Object.entries(degree.tracks))
    assert(
      projection.tracks.some(
        (t) => t.path === group && t.selected.path === choice,
      ),
      "Unknown track for " + path,
    );
  const target = studyDegreeTarget(tree, degree);
  if (target.verified && target.hours !== item.minimum)
    findings.push({
      severity: "review",
      kind: "different_floor",
      text: item.minimum + " vs " + target.hours,
    });
  const placed = {};
  for (const { code, term, row } of picks) {
    placed[code] = { amount: scaledHours(row.credits) };
    profile.estimates.set(code, {
      code,
      hours: row.credits,
      fixed: false,
      available: true,
      rank: 0,
    });
    for (const pool of [profile.slots, profile.reachable]) {
      const slots = pool.get(code);
      if (slots)
        pool.set(
          code,
          slots.filter((s) => periods[s.at] === term),
        );
    }
  }
  const { routes, limited } = ruleRoutes(
    projection.tree,
    profile.estimates,
    12,
    undefined,
    true,
  );
  const [route] = routes
    .map((r) => {
      const matched = balancePools(
        profile,
        additionalChecks(input, profile, r),
      );
      const gaps = distributionGaps(profile, matched, placed);
      return { ...matched, gaps: [...matched.gaps, ...gaps] };
    })
    .sort((a, b) => a.gaps.length - b.gaps.length);
  assert(
    route.needs.every((n) => Object.hasOwn(placed, n.code)),
    "Unsubmitted course in " + path,
  );
  const assigned = new Map(route.needs.map((n) => [n.code, n.path]));
  const proposals = picks.map((p) => ({
    ...p,
    path: assigned.get(p.code) ?? "degree/gallery",
  }));
  return {
    ...report,
    path,
    codes,
    ...totals,
    transfer,
    pendingHours,
    counts: counts(findings),
    tree: {
      id: tree.version.treeId,
      state: tree.version.state,
      omitted: tree.omitted,
      tracks,
      matches: route.needs,
      gaps: route.gaps,
      checks: [...projection.checks, ...route.checks],
      limited,
    },
    degree: checkDegree(input, proposals, [], profile.index),
  };
}

async function audit(corpus, dir) {
  const { edition, publication, publishedAt, cases } = corpus;
  assert(
    edition === referenceEdition &&
      typeof publication === "string" &&
      publication.trim() &&
      Number.isFinite(Date.parse(publishedAt)),
    "Invalid publication",
  );
  assert(Array.isArray(cases) && cases.length, "Missing paths");
  const paths = new Set();
  const { readExample, integrity } = await frozen(dir);
  const results = [];
  let terms;
  for (const item of cases) {
    const { path, id, version } = item;
    assert(
      typeof path === "string" && path.trim() && !paths.has(path),
      "Invalid or duplicate path",
    );
    paths.add(path);
    assert(
      [id, version].every((n) => Number.isSafeInteger(n) && n > 0),
      "Invalid program for " + path,
    );
    const source = await readExample(item, corpus);
    terms ??= source.catalog.terms;
    assert.deepEqual(source.catalog.terms, terms, "Publication terms changed");
    results.push(checkPath(item, source));
  }
  return {
    edition,
    publication,
    publishedAt,
    terms,
    integrity,
    corpusSha256: createHash("sha256")
      .update(JSON.stringify(corpus))
      .digest("hex"),
    counts: counts(results.flatMap((r) => r.findings)),
    cases: results,
  };
}

const usage = `node scripts/planning/check-gallery-paths.mjs INPUT.json --snapshot-dir DIR [--json]
Check Columbus undergraduate paths offline. Counts cover placement and catalog
checks. BDP gaps, conditional matches and GE suggestions are separate.
Exit 1 indicates contradictions, 2 invalid input or snapshot.`;
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "snapshot-dir": { type: "string" },
      json: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) console.log(usage);
  else {
    assert(positionals.length === 1 && values["snapshot-dir"], usage);
    const input = JSON.parse(await readFile(positionals[0], "utf8"));
    const result = await audit(input, values["snapshot-dir"]);
    if (values.json) console.log(JSON.stringify(result, null, 2));
    else {
      console.log(
        result.publication,
        result.integrity,
        result.cases.length,
        "paths",
        result.counts,
      );
      for (const r of result.cases) {
        console.log(r.path, r.counts, r.tree.gaps.length, "BDP gaps");
        for (const f of r.findings)
          if (f.severity === "error")
            console.log(f.kind, f.term ?? "", f.code ?? "", f.text ?? "");
      }
    }
    if (result.counts.error) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
