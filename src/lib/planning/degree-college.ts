import { academicRows, academicStatus } from "./academic-evidence.ts";
import { ascCredential, planningHorizon } from "./degree-policy.ts";
import { artsSheet, professionalArts } from "./degree-targets.ts";
import { degreeCreditKey } from "./degree-overlap.ts";
import { refCodeParts, type RefProgram } from "./reference-model.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import {
  courseCampus,
  placedCatalogEvidence,
  semesterCampus,
} from "./schedule.ts";
import { semesterCatalogCode } from "./simulation.ts";
import { campusIndex, exactHours } from "./study-campus.ts";

// The AU26 handouts cover students first enrolled from AU22. Do not
// extend the currently published rules past the 2026–27 academic year.
// https://artsandsciences.osu.edu/advising/general-education-requirements/new-ge-requirements
const sources = {
  BA: "https://artsandsciences.osu.edu/sites/default/files/2026-08/BA_%28new%29_GE_AU26.pdf",
  BS: "https://artsandsciences.osu.edu/sites/default/files/2026-08/BS_%28new%29_GE_AU26.pdf",
};
function sheet(p: RefProgram, entry: string) {
  if (
    p.hold ||
    p.career !== "UGRD" ||
    p.category !== "major" ||
    !/^1\d{2}[248]$/.test(entry) ||
    entry < "1228" ||
    entry > "1274"
  )
    return null;
  if (professionalArts(p)) return artsSheet;
  const credential = ascCredential(p);
  return credential ? sources[credential] : null;
}

// Deliberately partial. An unlisted subject can still have individual ASC
// approval. A GE tag alone cannot tell us what the student used it for.
// https://artsandsciences.osu.edu/academics/departments-centers
const sciences = new Set(
  "ASTRON BIOCHEM CHEM CSE EARTHSC MATH PHYSICS STAT".split(" "),
);
const arts = new Set(
  (
    "AFAMAST ANTHROP ART ARTEDUC ARTSSCI BIOLOGY CLAS COMM COMPSTD DANCE DESIGN " +
    "ECON EEOB ENGLISH GEOG HISTORY HISTART INTSTDS LINGUIS MICRBIO MOLGEN MUSIC " +
    "PHILOS POLITSC PSYCH SOCIOL SPHHRNG THEATRE WGSST"
  ).split(" "),
);
const languages = new Set(
  (
    "ARABIC ASL BCS CHINESE FRENCH GERMAN GREEK HEBREW HINDI ITALIAN " +
    "JAPANSE KOREAN LATIN MDRNGRK PERSIAN POLISH PORTGSE QUECHUA RUSSIAN SPANISH TURKISH UZBEK"
  ).split(" "),
);

type Eligibility = "likely" | "excluded" | "review";
type Stage = "earned" | "planned" | "forecast";
type Metric = Record<Stage, number> & {
  minimum: number;
  estimated: number;
  review: number;
};
const metric = (minimum: number): Metric => ({
  minimum,
  earned: 0,
  planned: 0,
  forecast: 0,
  review: 0,
  estimated: 0,
});
const round = (n: number) => Number(n.toFixed(3));

function classification(
  code: string,
  assignedGE = false,
): { upper: Eligibility; approved: Eligibility } {
  const parts = refCodeParts(code);
  if (!parts) return { upper: "review", approved: "review" };
  const { subject, number } = parts;
  const n = Number(number.slice(0, 4));
  if (n < 1100 || (subject === "ENGLISH" && n === 1109))
    return { upper: "excluded", approved: "excluded" };
  if (n >= 6000) return { upper: "review", approved: "review" };
  const department = sciences.has(subject);
  const language = languages.has(subject);
  const special =
    department &&
    n >= 2000 &&
    n !== 2194 &&
    !(subject === "EARTHSC" && n === 2911);
  const approved =
    assignedGE ||
    arts.has(subject) ||
    language ||
    (department && (subject !== "CSE" || special)) ||
    (subject === "GENED" && (n === 1201 || n === 4001))
      ? "likely"
      : "review";
  let upper: Eligibility = "excluded";
  if (subject === "GENED" && n === 4001) return { upper, approved };
  if (n >= 3000) upper = approved;
  else if (special || code === "PHILOS 2500") upper = "likely";
  else if (
    n >= 2000 &&
    n !== 2194 &&
    (language || (!department && !arts.has(subject)))
  )
    upper = "review";
  return { upper, approved };
}

/** Ranking hint for one ASC degree. Never grants credit or checks a major's
 * own 3000-level threshold. Unknown programs get no positive preference. */
export function upperDivision(
  program: RefProgram,
  entry: string,
  code: string,
): Eligibility {
  return sheet(program, entry) ? classification(code).upper : "review";
}

type Origin = "exam" | "transfer" | "institutional" | "unknown";
type Attempt = {
  code: string;
  stage: Stage;
  hours: number | null;
  origin?: Origin;
  uncertain?: boolean;
};

/** Single-degree planning estimates. Each category has its own denominator.
 * Transfer/EM credit can count toward a degree but is not regular enrollment.
 * https://registrar.osu.edu/student-hub/transfer-credit/transfer-credit-evaluation/
 * https://registrar.osu.edu/prior-learning-assessment/examination-credit/examination-mark-em-tests/
 */
export function collegeHours(input: StudyInput, preview: StudyPlan) {
  const { options, tree, plan, catalog } = input;
  const goal = options.degree;
  if (!goal || goal.education === "legacy") return null;
  const source = sheet(tree.program, goal.entry);
  if (!source) return null;
  const current =
    preview.publication === catalog.publication &&
    catalog.edition === tree.edition &&
    catalog.programId === tree.program.id &&
    catalog.versionId === tree.version.id;
  const index = campusIndex(input);
  const periods = new Set(
    planningHorizon(options.start, options.count, options.summer),
  );
  const proof = placedCatalogEvidence(plan);
  const attempts = new Map<string, Attempt>();
  const before = new Map<string, number>();
  const priorities = { earned: 3, planned: 2, forecast: 1 };
  function remember(a: Attempt) {
    const id = degreeCreditKey(a.code);
    const old = attempts.get(id);
    if (!old || priorities[a.stage] > priorities[old.stage])
      attempts.set(id, a);
    else if (
      old.stage === a.stage &&
      (old.hours !== a.hours || old.origin !== a.origin)
    ) {
      // Do not choose the larger of two contradictory transcript observations.
      old.hours =
        old.hours === null || a.hours === null
          ? null
          : Math.min(old.hours, a.hours);
      old.uncertain = true;
    }
  }
  // Compare original observations before the board coalesces duplicate
  // imports. A transcript's own units always take precedence over catalog data.
  for (const semester of plan.semesters) {
    const origin = semester.creditOrigin;
    for (const course of semester.courses) {
      const status = academicStatus(course, semester);
      if (status !== "completed" && status !== "in-progress") continue;
      const code = course.subject + " " + course.number;
      const term = (semester.term ?? course.term)?.replaceAll(" ", "");
      const date =
        term && origin !== "transfer" && origin !== "exam"
          ? semesterCatalogCode(term)
          : null;
      if (date ? date > goal.graduation : status === "in-progress") continue;
      if (status === "completed" && (!date || date < options.start)) {
        const id = degreeCreditKey(code);
        before.set(
          id,
          Math.min(before.get(id) ?? Infinity, course.credits ?? 0),
        );
      }
      remember({
        code,
        stage: status === "completed" ? "earned" : "planned",
        hours: course.credits,
        origin: origin ?? (date ? undefined : "unknown"),
      });
    }
  }
  const conflicts = new Set<string>();
  for (const { course, term } of academicRows(plan, conflicts)) {
    if (
      course.status !== "planned" ||
      term === "unassigned" ||
      term === "credit"
    )
      continue;
    const date = semesterCatalogCode(term);
    if (date > goal.graduation || !periods.has(date)) continue;
    const code = course.subject + " " + course.number;
    const campus = courseCampus(plan, course, term);
    const reserved = preview.reservations?.find(
      (r) => r.code === code && r.term === date && r.campus === campus,
    );
    const observed = reserved?.observedTerm ?? date;
    const identity = course.catalogPlacement;
    const draft = course.draftCampus;
    // Resolve the season first. Historical offerings are projected on demand.
    const fixed =
      index.observed(date, code, campus) === observed
        ? index.at(code, observed, campus)
        : undefined;
    const hours = exactHours(fixed);
    const valid =
      current &&
      !conflicts.has(code + "|" + term) &&
      semesterCampus(plan, term) === index.home(date) &&
      index.accepts(date, campus, draft) &&
      (!identity ||
        (course.id &&
          proof.has(course.id) &&
          identity.career === tree.program.career &&
          identity.hours === hours)) &&
      (!draft ||
        (draft.term === term &&
          draft.campus === campus &&
          draft.homeCampus === index.home(date))) &&
      (!course.studySuggestion ||
        (course.studySuggestion.term === term && reserved));
    const tentative = !!reserved || !!course.studySuggestion;
    // An unresolved shorthand reservation is a seat, not a course identity.
    const usable =
      valid && fixed?.verifiedRules && (!reserved || reserved.hours === hours);
    remember({
      code,
      stage: tentative ? "forecast" : "planned",
      hours: usable ? hours : null,
      origin: "institutional",
    });
  }
  for (const pick of preview.picks) {
    if (!periods.has(pick.term) || pick.term > goal.graduation) continue;
    const campus = pick.campus ?? index.home(pick.term);
    const row =
      index.observed(pick.term, pick.code, campus) === pick.observedTerm
        ? index.at(pick.code, pick.observedTerm, campus)
        : undefined;
    const hours = exactHours(row);
    const seasonal = pick.observedTerm !== pick.term;
    const usable =
      current &&
      index.accepts(pick.term, campus, index.visit(pick.code, pick.term)) &&
      row?.verifiedRules &&
      (seasonal
        ? pick.credits === null && pick.estimatedHours === hours
        : pick.credits === hours);
    remember({
      code: pick.code,
      stage: seasonal || pick.conditional ? "forecast" : "planned",
      hours: usable ? hours : null,
      origin: "institutional",
    });
  }

  const assigned = new Set<string>();
  for (const row of preview.degree ?? []) {
    if (
      !current ||
      row.state !== "completed" ||
      row.conditional ||
      !/^(?:S[12]|F[1-8]|T[1-8])$/.test(row.tag)
    )
      continue;
    row.codes.forEach((code, i) => {
      if (row.source[i] === "audit") assigned.add(code);
    });
  }
  const upper = metric(39),
    approved = metric(111),
    regular = metric(30);
  const unknownCodes: string[] = [],
    reviewCodes: string[] = [],
    upperExceptions: string[] = [];
  for (const { code, stage, hours, origin, uncertain } of attempts.values()) {
    if (hours === null || !Number.isFinite(hours) || hours < 0) {
      unknownCodes.push(code);
      continue;
    }
    if (!hours) continue;
    const status = classification(
      code,
      stage === "earned" && assigned.has(code),
    );
    const external = origin === "exam" || origin === "transfer";
    const pending = external || origin === "unknown" || uncertain;
    let review = false;
    const add = (m: Metric, eligibility: Eligibility) => {
      if (eligibility === "excluded") return;
      if (eligibility === "review" || pending) {
        m.review = round(m.review + hours);
        review = true;
      } else {
        m[stage] = round(m[stage] + hours);
        m.estimated = round(m.estimated + hours);
      }
    };
    add(upper, status.upper);
    if (!pending && status.upper === "likely" && / 2\d{3}/.test(code))
      upperExceptions.push(code);
    add(approved, status.approved);
    if (!external && status.approved !== "excluded")
      add(regular, origin === "institutional" ? "likely" : "review");
    if (review) reviewCodes.push(code);
  }
  const identified = [...before.values()].reduce((a, b) => a + b, 0);
  const difference = round(preview.priorCredits - identified);
  return {
    source,
    upper,
    approved,
    regular,
    unknownCodes,
    reviewCodes,
    upperExceptions,
    unallocated: Math.max(0, difference),
    priorConflict: difference < 0,
  };
}
