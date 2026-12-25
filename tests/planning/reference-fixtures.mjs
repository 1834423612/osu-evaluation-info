import { referenceEdition } from "../../src/lib/planning/reference-model.ts";
import { emptyPlan } from "../../src/lib/planning/model.ts";

export const termCodes = ["1272", "1278", "1282", "1288"];
export const testOptions = {
  start: "1272",
  count: 4,
  summer: false,
  forecast: false,
  limit: 8,
  sensitive: ["MATH"],
  heavyLimit: 1,
};
export function rule(kind, threshold = null, metric = "children", opts = {}) {
  return {
    no: 1,
    kind,
    family:
      kind === "course" || kind === "xfromcourseset" ? "membership" : "choices",
    metric,
    threshold,
    grade: null,
    comparison: "at_least",
    manual: false,
    variable: false,
    review: "observed",
    wording: "",
    ...opts,
  };
}
export function fixture(spec, opts = {}) {
  const nodes = [];
  function visit(obj, path, parent, order) {
    const item = typeof obj === "string" ? { options: [obj] } : obj;
    const children = item.children ?? [];
    const rules =
      item.rules ??
      (children.length
        ? [rule("anyxof", children.length, "children", { comparison: "all" })]
        : [
            item.options?.length === 1
              ? rule("course", null, null, { comparison: null })
              : rule("xfromcourseset", 1, "courses"),
          ]);
    nodes.push({
      path,
      parent,
      order,
      kind: "requirement",
      title: item.title ?? item.options?.[0] ?? "Group " + path,
      check: false,
      concentration: false,
      review: false,
      priority: null,
      options: item.options ?? [],
      unresolved: [],
      excluded: [],
      ...item,
      rules,
    });
    children.forEach((child, i) =>
      visit(child, path + "." + String(i + 1).padStart(6, "0"), path, i),
    );
  }
  visit(spec, "0", null, 0);
  const version = {
    id: 102,
    label: "AU2022",
    treeId: "102.11111222223333344444",
    state: "tree_observed",
    nodeCount: nodes.length,
    ruleCount: nodes.length,
  };
  const program = {
    id: 44,
    title: "Synthetic",
    code: "TEST-BS",
    career: "UGRD",
    versions: [version],
    hold: false,
    campuses: ["COL"],
  };
  const tree = {
    edition: referenceEdition,
    program,
    version,
    nodes,
    omitted: 0,
    notices: [],
    examples: [],
  };
  const terms = opts.terms ?? termCodes,
    campus = opts.campus ?? "COL";
  const catalog = {
    edition: tree.edition,
    programId: program.id,
    versionId: version.id,
    campus,
    publication: "test-1",
    publishedAt: "2026-12-12T12:00:00Z",
    status: "published",
    terms,
    offerings: [],
  };
  for (const code of new Set(nodes.flatMap((n) => n.options))) {
    const sub = opts[code] ?? {};
    for (const term of sub.terms ?? terms) {
      const hours = sub.credits ?? 3;
      catalog.offerings.push({
        code,
        term,
        campus,
        courseId: code,
        offering: "1",
        career: "Undergraduate",
        title: code + " title",
        verifiedRules: true,
        status: "fixed",
        credits: hours,
        min: hours,
        max: hours,
        fetchedAt: catalog.publishedAt,
        rules: [],
        ...sub,
      });
    }
  }
  return {
    plan: emptyPlan(),
    tree,
    catalog,
    options: { ...testOptions, ...opts.options },
  };
}
export const course = (code) => ({ op: "course", code });
export const clause = (expression, kind = "prerequisite", fields = {}) => ({
  kind,
  text: kind + " statement",
  parse: "exact_expression",
  expression,
  mentions: [],
  ...fields,
});
export function record(
  input,
  code,
  status,
  term = null,
  credits = 3,
  other = {},
) {
  const [subject, number] = code.split(" ");
  input.plan.semesters.push({
    term,
    reportedCredits: null,
    courses: [
      {
        id: "course-" + (input.plan.semesters.length + 1),
        subject,
        number,
        kind: "course",
        status,
        credits,
        page: null,
        evidenceRole: "observation",
        ...other,
      },
    ],
  });
  return input;
}

// A synthetic public projection exercises layout and accounting. Only its
// input (never the illustrative output) is passed to the actual solver.
export function studySample(variant = 0) {
  const hours = [
    [3, 1, 3, 3, 3, 3],
    [3, 3, 3, 3, 4],
    [1.5, 3, 3, 3, 1.5],
    [3, 1.5, 3, 3, 3],
    [3, 3, 1.5, 3, 2],
    [3, 3, 3, 3],
    [3, 3, 3, 2, 1],
  ];
  const terms = ["1272", "1278", "1282", "1288", "1292", "1298", "1302"];
  const named = {
    6: "CSE 1223",
    11: "BUSOBA 2321",
    12: "BUSOBA 2320",
    19: "CSE 2123",
    25: "MATH 2366",
    28: "CSE 3241",
    32: "CSE 3232",
  };
  const rows = hours
    .flatMap((a, i) => a.map((credits) => ({ term: terms[i], credits })))
    .map((r, i) => ({
      ...r,
      code: named[i] ?? "TEST " + (1100 + i),
      campus: i < 16 && i !== 6 ? "MNS" : "COL",
      observedTerm: r.term.endsWith("2") ? "1272" : "1268",
    }));
  const rules = {
    "CSE 2123": ["CSE 1223"],
    "CSE 3241": ["CSE 2123", "MATH 2366"],
    "CSE 3232": ["CSE 3241"],
  };
  const input = fixture(
    { children: rows.map((r) => r.code) },
    {
      campus: "MNS",
      terms: ["1268", "1272"],
      options: {
        count: 7,
        forecast: true,
        limit: 18,
        heavyLimit: 20,
        campuses: { 1288: "COL", 1292: "COL", 1298: "COL", 1302: "COL" },
        degree: {
          entry: "1268",
          graduation: "1302",
          admission: "pending",
          education: "legacy",
          target: 121,
        },
      },
      ...Object.fromEntries(
        rows.map(({ code, credits }) => [
          code,
          {
            credits,
            rules: rules[code]
              ? [clause({ op: "all", args: rules[code].map(course) })]
              : [],
          },
        ]),
      ),
    },
  );
  input.catalogs = [
    {
      ...input.catalog,
      campus: "COL",
      offerings: input.catalog.offerings.map((o) => ({ ...o, campus: "COL" })),
    },
  ];
  input.catalog.offerings = input.catalog.offerings.filter((o) =>
    rows.some((r) => r.code === o.code && r.campus === "MNS"),
  );
  input.plan.schedule.campuses = {
    Autumn2026: "MNS",
    Spring2027: "MNS",
    Autumn2027: "MNS",
    Spring2028: "MNS",
  };
  record(input, "PAST 1100", "completed", "Autumn2026", 16);
  const pins = [
    0,
    1,
    2,
    3,
    4,
    5,
    ...[6, 11, 12].filter((_, i) => variant !== 1 && variant !== [2, 4, 3][i]),
  ];
  for (const index of pins) {
    const { code, credits, term } = rows[index];
    record(
      input,
      code,
      index < 6 ? "in-progress" : "planned",
      { 1272: "Spring2027", 1278: "Autumn2027", 1282: "Spring2028" }[term],
      index < 6 ? credits : null,
      index === 6
        ? {
            draftCampus: {
              term: "Autumn2027",
              campus: "COL",
              homeCampus: "MNS",
            },
          }
        : {},
    );
  }
  const preview = {
    key: "synthetic",
    publication: input.catalog.publication,
    limited: true,
    report: {
      scope: "route",
      result: "feasible",
      proof: "witness",
      optimal: false,
      limitedBy: ["beam", "missing_evidence"],
      outputTruncated: false,
      evidence: {
        eligibility: "conditional",
        meeting: "unknown",
        linkage: "unknown",
        seat: "unknown",
      },
      counters: { expanded: 1, pruned: 1, rejected: 0, peakFrontier: 1 },
      reasons: [],
    },
    budget: { goal: 121, projected: 139, remaining: 0 },
    matches: [],
    matched: [],
    gaps: [],
    checks: rows
      .slice(12)
      .map((r) => ({
        kind: "condition",
        path: "sample",
        title: r.code,
        detail: "",
      })),
    terms: terms.map((term, i) => ({
      term,
      knownCredits: i ? 0 : 16,
      load: hours[i].reduce((a, b) => a + b),
      blocked: false,
    })),
    picks: rows.flatMap((r, i) =>
      pins.includes(i)
        ? []
        : [
            {
              ...r,
              path: "sample",
              review: [],
              credits: null,
              estimatedHours: r.credits,
              prerequisites: rules[r.code] ?? [],
            },
          ],
    ),
    reservations: pins
      .filter((i) => i >= 6)
      .map((i) => ({
        ...rows[i],
        hours: rows[i].credits,
        alternatives: [rows[i].code],
      })),
  };
  return [input, preview];
}
