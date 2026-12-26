import {
  academicRows,
  allocationEvidence,
  disputedAttempts,
} from "./academic-evidence.ts";
import { resultPlan } from "./course-results.ts";
import { areaTitles } from "./degree-attributes.ts";
import { collegeSurveys } from "./degree-branches.ts";
import {
  ascCredential,
  degreePolicy,
  isSplitSurvey,
  isUniversitySurvey,
  auditModes,
  consistentAudit,
  universitySurvey,
} from "./degree-policy.ts";
import {
  degreeCreditKey,
  majorAssignments,
  type DegreeAssignment,
} from "./degree-overlap.ts";
import {
  academicCampus,
  staleDraftScope,
  placedCatalogEvidence,
  semesterCampus,
} from "./schedule.ts";
import { semesterCatalogCode } from "./simulation.ts";
import { campusIndex, exactHours } from "./study-campus.ts";
import type { StudyInput } from "./reference-profile.ts";
import { referenceCareerKey, type Campus } from "./reference-model.ts";
import type { Plan } from "./model.ts";

export const foundations = ["F1", "F2", "F3", "F4", "F5", "F6", "F7"];
export const themes = ["T2", "T3", "T4", "T5", "T6", "T7", "T8"];
export type DegreeState =
  | "completed"
  | "in-progress"
  | "registered"
  | "planned"
  | "suggested"
  | "partial"
  | "missing"
  | "review"
  | "exempt";
export type DegreeRow = {
  key: string;
  tag: string;
  state: DegreeState;
  codes: string[];
  conditional: boolean;
  source: ("audit" | "catalog" | "other-term" | "survey" | "student")[];
};
export type CourseFact = {
  code: string;
  hours: number;
  tags: string[];
  state: DegreeState;
  source: DegreeRow["source"][number];
  major?: boolean | "review";
  exam?: boolean;
  external?: boolean;
  reviewTags?: string[];
  date?: string;
  approved: string[];
};
type Proposal = {
  code: string;
  term: string;
  campus?: Campus;
  observedTerm: string;
  path: string;
};
type Index = ReturnType<typeof campusIndex>;

function assignedAreas(plan: Plan, entry: string, separate: boolean) {
  const seen = new Map<
    string,
    { approved: Set<string>; review: Set<string> }
  >();
  const audits = auditModes(plan);
  const rules = new Map(plan.requirements.map((r) => [r.id, r]));
  const programs = new Map(plan.programs.map((p) => [p.id, p]));
  const records = allocationEvidence(plan);
  const conflicting = new Set<string>();
  for (const semester of plan.semesters) {
    if (!semester.documentId) continue;
    for (const c of semester.courses)
      if (c.id && c.documentId !== semester.documentId) conflicting.add(c.id);
  }
  const outsideNewGE = (label: string) => {
    const version = /\b(AU|SP|SU)\s*(20\d{2})\b/.exec(label);
    if (!version) return false;
    const season = { AU: "8", SP: "2", SU: "4" }[version[1]];
    const term = "1" + version[2].slice(2) + season;
    return term < "1228" || term > entry;
  };
  for (const pair of plan.allocations) {
    if (!pair.confirmed) continue;
    const rule = rules.get(pair.requirementId);
    const c = records.get(pair.courseId);
    if (
      !rule ||
      rule.referenceRule ||
      !c?.subject ||
      !c.number ||
      c.status === "planned" ||
      !rule.hierarchyReviewed ||
      !audits.has(rule.documentId) ||
      rule.documentId !== c.documentId
    )
      continue;
    const p = programs.get(rule.programId);
    if (!p || p.reference || p.documentId !== rule.documentId) continue;
    const label = p.title ?? "";
    const ge =
      p.code === "GE" || /^New General Education Requirements/i.test(label);
    if (
      ge &&
      (/^Legacy General Education Requirements/i.test(label) ||
        outsideNewGE(label) ||
        outsideNewGE(p.appliedVersion ?? ""))
    )
      continue;
    // The BA add-on is a different requirement in the same civic report.
    const civic =
      /^Civic Literacy/i.test(label) &&
      /ASC BA/i.test(label) === separate &&
      /^(?:(?:Ohio|American) )?Civic Literacy\b/i.test(rule.title ?? "") &&
      !/\b(?:extra|additional|non[- ]civic)\b/i.test(rule.title ?? "");
    // BDP can print World Language as a sibling of GE. Require both the
    // explicit section and its course rule; a waiver or note is not a course.
    const language =
      /^(?:General )?World Languages? Requirement\b/i.test(label) &&
      /^(?:General )?World Languages?(?: Requirement)?$/i.test(
        rule.title ?? "",
      );
    const tag = civic
      ? "CIV"
      : language
        ? "F8"
        : ge
          ? areaTitles.find(([, test]) => test.test(rule.title ?? ""))?.[0]
          : undefined;
    if (!tag) continue;
    // An unlabeled or planned report may flag the right bucket for review.
    // Only a consistent official report can certify that assignment.
    const trusted =
      audits.get(rule.documentId) === "official" &&
      !conflicting.has(pair.courseId) &&
      consistentAudit(rule, c);
    if (!seen.has(pair.courseId))
      seen.set(pair.courseId, { approved: new Set(), review: new Set() });
    const area = seen.get(pair.courseId)!;
    (trusted ? area.approved : area.review).add(tag);
  }
  return seen;
}

// Prefer a whole observation. A reviewed allocation overrides an inference
// only when the allocated observation supplies its own credit hours.
function preferObservation(fact: CourseFact, prior: CourseFact | undefined) {
  if (!prior) return true;
  if (fact.hours <= 0) return false;
  if (prior.hours <= 0) return true;
  if (!!fact.approved.length !== !!prior.approved.length)
    return !!fact.approved.length;
  return priority.indexOf(fact.state) < priority.indexOf(prior.state);
}

export function academicFacts(
  input: StudyInput,
  index: Index = campusIndex(input),
): CourseFact[] {
  const { plan, options, tree } = input;
  const goal = options.degree!;
  const assigned = assignedAreas(
    plan,
    goal.entry,
    degreePolicy(tree.program, goal).civicSeparate,
  );
  const facts = new Map<string, { fact: CourseFact; attempt?: string }>();
  const conflicts = disputedAttempts(plan);
  const rows: Pick<
    ReturnType<typeof academicRows>[number],
    "course" | "term" | "semester"
  >[] = academicRows(plan, conflicts);
  // The board can coalesce a second import or a retake. An audit still
  // describes its own observation, never the board's preferred status.
  const visible = new Set(rows.map((row) => row.course.id));
  for (const semester of resultPlan(plan).semesters)
    for (const course of semester.courses) {
      if (!course.id || visible.has(course.id) || !assigned.has(course.id))
        continue;
      const credit =
        semester.creditOrigin === "exam" ||
        semester.creditOrigin === "transfer";
      const term = credit
        ? "credit"
        : ((semester.term ?? course.term)?.replaceAll(" ", "") ?? "unassigned");
      rows.push({ course, term, semester });
    }
  const placements = placedCatalogEvidence(plan);
  const career =
    referenceCareerKey(tree.program) === "LAW" ? "Law" : tree.program.career;
  for (const row of rows) {
    const { course: c, term } = row;
    if (
      !c.subject ||
      !c.number ||
      !["completed", "in-progress", "planned"].includes(c.status)
    )
      continue;
    const code = c.subject + " " + c.number;
    if (conflicts.has(code + "|" + term)) continue;
    const date =
      term === "unassigned" || term === "credit"
        ? undefined
        : semesterCatalogCode(term);
    if (c.status !== "completed" && !date) continue;
    if (date && date > goal.graduation) continue;
    const posted = c.status === "completed" || c.status === "in-progress";
    // Free electives are offered only for credit volume. The saved draft
    // must have the same GE evidence as the unsaved preview.
    if (!posted && c.studySuggestion?.kind === "elective") continue;
    const campus = academicCampus(plan, c, term, row.semester);
    const direct = date ? index.at(code, date, campus) : undefined;
    const exact = direct && direct.status === "fixed" ? direct : null;
    const observed =
      (!exact && !posted && date && index.observed(date, code, campus)) ||
      undefined;
    const projected = observed ? index.at(code, observed, campus) : undefined;
    if (!posted) {
      const proof = c.catalogPlacement;
      if (
        !date ||
        date < options.start ||
        semesterCampus(plan, term) !== index.home(date) ||
        !index.accepts(date, campus, c.draftCampus) ||
        !(exact ?? projected)?.verifiedRules ||
        exactHours(exact ?? projected) === null
      )
        continue;
      if (
        proof &&
        (!c.id ||
          !placements.has(c.id) ||
          proof.career !== career ||
          proof.hours !== exactHours(exact))
      )
        continue;
      if (staleDraftScope(plan, c, term, index.home(date))) continue;
    }
    // For older transcript evidence only, use the intersection across
    // observed identities as a prompt for review. Never grant missing credit.
    const others =
      !exact && !projected && posted
        ? [...(index.offerings.get(code)?.values() ?? [])].filter(
            (r) => r?.status === "fixed",
          )
        : [];
    const stable =
      others[0]?.tags?.filter((t) =>
        others.every((r) => r?.tags?.includes(t)),
      ) ?? [];
    const area = assigned.get(c.id ?? "");
    const approved = [...(area?.approved ?? [])];
    const reviewTags = [...(area?.review ?? [])].filter(
      (t) => !approved.includes(t),
    );
    const tags = [
      ...new Set([
        ...(exact?.tags ?? projected?.tags ?? stable),
        ...approved,
        ...reviewTags,
      ]),
    ];
    const hours = (posted ? c.credits : exactHours(exact ?? projected)) ?? 0;
    const outsideProgram =
      tree.program.campuses.length > 0 &&
      !tree.program.campuses.includes(campus);
    const fact: CourseFact = {
      code,
      hours,
      tags,
      date:
        date ??
        (c.term ? semesterCatalogCode(c.term.replaceAll(" ", "")) : undefined),
      approved,
      ...(reviewTags.length && { reviewTags }),
      ...(row.semester.creditOrigin === "exam" && { exam: true }),
      ...((term === "credit" ||
        row.semester.creditOrigin === "exam" ||
        row.semester.creditOrigin === "transfer") && { external: true }),
      state:
        c.status === "planned" &&
        (c.studySuggestion ||
          outsideProgram ||
          (date && index.awaitingTransfer(date)))
          ? "suggested"
          : c.status === "planned" && c.userStatus === "registered"
            ? "registered"
            : (c.status as DegreeState),
      source:
        exact && (!posted || exactHours(exact) === hours)
          ? "catalog"
          : "other-term",
    };
    const previous = facts.get(code);
    // Two reports can independently confirm CIV and a foundation. Merge
    // only those tags when both observations identify the same attempt.
    const attempt =
      approved.length && hours > 0 && date
        ? [
            date,
            c.status,
            hours,
            campus,
            c.section,
            c.session,
            row.semester.creditOrigin,
          ].join("|")
        : undefined;
    if (attempt && previous?.attempt === attempt) {
      previous.fact.approved = [
        ...new Set([...previous.fact.approved, ...approved]),
      ];
      previous.fact.tags = [...new Set([...previous.fact.tags, ...approved])];
    } else if (preferObservation(fact, previous?.fact)) {
      facts.set(code, { fact, attempt });
    }
  }
  // Apply the audit's GE restriction after merging reports. A CIV report
  // imported first must not leave the other catalog categories available.
  return [...facts.values()].map(({ fact }) => {
    const assignedGE = fact.approved.filter((t) => t !== "CIV");
    if (assignedGE.length)
      fact.tags = fact.tags.filter(
        (t) => !/^(?:F|T|S)\d$/.test(t) || assignedGE.includes(t),
      );
    if (assignedGE.length > 1)
      fact.reviewTags = [...(fact.reviewTags ?? []), ...assignedGE];
    return fact;
  });
}

export function suggestedFact(
  code: string,
  hours: number,
  tags: string[],
  major = false,
): CourseFact {
  return {
    code,
    hours,
    tags,
    source: "catalog",
    state: "suggested",
    major,
    approved: [],
  };
}
export function validLab(lecture: CourseFact, lab: CourseFact) {
  // Only the GEN Foundation pairings. The broader prerequisite list also
  // includes legacy GE courses. The AU21 cutoff is specific to 1121.
  // https://earthsciences.osu.edu/academics/courses/earthsc1200
  return (
    /^EARTHSC (?:1105|1108|1110H?|1121|1151)$/.test(lecture.code) &&
    lab.code === "EARTHSC 1200" &&
    (lecture.code !== "EARTHSC 1121" ||
      !lecture.date ||
      lecture.date >= "1218") &&
    (!lecture.date || !lab.date || lecture.date <= lab.date) &&
    lecture.hours === 3 &&
    lab.hours === 1
  );
}
const priority: DegreeState[] = [
  "completed",
  "in-progress",
  "registered",
  "planned",
  "suggested",
];
const hip = (c: CourseFact) =>
  c.hours === 4 && c.tags.some((t) => /^H[1-4]$/.test(t));
const subject = (c: CourseFact) => c.code.split(" ")[0];

export function evaluateDegree(
  input: StudyInput,
  facts: CourseFact[],
  survey = universitySurvey(input.plan),
): DegreeRow[] {
  const goal = input.options.degree;
  if (!goal) return [];
  const { tree } = input;
  const policy = degreePolicy(tree.program, goal);
  if (!policy.bachelor) return [];
  const rows: DegreeRow[] = [];
  const asc = ascCredential(tree.program);
  const used = new Set<string>();
  // Choose one whole observation per cross-listed identity. Never attach a
  // second listing's tags, status or hours to the selected course.
  const credits = new Set<string>();
  const ranked = [...facts]
    .sort(
      (a, b) =>
        priority.indexOf(a.state) - priority.indexOf(b.state) ||
        Number(!!b.approved.length) - Number(!!a.approved.length) ||
        Number(a.source === "other-term") - Number(b.source === "other-term") ||
        Number(!!b.major) - Number(!!a.major) ||
        a.code.localeCompare(b.code, "en"),
    )
    .filter((c) => {
      const id = degreeCreditKey(c.code);
      if (credits.has(id)) return false;
      credits.add(id);
      return true;
    });
  const foundationEligible = (c: CourseFact, tag: string) =>
    c.tags.includes(tag) &&
    (!asc || c.major !== true || c.approved.includes(tag));
  const needsReview = (c: CourseFact, tag: string) =>
    (c.source === "other-term" && !c.approved.includes(tag)) ||
    c.reviewTags?.includes(tag) ||
    (c.exam && (tag === "F7" || /^T\d$/.test(tag))) ||
    (asc && c.major && foundations.includes(tag)) ||
    (tag === "F5" && c.code === "EARTHSC 1121" && !c.date);
  function add(
    key: string,
    courses: CourseFact[],
    tag = key,
    state?: DegreeState,
  ) {
    const sources = courses.map((c) =>
      c.approved.includes(tag) || c.reviewTags?.includes(tag)
        ? ("audit" as const)
        : c.source,
    );
    // EM is unavailable for Themes. A generic exam origin also cannot
    // distinguish an AP/IB/A-level award (ineligible for REGD).
    // https://asccas.osu.edu/general-education-program/gen-course-submission-materials/new-ge-program-faq
    const unknown = courses.some((c) => c.hours <= 0 || needsReview(c, tag));
    const result: DegreeState =
      state ??
      (!courses.length
        ? "missing"
        : unknown && courses.every((c) => c.state === "completed")
          ? "review"
          : priority[
              Math.max(0, ...courses.map((c) => priority.indexOf(c.state)))
            ]);
    rows.push({
      key,
      tag,
      state: result,
      codes: courses.map((c) => c.code),
      conditional:
        unknown || !["completed", "exempt"].includes(result) || key === "CIV",
      source: sources,
    });
    for (const c of courses) used.add(c.code);
  }
  const offered = collegeSurveys(tree.program);
  const paths = tree.nodes.filter(
    (n) =>
      !n.check &&
      (isUniversitySurvey(n.title) ||
        n.rules.some((r) =>
          r.wording.includes("attribute University Survey Course"),
        )),
  );
  // A completed transfer/exam row with the same code may have won the
  // transcript's deduplication. Use the institutional observation itself.
  let prior: CourseFact | undefined;
  if (survey) {
    const {
      code,
      row: { course, term },
    } = survey;
    const date = term === "unassigned" ? undefined : semesterCatalogCode(term);
    if (course.status === "planned") {
      // A completed external award can own this identity on the board.
      // Recheck the institutional draft against the exact catalog and campus.
      const matches = ranked.some((f) => f.code === code && f.external)
        ? academicFacts({
            ...input,
            plan: {
              ...input.plan,
              semesters: input.plan.semesters.filter(
                (s) =>
                  s.creditOrigin !== "transfer" && s.creditOrigin !== "exam",
              ),
            },
          })
        : ranked;
      prior = matches.find(
        (f) =>
          !f.external &&
          f.code === code &&
          f.date === date &&
          ["planned", "registered", "suggested"].includes(f.state),
      );
    } else if (
      (date ? date <= goal.graduation : course.status === "completed") &&
      (course.status === "completed" || course.status === "in-progress")
    ) {
      prior = {
        code,
        hours: course.credits ?? 0,
        state: course.status,
        source: "survey",
        approved: [],
        tags: [],
      };
    }
  }
  const selected =
    prior ??
    ranked.find(
      (f) =>
        f.state === "suggested" &&
        (offered.includes(f.code) ||
          paths.some(
            (n) =>
              n.options.includes(f.code) ||
              (f.code === "EXP 1100.01" &&
                n.rules.some((r) =>
                  r.wording.includes("attribute University Survey Course"),
                )),
          )),
    );
  // On the split CFAES route a college and department component must
  // come from two distinct branches of this version's all-of rule.
  let parts: CourseFact[] = [];
  if (!selected)
    for (const node of tree.nodes) {
      if (
        node.check ||
        !isSplitSurvey(node.title) ||
        !node.rules.some(
          (r) =>
            r.kind === "anyxof" &&
            r.threshold === 2 &&
            r.comparison === "all" &&
            !r.manual &&
            !r.variable,
        )
      )
        continue;
      const groups = tree.nodes.filter(
        (n) => n.parent === node.path && !n.check,
      );
      if (groups.length !== 2) continue;
      const codes = groups.map(
        (group) =>
          new Set(
            tree.nodes
              .filter(
                (n) =>
                  !n.check &&
                  (n.path === group.path ||
                    n.path.startsWith(group.path + ".")),
              )
              .flatMap((n) => n.options),
          ),
      );
      const college = codes.findIndex(
        (pool) => pool.has("FAES 1100") || pool.has("FAES 1100H"),
      );
      if (college < 0) continue;
      const pair = ranked.filter(
        (f) =>
          !f.external && !f.exam && f.hours === 0.5 && / 1100H?$/.test(f.code),
      );
      const partA = pair.find(
        (f) => codes[college].has(f.code) && f.code.startsWith("FAES "),
      );
      const partB = pair.find(
        (f) => codes[1 - college].has(f.code) && !f.code.startsWith("FAES "),
      );
      const next = [partA, partB].filter((f): f is CourseFact => !!f);
      if (next.length > parts.length) parts = next;
    }
  add(
    "survey",
    selected ? [{ ...selected, source: "survey" }] : parts,
    "survey",
    parts.length === 1
      ? "partial"
      : (prior && !survey?.confirmed) ||
          (!selected && !parts.length && !offered.length && !paths.length)
        ? "review"
        : undefined,
  );
  let civic: CourseFact | undefined;
  if (policy.civic) {
    const choices = ranked.filter(
      (c) => !used.has(c.code) && c.tags.includes("CIV") && c.hours >= 3,
    );
    const chosen = policy.civicSeparate
      ? (choices.find((c) =>
          foundations.some((t) => foundationEligible(c, t)),
        ) ?? choices[0])
      : choices[0];
    const counterpart =
      chosen &&
      ranked.some(
        (f) =>
          !used.has(f.code) &&
          !f.tags.includes("CIV") &&
          f.hours >= 3 &&
          foundations.some(
            (t) => foundationEligible(f, t) && foundationEligible(chosen, t),
          ),
      );
    if (goal.civicExempt) add("CIV", [], "CIV", "exempt");
    else if (!chosen) add("CIV", []);
    else {
      add(
        "CIV",
        [chosen],
        "CIV",
        (chosen.state === "completed" && !chosen.approved.includes("CIV")) ||
          (policy.civicSeparate && !counterpart)
          ? "review"
          : undefined,
      );
      civic = chosen;
    }
  }
  if (!policy.newGE) {
    if (policy.civicSeparate) add("BA", [], "", "review");
    add("legacy", [], "legacy", "review");
    return rows;
  }
  // The Connection Seminar replaced 2601 after SU25 and needs permission.
  const link = ranked.find(
    (c) =>
      !used.has(c.code) &&
      (c.code === "GENED 2601.01" ||
        (c.code === "GENED 2601" && c.date && c.date <= "1254")),
  );
  const bookends = ranked.filter(
    (c) => !used.has(c.code) && !/^GENED 2601(?:\.01)?$/.test(c.code),
  );
  const launch = bookends.find(
    (c) => c.code === "GENED 1201" || c.tags.includes("S1"),
  );
  const reflection = bookends.find(
    (c) => c !== launch && (c.code === "GENED 4001" || c.tags.includes("S2")),
  );
  if ((link || goal.connection) && !launch && !reflection)
    add(
      "connection",
      link ? [link] : [],
      "S1",
      link && !goal.connection ? "review" : undefined,
    );
  else {
    add("S1", launch ? [launch] : []);
    if (policy.embedded && !reflection) {
      const embedded = ranked.find(
        (f) =>
          f.major &&
          /^(?:CSE 591\d|ENGR 59\d{2}|ECE 490\d|MECHENG 49\d{2}|CBE 47\d{2})\b/.test(
            f.code,
          ),
      );
      add("embedded", embedded ? [embedded] : [], "S2", "review");
    } else add("S2", reflection ? [reflection] : []);
  }
  if (policy.language) {
    const courses = ranked.filter(
      (c) => !used.has(c.code) && c.tags.includes("F8"),
    );
    const third = courses.find((f) => / 1103(?:\.|$)/.test(f.code));
    const language =
      third?.code.split(" ")[0] ??
      goal.language ??
      courses[0]?.code.split(" ")[0];
    const selected = courses.filter((f) => subject(f) === language);
    if (third) add("F8", selected);
    else if (goal.language === "proficiency") add("F8", [], "F8", "review");
    else add("F8", selected, "F8", selected.length ? "partial" : "missing");
  }
  // Match the seven foundations independently of input order. Allow a
  // flexible course to move if a second subject can cover its original area.
  const assigned = new Map<string, CourseFact>(),
    owner = new Map<string, string>();
  function assign(tag: string, visiting: Set<string>): boolean {
    if (visiting.has(tag)) return false;
    visiting.add(tag);
    const options = ranked
      .filter(
        (c) =>
          (!used.has(c.code) || c === civic) &&
          foundationEligible(c, tag) &&
          (tag === "F5" ? c.hours >= 4 : c.hours >= 3),
      )
      .sort(
        (a, b) =>
          // A saved tentative CIV course can be backed by an earlier
          // catalog. Keep its GE slot so the second BA course can still
          // fill the *additional* requirement. Never displace an approved
          // report or a posted grade in favor of a forecast.
          (policy.civicSeparate && civic && !civic.approved.includes(tag)
            ? Number(b.approved.includes(tag)) -
                Number(a.approved.includes(tag)) ||
              Number(b.state === "completed" || b.state === "in-progress") -
                Number(a.state === "completed" || a.state === "in-progress") ||
              Number(b === civic) - Number(a === civic)
            : 0) ||
          Number(!!needsReview(a, tag)) - Number(!!needsReview(b, tag)) ||
          Number(b === civic) - Number(a === civic) ||
          Number(b.approved.includes(tag)) - Number(a.approved.includes(tag)) ||
          priority.indexOf(a.state) - priority.indexOf(b.state) ||
          a.tags.length - b.tags.length,
      );
    for (const c of options) {
      const previous = owner.get(c.code);
      if (!previous || assign(previous, visiting)) {
        assigned.set(tag, c);
        owner.set(c.code, tag);
        return true;
      }
    }
    return false;
  }
  for (const key of foundations) assign(key, new Set());
  // A saved placement can outrank a tentative one after reopening. Before
  // requesting another seat, let its original area use a free alternative.
  // Preserve actual attendance, confirmed assignments and the civic slot.
  const area = policy.civicSeparate && civic && owner.get(civic.code);
  if (area) {
    const counterparts = ranked.filter(
      (c) =>
        !used.has(c.code) &&
        c.hours >= 3 &&
        !c.tags.includes("CIV") &&
        foundationEligible(c, area),
    );
    if (!counterparts.some((c) => !owner.has(c.code))) {
      for (const c of counterparts) {
        const from = owner.get(c.code);
        if (
          !from ||
          c.approved.length ||
          !["planned", "suggested"].includes(c.state)
        )
          continue;
        const replacement = ranked.find(
          (other) =>
            !used.has(other.code) &&
            !owner.has(other.code) &&
            foundationEligible(other, from) &&
            other.hours >= (from === "F5" ? 4 : 3) &&
            (!needsReview(other, from) ||
              (other.state === "suggested" &&
                other.source === "other-term" &&
                !other.reviewTags?.length &&
                !other.major &&
                !other.exam)),
        );
        if (!replacement) continue;
        assigned.set(from, replacement);
        owner.delete(c.code);
        owner.set(replacement.code, from);
        break;
      }
    }
  }
  for (const key of foundations) {
    const c = assigned.get(key);
    if (key !== "F5" || c) {
      add(key, c ? [c] : []);
      continue;
    }
    const science = ranked.filter(
      (c) =>
        !owner.has(c.code) &&
        (!used.has(c.code) || c === civic) &&
        foundationEligible(c, "F5"),
    );
    const lecture =
      science.find((c) => science.some((l) => validLab(c, l))) ??
      science.find((c) => c.hours === 3);
    const lab = lecture && science.find((l) => validLab(lecture, l));
    if (lecture && lab) add(key, [lecture, lab]);
    else if (lecture) add(key, [lecture], key, "partial");
    else add(key, []);
  }
  // AU26 BA entry controls the extra college course independently of the
  // state's SP30 graduation threshold. Without a linked area, ask for review.
  if (policy.civicSeparate) {
    const tag = rows.find(
      (r) =>
        foundations.includes(r.key) && civic && r.codes.includes(civic.code),
    )?.key;
    const extra =
      tag &&
      ranked.find(
        (c) =>
          !used.has(c.code) &&
          c.hours >= 3 &&
          foundationEligible(c, tag) &&
          !c.tags.includes("CIV"),
      );
    add("BA", extra ? [extra] : [], tag ?? "", tag ? undefined : "review");
  }
  function themeBundles(tags: string[]) {
    const bundles: {
      tag: string;
      set: CourseFact[];
      partial: boolean;
      score: number;
    }[] = [];
    for (const tag of tags) {
      const candidates = ranked
        .filter(
          (c) =>
            !used.has(c.code) &&
            c.tags.includes(tag) &&
            !c.tags.includes("CIV"),
        )
        .slice(0, 48);
      for (const [i, c] of candidates.entries()) {
        const cost = priority.indexOf(c.state);
        if (hip(c))
          bundles.push({ tag, set: [c], partial: false, score: cost * 3 });
        if (c.hours !== 3) continue;
        bundles.push({ tag, set: [c], partial: true, score: 40 + cost });
        for (const d of candidates.slice(i + 1)) {
          if (
            d.hours !== 3 ||
            subject(d) === subject(c) ||
            (d.major && c.major)
          )
            continue;
          bundles.push({
            tag,
            set: [c, d],
            partial: false,
            score: cost + priority.indexOf(d.state) * 2 + 1,
          });
        }
      }
    }
    bundles.push({ tag: tags[0], set: [], partial: false, score: 64 });
    return bundles.sort((a, b) => a.score - b.score);
  }
  // A dual-tag course may be the only way to complete the student-choice
  // pair. Compare disjoint bundles jointly, preserving the strongest
  // evidence first on ties. The empty fallback always yields a solution.
  const civics = themeBundles(["T1"]);
  const choices = themeBundles(
    goal.theme && themes.includes(goal.theme) ? [goal.theme] : themes,
  );
  let score = Infinity,
    first = civics[0],
    second = choices[0];
  for (const a of civics) {
    if (a.score + choices[0].score >= score) break;
    const b = choices.find((q) => q.set.every((f) => !a.set.includes(f)))!;
    if (a.score + b.score >= score) continue;
    score = a.score + b.score;
    first = a;
    second = b;
  }
  add("T1", first.set, first.tag, first.partial ? "partial" : undefined);
  add("choice", second.set, second.tag, second.partial ? "partial" : undefined);
  return rows;
}

export function checkDegree(
  input: StudyInput,
  picks: Proposal[] = [],
  matched: DegreeAssignment[] = [],
  index = campusIndex(input),
) {
  if (
    !input.options.degree ||
    !degreePolicy(input.tree.program, input.options.degree).bachelor
  )
    return [];
  const existing = academicFacts(input, index);
  const major = majorAssignments(
    input.tree,
    input.plan,
  )([...matched, ...picks]);
  for (const f of existing) f.major = major(f.code);
  for (const p of picks) {
    if (p.path.startsWith("degree/elective/")) continue;
    const row = index.at(
      p.code,
      p.observedTerm,
      p.campus ?? index.home(p.term),
    );
    const hours = exactHours(row);
    if (
      hours === null ||
      !row?.verifiedRules ||
      existing.some((f) => f.code === p.code)
    )
      continue;
    existing.push({
      ...suggestedFact(p.code, hours, row.tags ?? []),
      major: major(p.code),
      date: p.term,
    });
  }
  return evaluateDegree(input, existing);
}
