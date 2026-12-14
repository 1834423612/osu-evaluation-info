import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
export function fixturePlan() {
  const source = {
    source: "manual",
    pdfOrigin: "export",
    auditMode: "official",
    catalogTerm: null,
  };
  const programs = ["AU2025", "AU2026"].map((appliedVersion, i) => ({
    id: "program-" + i,
    documentId: "doc-" + i,
    code: "PRIVATE",
    title: "Local Path",
    declaration: "declared",
    appliedVersion,
    catalogTerm: null,
    remainingCredits: 3,
  }));
  const requirements = programs.map((p, i) => ({
    documentId: p.documentId,
    programId: p.id,
    id: "rule-" + i,
    parentId: null,
    title: "Local rule " + i,
    kind: "any",
    reportedStatus: "remaining",
    minimumCredits: null,
    minimumCourses: 1,
    page: null,
    alternatives: [
      { subject: "MATH", number: i ? "2173" : "1152", evidenceRole: "option" },
      { subject: "MATH", number: "1116", evidenceRole: "observation" },
      { subject: "MATH", number: "1130", evidenceRole: "unknown" },
    ],
  }));
  const courses = ["completed", "planned", "in-progress"].map((status, i) => ({
    status,
    evidenceRole: "observation",
    kind: "course",
    subject: "MATH",
    number: ["1151", "2255", "1172"][i],
    id: "taken-" + i,
    credits: 3,
    page: null,
  }));
  return planSchema.parse({
    ...emptyPlan(),
    documents: programs.map((p) => ({ id: p.documentId, ...source })),
    programs,
    requirements,
    semesters: [{ term: "Autumn 2026", reportedCredits: 9, courses }],
  });
}
export function fixtureIndex() {
  const candidates = [
    "1151",
    "1152",
    "2173",
    "2255",
    "1116",
    "1130",
    "1172",
    "3345",
    "4181",
  ].map((catalogNumber, i) => ({
    course: {
      subject: "MATH",
      catalogNumber,
      title: [
        "Calculus I",
        "Calculus II",
        "Engineering Mathematics",
        "Differential Equations",
        "Excursions in Mathematics",
        "College Algebra",
        "Engineering II",
        "Foundations of Higher Mathematics",
        "Advanced Calculus",
      ][i],
      creditsMin: 3,
      creditsMax: 3,
      description:
        {
          1152: "Prereq: MATH 1151.",
          2173: "Prereq: MATH 1172.",
          3345: "Prereq: MATH 9999.",
          4181: "Prereq: Permission of instructor.",
        }[catalogNumber] ?? "Quantitative foundations.",
      academicCareer: "Undergraduate",
      attributes: [],
    },
    count: 2,
    classes: [String(10000 + i), String(20000 + i)],
    teachers: [
      { id: "sample." + i, name: "Professor " + i, section: String(10000 + i) },
    ],
    rating:
      i < 4
        ? {
            score: i === 1 ? 4.62 : 4.1,
            responseCount: 90,
            weightedResponseCount: 64,
            confidence: "high",
            instrument: "SSLE",
            lastTerm: "AU 26",
          }
        : undefined,
    peer:
      i < 5
        ? {
            quality: 4.1,
            reviews: 10,
            difficulty: i === 1 ? 4.8 : 2,
            reports: 10,
          }
        : undefined,
  }));
  return {
    revision: "r",
    terms: [{ code: "1272", label: "Spring 2027" }],
    term: "1272",
    campus: "COL",
    campuses: [{ code: "COL", name: "Columbus" }],
    subjects: [{ code: "MATH", title: "Mathematics" }],
    asOf: "2026-12-03T00:00:00Z",
    favorites: [],
    missing: [],
    candidates,
    next: null,
  };
}
