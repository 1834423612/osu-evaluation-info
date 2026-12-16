import type { Plan, PlanCourse } from "./model.ts";
import type { Campus, RefProgram } from "./reference-model.ts";
import { academicRows, disputedAttempts } from "./academic-evidence.ts";
import { currentSemester, semesterCampus } from "./workspace.ts";
import { semesterCatalogCode } from "./simulation.ts";

export type DegreeGoal = {
  entry: string;
  graduation: string;
  /** Official admission and intended program are separate decisions. */
  admission: "pending" | "admitted" | string;
  education: "auto" | "new" | "legacy";
  theme?: string;
  tracks?: Record<string, string>;
  connection?: boolean;
  campusApproved?: boolean;
  civicExempt?: boolean;
  language?: string;
  recentEarthScience?: boolean;
  target?: number;
  pace?: import("./study-preferences.ts").Pace;
  entryReady?: boolean;
  complete?: boolean;
  interests?: string[];
};

export function planningHorizon(start: string, count: number, summer: boolean) {
  if (
    !/^1\d{2}[248]$/.test(start) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 12
  )
    throw Error("invalid_horizon");
  const years = Number(start.slice(1, 3));
  const periods: string[] = [];
  for (let year = years; year <= 99 && periods.length < count; year++) {
    for (const n of [2, 4, 8]) {
      const term = "1" + String(year).padStart(2, "0") + n;
      if (term < start || (!summer && n === 4 && term !== start)) continue;
      periods.push(term);
      if (periods.length === count) break;
    }
  }
  if (periods.length !== count) throw Error("invalid_horizon");
  return periods;
}
export function periodLabel(term: string) {
  const season = (
    { 2: "Spring", 4: "Summer", 8: "Autumn" } as Record<string, string>
  )[term[3]];
  if (!season || !/^1\d{2}[248]$/.test(term)) throw Error("invalid_period");
  return season + "20" + term.slice(1, 3);
}

export function guideTerms(start: string, graduation: string, summer: boolean) {
  if (
    !/^1\d{2}[248]$/.test(start) ||
    !/^1\d{2}[248]$/.test(graduation) ||
    graduation < start
  )
    return [];
  const options = planningHorizon(start, 12, summer);
  const last = options.indexOf(graduation);
  return last >= 0 ? options.slice(0, last + 1) : [];
}
const term = (s: string | null | undefined) =>
  s && /^(?:Autumn|Spring|Summer) ?20\d{2}$/.test(s)
    ? semesterCatalogCode(s.replaceAll(" ", ""))
    : null;
export function defaultGraduation(entry: string, start: string) {
  const expected = planningHorizon(entry, 8, false)[7];
  return expected >= start ? expected : planningHorizon(start, 2, false)[1];
}
export function defaultTimeline(plan: Plan, now = new Date()) {
  const rows = academicRows(plan);
  const current = semesterCatalogCode(currentSemester(now));
  const reported = [
    ...new Set(
      [...plan.documents, ...plan.programs].flatMap(
        (p) => term(p.catalogTerm) ?? [],
      ),
    ),
  ].sort();
  const enrolled = rows
    .flatMap((r) =>
      (r.course.status === "in-progress" || r.course.status === "completed") &&
      r.semester.creditOrigin !== "unknown"
        ? (term(r.term) ?? [])
        : [],
    )
    .sort();
  const placed = rows
    .flatMap((r) => (r.course.status === "planned" ? (term(r.term) ?? []) : []))
    .sort();
  const recorded = term(plan.catalogTerm) ?? reported[0] ?? enrolled[0];
  const first = placed.find(
    (t) =>
      t >= current &&
      !(t === current && enrolled.includes(t)) &&
      (t[3] !== "4" ||
        rows.some(
          (r) => term(r.term) === t && r.course.userStatus === "registered",
        )),
  );
  const next = planningHorizon(current, 2, false)[1];
  const start =
    first && first <= next
      ? first
      : recorded && recorded > current
        ? recorded
        : enrolled.includes(current) ||
            rows.some(
              (r) =>
                r.course.status === "completed" && term(r.term) === current,
            )
          ? next
          : current[3] === "4"
            ? next
            : current;
  const entry = recorded && recorded <= start ? recorded : start;
  const preferred = [
    periodLabel(start),
    ...enrolled.reverse().map(periodLabel),
    periodLabel(entry),
  ].find(
    (t) =>
      plan.schedule.campuses?.[t] ||
      plan.semesters.some((s) => s.term?.replaceAll(" ", "") === t && s.campus),
  );
  const campus: Campus = semesterCampus(plan, preferred ?? periodLabel(start));
  return { entry, start, graduation: defaultGraduation(entry, start), campus };
}

// The ASC BA and BS handouts name the specific credentials they cover.
// Professional arts degrees in the same college have separate rules.
export function ascCredential(p: RefProgram) {
  if (!/^Arts (?:and|&) Sciences$/i.test(p.college)) return null;
  const degree = p.degree?.trim() || p.code.split("-").at(-1) || "";
  if (/^(?:BAJ?|Bachelor of Arts(?: in Journalism)?)$/i.test(degree))
    return "BA";
  if (
    /^(?:BS|Bachelor of Science(?: in (?:Atmospheric Sciences|Geographic Information Science))?|B S (?:in Atmospheric Sciences|Geographic Information Sci))$/i.test(
      degree,
    )
  )
    return "BS";
  return null;
}

/** BDP degree names are registrar abbreviations, including "Bach of Sci",
 * "Bac Sci", "B S" and upper-case degree codes. A major code alone is not
 * evidence of the credential except for the documented regional BSET. */
export function isBachelorProgram(p: RefProgram) {
  if (p.career !== "UGRD" || p.category !== "major") return false;
  const name = p.degree?.trim();
  return name
    ? /^(?:B(?:ac(?:h(?:elor)?|calaureate)?)?|B[A-Z]{1,8})\b/.test(name)
    : p.college === "Engineering" && p.code === "ENGTECH-BS";
}
export function degreePolicy(p: RefProgram, goal: DegreeGoal) {
  const bachelor = isBachelorProgram(p);
  const asc = /arts and sciences|arts & sciences/i.test(p.college);
  const credential = ascCredential(p);
  return {
    bachelor,
    newGE:
      bachelor &&
      (goal.education === "new" ||
        (goal.education === "auto" && goal.entry >= "1228")),
    civic: bachelor && goal.graduation >= "1302",
    civicSeparate: credential === "BA" && goal.entry >= "1268",
    language: !!credential,
    embedded:
      // Aviation lists GENED 4001 separately on both the older and
      // AU26 flight/non-flight curricula, unlike the engineering capstones.
      (p.college === "Engineering" &&
        p.degree !== "Bachelor of Arts" &&
        p.code !== "AVIATIO-BS") ||
      p.code === "CPTRINF-BS",
    reflection: /^(?:HIMS|HSPROG|MEDLBS|MLTMLS|RADDCP|RADSCI|RESPTHR)-BS$/.test(
      p.code,
    )
      ? "HTHRHSC 4001"
      : "GENED 4001",
    fisherChange:
      bachelor &&
      p.college === "Business" &&
      (goal.admission === "pending"
        ? goal.graduation >= "1278"
        : goal.admission !== "admitted" && goal.admission >= "1278"),
    asc,
  };
}

/** This group takes a pair of half-credit courses. It cannot be
 * individually satisfied by substituting a transfer or one 1100. */
export function isSplitSurvey(title: string) {
  return /^CFAES Survey Courses$/i.test(title.trim());
}
export function isUniversitySurvey(title: string) {
  if (isSplitSurvey(title)) return false;
  return /^(?:(?:University|College|CFAES|ATI|College of Business) )?Survey(?: Courses?)?$/i.test(
    title.trim(),
  );
}

export function auditModes(plan: Plan) {
  return new Map(
    plan.documents
      .filter((d) =>
        ["standard-audit", "compact-audit", "expanded-audit"].includes(
          d.source,
        ),
      )
      .map((d) => [d.id, d.auditMode]),
  );
}

/** A confirmation is local to one report and the actual observed course.
 * Do not silently substitute a different decimal or an unreported attempt. */
export function consistentAudit(
  rule: Plan["requirements"][number],
  course: PlanCourse,
) {
  return (
    rule.documentId === course.documentId &&
    (!rule.reportedStatus || rule.reportedStatus === course.status) &&
    (!rule.alternatives.length ||
      rule.alternatives.some(
        (a) => a.subject === course.subject && a.number === course.number,
      ))
  );
}

// Only complete institutional Survey courses belong here. The CFAES
// half-credit pair is handled by the selected audit's two distinct leaves.
// EHE's live title is "Introduction to Education & Human Ecology...".
// https://ehe.osu.edu/current-ehe-undergraduate-students/advising-basics/orientation
const institutionalSurvey =
  /^(?:EXP 1100\.0(?:1[EH]?|2)|BUSADM 1100H?|ARTSSCI 1100\.(?:01H?|04|06|07|09|10|11|14|15)|ENGR 1100\.(?:01|02|15)|HTHRHSC 1100\.0(?:1H?|2)|(?:NRO|ENR|EHE|PUBHLTH) 1100H?|(?:NURSING|BIOMSCI|DENTHYG|KNOW|PHR|PUBAFRS|SOCWORK) 1100)$/;

/** A number alone cannot establish a survey. Use an explicit BDP assignment
 * or the OSU Exploration/college survey identity. A transfer section named
 * "Survey - Transfer" is still an institutional course, not external credit. */
export function universitySurvey(
  plan: Plan,
  evidence?: { rows: ReturnType<typeof academicRows>; conflicts: Set<string> },
) {
  const disputes = evidence?.conflicts ?? disputedAttempts(plan);
  const rows = evidence?.rows ?? academicRows(plan, disputes);
  const audits = auditModes(plan);
  const programs = new Map(
    plan.programs
      .filter((p) => !p.reference && audits.get(p.documentId) === "official")
      .map((p) => [p.id, p.documentId]),
  );
  const assigned = new Map(
    plan.requirements
      .filter(
        (r) =>
          !r.referenceRule &&
          isUniversitySurvey(r.title ?? "") &&
          r.hierarchyReviewed &&
          programs.get(r.programId) === r.documentId,
      )
      .map((r) => [r.id, r]),
  );
  const links = new Map<string, Plan["requirements"]>();
  for (const a of plan.allocations) {
    const rule = assigned.get(a.requirementId);
    if (!a.confirmed || !rule) continue;
    if (!links.has(a.courseId)) links.set(a.courseId, []);
    links.get(a.courseId)!.push(rule);
  }
  // A same-code transfer can outrank a current institutional course on the
  // board. Re-evaluate those identities without external awards for Survey.
  // https://www.ugeducation.osu.edu/academics/degree-components
  const identity = (r: (typeof rows)[number]) =>
    r.course.subject + " " + r.course.number;
  const external = new Set(
    rows.filter((r) => r.term === "credit").map(identity),
  );
  const candidates = external.size
    ? [
        ...rows.filter((r) => !external.has(identity(r))),
        ...academicRows(
          {
            ...plan,
            semesters: plan.semesters.filter(
              (s) => s.creditOrigin !== "transfer" && s.creditOrigin !== "exam",
            ),
          },
          disputes,
        ).filter((r) => external.has(identity(r))),
      ]
    : rows;
  const priority: Record<string, number> = {
    completed: 0,
    "in-progress": 1,
    planned: 2,
  };
  let fallback: {
    code: string;
    row: (typeof rows)[number];
    linked: boolean;
    confirmed: boolean;
  } | null = null;
  for (const row of [...candidates].sort(
    (a, b) =>
      (priority[a.course.status] ?? 4) - (priority[b.course.status] ?? 4),
  )) {
    const c = row.course;
    if (
      row.term === "credit" ||
      row.semester.creditOrigin === "transfer" ||
      row.semester.creditOrigin === "exam" ||
      !c.subject ||
      !c.number ||
      c.subject === "GENED" ||
      !["completed", "in-progress", "planned"].includes(c.status)
    )
      continue;
    const code = c.subject + " " + c.number;
    const disputed = disputes.has(code + "|" + row.term);
    if (!disputed && c.credits != null && c.credits > 0 && c.credits < 1)
      continue;
    const linked =
      !!c.id &&
      !!c.documentId &&
      c.status !== "planned" &&
      (!row.semester.documentId || row.semester.documentId === c.documentId) &&
      !!links.get(c.id)?.some((rule) => consistentAudit(rule, c));
    const known = institutionalSurvey.test(code);
    const named =
      /^1100(?:\.\d{1,2})?H?$/.test(c.number) &&
      /\b(?:University|College|Major|Freshm[ae]n|Exploration|First[- ]Year|Orientation)\b.*\bSurvey\b/i.test(
        c.title ?? "",
      );
    const hours = c.status === "planned" || (c.credits ?? 0) > 0;
    if (linked || known || named) {
      const candidate = {
        code,
        row,
        linked,
        // A proposed OSU section has no earned-credit origin yet. It can
        // identify a survey to recheck, but stays planned or suggested.
        confirmed:
          !disputed &&
          hours &&
          (linked ||
            (known &&
              (row.semester.creditOrigin !== "unknown" ||
                (c.status === "planned" &&
                  !!(c.catalogPlacement || c.studySuggestion))))),
      };
      if (candidate.confirmed) return candidate;
      fallback ??= candidate;
    }
  }
  return fallback;
}
