import { emptyPlan } from "../../src/lib/planning/model.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { referenceEdition as edition } from "../../src/lib/planning/reference-model.ts";
export function fixture(campus = "MNS") {
  const version = {
    id: 75,
    treeId: "75." + "a".repeat(20),
    state: "tree_observed",
    label: "AU2026",
    nodeCount: 3,
  };
  const program = {
    id: 25,
    code: "TEST-BA",
    title: "Synthetic Arts",
    career: "UGRD",
    campuses: [...new Set(["COL", campus])],
    hold: false,
    versions: [version],
  };
  const rule = {
    no: 1,
    kind: "course",
    family: "membership",
    review: "observed",
    manual: false,
    variable: false,
    wording: "Required course",
  };
  const node = {
    path: "0",
    title: "Program",
    parent: null,
    check: false,
    review: false,
    excluded: [],
    unresolved: [],
    rules: [],
    options: [],
    priority: null,
  };
  const codes = ["MATH 1151", "CSE 1223"];
  const tree = {
    edition,
    program,
    version,
    nodes: [
      node,
      ...codes.map((code, i) => ({
        ...node,
        path: "0.00000" + (i + 1),
        parent: "0",
        title: code,
        options: [code],
        rules: [{ ...rule }],
      })),
    ],
    omitted: 0,
    notices: [],
    examples: [],
  };
  const plan = projectReference(emptyPlan(), tree);
  plan.schedule.terms = ["Spring2027"];
  plan.schedule.campuses = campus === "COL" ? {} : { Spring2027: campus };
  const offerings = codes.map((code, i) => ({
    code,
    term: "1272",
    campus,
    career: "Undergraduate",
    title: i ? "Introduction to programming" : "Calculus",
    status: "fixed",
    credits: 3,
    min: 3,
    max: 3,
    verifiedRules: true,
    rules: [],
  }));
  const catalog = {
    edition,
    programId: 25,
    versionId: 75,
    campus,
    publication: "published-edition",
    status: "published",
    terms: ["1272", "1268"],
    offerings,
  };
  const sample = {
    id: "1".repeat(24),
    title: "Starting with Calculus",
    type: "four_year_example",
    programIds: [25],
    usage: ["verify_before_advice"],
    candidate: true,
    publication: "published_example",
    review: "layout_extracted",
    verifiedVersion: null,
    url: "https://osu.edu/",
    periods: 2,
  };
  const courses = ["MATH 1151", "HISTORY 1000"].map((code) => ({
    code,
    printed: code,
    relation: "example_placement",
    status: "as_printed_number_only",
    route: null,
    versionId: null,
  }));
  const example = {
    edition,
    programId: 25,
    sample,
    periods: [
      { year: 1, season: "Summer", items: [] },
      {
        year: 2,
        season: "Spring",
        items: [{ label: "MATH 1151 — 98 hours", courses }],
      },
    ],
  };
  const options = {
    programId: plan.programs[0].id,
    currentTerm: "Autumn2026",
    targetTerm: "Spring2027",
    maxCredits: 6,
    maxQuantitative: 2,
    quantitativeSubjects: ["MATH"],
    sampleYear: 2,
    source: { tree, catalog },
    example,
  };
  return { plan, options, tree, catalog, example, sample };
}
