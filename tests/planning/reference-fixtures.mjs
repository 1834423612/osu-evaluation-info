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
