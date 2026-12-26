import { reportCourses } from "./report-grades.ts";
import { auditRequirement } from "./programs.ts";
import { structuredProgramCode } from "./pdf-rows.ts";
import { academicTitle } from "./academic-text.ts";
import type { Plan, PlanCourse } from "./model.ts";
import type { PdfLine } from "./parser.ts";
// Read an explicit floor, never the adjacent progress or remaining-hours tally.
function creditFloor(line: string) {
  if (/\b(?:not|except|unless)\b/i.test(line)) return null;
  const label = line.replace(/^[–—-]+\s*/, "");
  return (
    label.match(/^(\d{1,3}) Total Degree Hours\b/i) ??
    label.match(
      /^Ohio State Residency Requirement\s*[-–—:]\s*(\d{1,3}) Hours?\b/i,
    ) ??
    label.match(
      /\b(?:minimum(?:\s+of)?|at least)\s+(\d{1,3}(?:\.\d+)?)\s*(?:semester\s+)?(?:credits?|hours?)\b/i,
    )
  );
}

function categoryFor(
  line: string,
): NonNullable<Plan["requirements"][number]["category"]> {
  const categories = [
    ["launch", /launch seminar/i],
    ["writing", /writing|information literacy/i],
    ["math", /math|quantitative|calculus|statistics/i],
    ["arts", /visual|performing|art\/design/i],
    ["history", /historical|cultural/i],
    ["science", /natural science|science courses/i],
    ["social", /social and behavioral/i],
    ["diversity", /race.*ethnicity|gender diversity/i],
    ["citizenship", /citizenship/i],
    ["reflection", /reflection/i],
    ["core", /major core/i],
    ["electives", /elective/i],
    ["survey", /(?:college|university) survey/i],
  ] as const;
  return categories.find(([, pattern]) => pattern.test(line))?.[0] ?? "general";
}
/** Recognize only explicit program labels and narrow numeric requirements; discard all prose. */
export function addProvenance(
  plan: Plan,
  lines: PdfLine[],
  observations: ReadonlyMap<PdfLine, PlanCourse>,
): Plan {
  const documentId = "document-1";
  plan.documents = [
    {
      id: documentId,
      source: plan.source,
      pdfOrigin: plan.pdfOrigin,
      auditMode: plan.auditMode,
      catalogTerm: plan.catalogTerm,
    },
  ];
  let courseIndex = 0;
  for (const semester of plan.semesters) {
    semester.documentId = documentId;
    for (const course of semester.courses) {
      course.id = `course-${++courseIndex}`;
      course.documentId = documentId;
    }
  }
  let program: Plan["programs"][number] | undefined;
  let requirement: Plan["requirements"][number] | undefined;
  const numbered = new Map<string, string>();
  let stack: Array<{ id: string; x: number }> = [];
  const makeProgram = (code: string | null, fresh = false) => {
    const existing =
      !fresh && code ? plan.programs.find((p) => p.code === code) : undefined;
    const p = {
      id: `program-${plan.programs.length + 1}`,
      documentId,
      code,
      declaration: "unknown" as const,
      appliedVersion: null,
      catalogTerm: plan.catalogTerm,
      remainingCredits: null,
    };
    if (!existing) plan.programs.push(p);
    numbered.clear();
    stack = [];
    requirement = undefined;
    return existing ?? p;
  };
  const headingFonts = new Set(
    lines
      .flatMap((l) => l.cells ?? [])
      .filter(
        (c) =>
          c.font &&
          (/[A-Z0-9]+-(?:BA|BS|MN|CT|M2)\b/.test(c.text) ||
            structuredProgramCode(c.text)),
      )
      .map((c) => c.font),
  );
  const ambiguousSlots = new Set<string>();
  const possible = new Map<string, PlanCourse>();
  const unmatched = lines.findIndex((l) =>
    /^(?:No )?Unmatched courses$/i.test(l.text.trim()),
  );
  const excluded = new Set(
    unmatched < 0 ? [] : lines.slice(unmatched).map((l) => observations.get(l)),
  );
  for (const semester of plan.semesters)
    for (const course of semester.courses) {
      if (excluded.has(course) || !course.subject || course.kind !== "course")
        continue;
      const code = course.subject + " " + course.number;
      if (!possible.has(code)) possible.set(code, course);
    }
  let previousAcademicLine = "";
  for (const row of lines) {
    const { text: raw, page, cells } = row;
    const observed = observations.get(row);
    if (row.conditions) {
      if (requirement)
        requirement.auditConditions = {
          ...requirement.auditConditions,
          ...row.conditions,
        };
      continue;
    }
    const line = raw
      .trim()
      .replace(/\s+/g, " ")
      .replace(/^\d{1,2}\s+(?=[A-Za-z])/, "");
    if (
      /@|(?:[a-z0-9-]+\.)+(?:edu|com|org)\/|student\s*(?:name|id)|advisor|https?:/i.test(
        line,
      )
    )
      continue;
    if (/^(?:No )?Unmatched courses$/i.test(line)) break;
    const heading = line.match(
      /^Program\s*:\s*([A-Z][A-Z0-9-]{0,39})(?:\s*\((declared|undeclared)\))?$/,
    );
    if (heading) {
      program = makeProgram(heading[1]);
      if (heading[2])
        program.declaration = heading[2] as "declared" | "undeclared";
      continue;
    }
    if (
      (row.expanded === "program" ||
        ((plan.source === "standard-audit" ||
          plan.source === "compact-audit") &&
          cells?.some((c) => (c.height ?? 0) >= 12))) &&
      /^(?:General World Language Requirement|Civic Literacy|Additional GE|Non-ASC|Courses Listed|General Graduation Requirements)/.test(
        line,
      )
    ) {
      program = makeProgram(null, true);
      program.title = academicTitle(line);
      continue;
    }
    const academicCode = line.match(
      /^(?![A-Z][A-Z&]{1,11}\s+\d{4})(?:[^:]{1,200} - )?([A-Z][A-Z0-9]{1,24}-(?:BA|BS|MN|CT|M2))\s*(?:\((?:not )?declared\)|Only available in Planned View)?$/,
    )?.[1];
    const knownCode =
      structuredProgramCode(line) ??
      academicCode ??
      (/^Computer (?:and|&) Information Science\s*-\s*(?:BA|BS)\s*-?$/i.test(
        line,
      )
        ? "CIS"
        : /^Information Systems(?:\s*-\s*BSBUSADM\s*-?)?$/i.test(line)
          ? "IS"
          : /^(?:New |Legacy )?General Education Requirements\s*(?:-.*)?$/.test(
                line,
              )
            ? "GE"
            : null);
    if (knownCode) {
      if (program?.code !== knownCode) program = makeProgram(knownCode);
      program!.title = academicTitle(
        line
          .replace(/Only available in Planned View|\((?:not )?declared\)/gi, "")
          .trim(),
      );
      if (/\(not declared\)|Only available in Planned View/i.test(line))
        program!.declaration = "undeclared";
      else if (/\(declared\)/i.test(line)) program!.declaration = "declared";
      continue;
    }
    const catalog = line.match(
      /^Catalog Term:\s*((?:Autumn|Spring|Summer)\s*20\d{2})\b/i,
    );
    if (program && catalog) {
      program.catalogTerm = catalog[1].replace(/\s/g, "");
      continue;
    }
    const version = line.match(
      /\bApplied\s+Version\s*:?\s*((?:AU|SP|SU)\s*20\d{2})\b/i,
    );
    if (version) {
      if (
        !program ||
        (program.appliedVersion !== null &&
          program.appliedVersion !==
            version[1].replace(/\s/g, "").toUpperCase())
      )
        program = makeProgram(program?.code ?? null, true);
      program.appliedVersion = version[1].replace(/\s/g, "").toUpperCase();
      continue;
    }
    const remaining = line.match(
      /^Remaining Credits\s*:\s*(\d{1,3}(?:\.\d+)?)$/i,
    );
    if (remaining && program) {
      program.remainingCredits = Number(remaining[1]);
      continue;
    }
    if (
      !observed &&
      plan.source === "expanded-audit" &&
      (headingFonts.size || row.expanded) &&
      program
    ) {
      const headingCells = row.expanded
        ? row.expanded === "heading" || row.expanded === "leaf"
          ? (cells ?? [])
          : []
        : (cells ?? []).filter(
            (c) =>
              c.font &&
              headingFonts.has(c.font) &&
              /[A-Za-z]/.test(c.text) &&
              !/^(?:Applied Version|Catalog Term|PGPA|Undergraduate|Last computed)/i.test(
                c.text,
              ),
          );
      if (headingCells.length && !/Only available in Planned View/.test(line)) {
        const x = headingCells[0].x;
        const title = academicTitle(headingCells.map((c) => c.text).join(" "));
        if (title && /^[A-Z0-9]/.test(title)) {
          while (stack.length && stack.at(-1)!.x >= x - 2) stack.pop();
          requirement = {
            id: `requirement-${plan.requirements.length + 1}`,
            documentId,
            programId: program.id,
            parentId: stack.at(-1)?.id ?? null,
            hierarchyReviewed: true,
            title,
            category: categoryFor(title),
            kind: "unknown",
            minimumCredits: null,
            minimumCourses: null,
            alternatives: [],
            page,
          };
          if (row.expanded === "leaf") {
            requirement.kind = "courses";
            requirement.minimumCourses = 1;
            requirement.alternatives = reportCourses(title).map((m) => ({
              subject: m[1],
              number: m[2],
              evidenceRole: "option",
            }));
          }
          const minimumGpa = /^([0-4](?:\.\d+)?) GPA (?:Required|[-–])/i.exec(
            title,
          );
          if (minimumGpa && Number(minimumGpa[1]) <= 4)
            requirement.auditConditions = { gpa: Number(minimumGpa[1]) };
          const hours = creditFloor(title);
          if (hours) {
            requirement.kind = "credits";
            requirement.minimumCredits = Number(hours[1]);
          }
          plan.requirements.push(requirement);
          stack.push({ id: requirement.id, x });
        }
        continue;
      }
      if (/^(?:Fulfill (?:all|any)|Take at least)/i.test(line)) {
        if (requirement) {
          const credits = line.match(/at least (\d+(?:\.\d+)?) hours?/i);
          const courses = line.match(/at least (\d+) courses?/i);
          requirement.kind = credits
            ? "credits"
            : courses
              ? "courses"
              : /Fulfill all/i.test(line)
                ? "all"
                : "any";
          requirement.minimumCredits = credits
            ? Number(credits[1])
            : requirement.minimumCredits;
          requirement.minimumCourses = courses
            ? Number(courses[1])
            : requirement.minimumCourses;
        }
        continue;
      }
    }
    if (row.expanded === "attempt" && !observed) {
      if (
        row.reportedTerm &&
        requirement &&
        !ambiguousSlots.has(requirement.id)
      ) {
        if (
          requirement.reportedTerm &&
          requirement.reportedTerm !== row.reportedTerm
        ) {
          ambiguousSlots.add(requirement.id);
          delete requirement.reportedTerm;
        } else requirement.reportedTerm = row.reportedTerm;
      }
      continue;
    }
    const marker = line.match(/^Requirement\s+(\d+(?:\.\d+)*)\s*:\s*(.*)$/i);
    if (marker) {
      program ??= makeProgram(null);
      const parentNumber = marker[1].split(".").slice(0, -1).join(".");
      const credit = marker[2].match(
        /^Minimum\s+(\d{1,3}(?:\.\d+)?)\s+credits?$/i,
      );
      const count = marker[2].match(/^Choose\s+(\d{1,2})\s+courses?$/i);
      requirement = {
        id: `requirement-${plan.requirements.length + 1}`,
        documentId,
        programId: program.id,
        parentId: numbered.get(parentNumber) ?? null,
        title: academicTitle(marker[2]),
        category: categoryFor(line),
        kind: credit
          ? "credits"
          : count
            ? "courses"
            : /^All of$/i.test(marker[2])
              ? "all"
              : /^Any of$/i.test(marker[2])
                ? "any"
                : "unknown",
        minimumCredits: credit ? Number(credit[1]) : null,
        minimumCourses: count ? Number(count[1]) : null,
        alternatives: [],
        page,
      };
      plan.requirements.push(requirement);
      numbered.set(marker[1], requirement.id);
      continue;
    }
    const standard =
      plan.source === "standard-audit" || plan.source === "compact-audit";
    const dashes = line.match(/^([–—-]{2,})\s*(.+)/);
    if (
      standard &&
      !/^[-–—]+\s*Placeholder:/i.test(line) &&
      // A dashed course heading is a sibling, except in the attendance
      // breakdown of total-credit and residency checks.
      (!observed ||
        /\((?:through|Courses:|Milestones:)/i.test(line) ||
        (dashes &&
          plan.source === "standard-audit" &&
          program?.code &&
          program.code !== "GE")) &&
      (dashes ||
        /\((?:Courses|Milestones):\s*\(/i.test(line) ||
        /^(?:[A-Z][A-Z&]+ \d{4}|.+\(through )/.test(line)) &&
      !/^Courses:/i.test(line)
    ) {
      program ??= makeProgram(null);
      const depth = dashes ? Math.floor(dashes[1].length / 2) : 0;
      while (stack.length && stack[stack.length - 1].x >= depth) stack.pop();
      const credit = creditFloor(line);
      const countClause = line.match(
        /(?:at least|minimum(?: of)?)\s+(\d{1,2})\s+courses?/i,
      );
      // Progress totals can count branches. Only an explicit minimum is a rule.
      const minimumCourses = countClause ? Number(countClause[1]) : null;
      const codes = reportCourses(line);
      requirement = {
        id: `requirement-${plan.requirements.length + 1}`,
        documentId,
        programId: program.id,
        parentId: stack.at(-1)?.id ?? null,
        hierarchyReviewed: true,
        title: academicTitle(
          line
            .replace(/^[–—-]+\s*/, "")
            .split(
              /\s*\((?:through|Courses:|Milestones:|\d+(?:\.\d+)?\s*hours?)/i,
            )[0]
            .replace(/\s+(?:Autumn|Spring|Summer)\s*['’]?\d{2,4}.*$/, ""),
        ),
        ...(row.reportedTerm && { reportedTerm: row.reportedTerm }),
        reportedStatus: /\b[1-9]\d* remaining\b|\bremaining$/.test(line)
          ? "remaining"
          : /\b[1-9]\d* planned\b|through placeholder|PLANNED FOR/i.test(line)
            ? "planned"
            : /\b[1-9]\d* in progress\b|\bcurrently taking\b/i.test(line)
              ? "in-progress"
              : /\b[1-9]\d* taken\b/.test(line) ||
                  (observed?.status === "completed" &&
                    /\b(?:K[ABCD]|EM)\s*\)*$/.test(line))
                ? "completed"
                : undefined,
        category: categoryFor(line),
        kind: credit ? "credits" : codes.length === 1 ? "courses" : "unknown",
        minimumCredits: credit ? Number(credit[1]) : null,
        minimumCourses:
          minimumCourses ?? (!credit && codes.length === 1 ? 1 : null),
        alternatives: [],
        page,
      };
      plan.requirements.push(requirement);
      stack.push({ id: requirement.id, x: depth });
    }
    if (
      !observed &&
      plan.source === "expanded-audit" &&
      !/^(?:Take |Fulfill |Course with|Courses:|Courses Progress|Applied Version|Catalog Term)|\bHOURS\b|\bCURRENTLY TAKING\b|\bTAKEN IN\b|\bTRANSFERRED\b|\bPLANNED FOR\b|\bhidden unless taken\b|^\d+\s*$/.test(
        line,
      ) &&
      !/\bthrough|\bconstraint|\bdouble.count|^The |^This |^You |^Each /i.test(
        line,
      )
    ) {
      previousAcademicLine = line;
    }
    // Text-only fallback retains numeric clauses with unresolved hierarchy.
    // Geometry-backed report headings above establish hierarchy automatically.
    if (
      !observed &&
      plan.source === "expanded-audit" &&
      !row.expanded &&
      !headingFonts.size &&
      !/\b(?:not|except|unless)\b/i.test(line)
    ) {
      const credit = line.match(
        /\b(?:minimum(?:\s+of)?|at least)\s+(\d{1,3}(?:\.\d+)?)\s*(?:credits?|hours?|h)\b/i,
      );
      const count = line.match(
        /\b(?:minimum(?:\s+of)?|at least)\s+(\d{1,2})\s+courses?\b/i,
      );
      const group = line.match(/\b(all|any) of\b/i);
      if (credit || count || group) {
        program ??= makeProgram(null);
        const x = cells?.find((c) => /[A-Za-z]/.test(c.text))?.x ?? 0;
        while (stack.length && stack[stack.length - 1].x >= x) stack.pop();
        requirement = {
          id: `requirement-${plan.requirements.length + 1}`,
          documentId,
          programId: program.id,
          parentId: stack.at(-1)?.id ?? null,
          hierarchyReviewed: false,
          title: academicTitle(previousAcademicLine),
          category: categoryFor(line),
          kind: credit
            ? "credits"
            : count
              ? "courses"
              : group?.[1].toLowerCase() === "all"
                ? "all"
                : "any",
          minimumCredits: credit ? Number(credit[1]) : null,
          minimumCourses: count ? Number(count[1]) : null,
          alternatives: [],
          page,
        };
        plan.requirements.push(requirement);
        if (group) stack.push({ id: requirement.id, x });
        continue;
      }
    }
    if (
      requirement &&
      !/^[-–—]+\s*Placeholder:/i.test(line) &&
      !/transferred from|transfer note|SOURCE_|hidden unless taken|^Course with an attribute|^Excluded/i.test(
        line,
      )
    ) {
      for (const m of reportCourses(line)) {
        const observation =
          observed?.subject === m[1] && observed.number === m[2];
        const evidenceRole = observation ? "observation" : "option";
        const alternative = requirement.alternatives.find(
          (a) => a.subject === m[1] && a.number === m[2],
        );
        if (!alternative)
          requirement.alternatives.push({
            subject: m[1],
            number: m[2],
            evidenceRole,
          });
        else if (evidenceRole === "option") alternative.evidenceRole = "option";
        // Keep unconfirmed choices for review, including repeated mentions.
        // Only the line carrying the actual attempt can confirm its link.
        const match = observation ? observed : possible.get(m[1] + " " + m[2]);
        if (!match?.id) continue;
        const linked = plan.allocations.find(
          (a) => a.courseId === match.id && a.requirementId === requirement!.id,
        );
        if (linked) linked.confirmed ||= observation;
        else
          plan.allocations.push({
            courseId: match.id,
            requirementId: requirement.id,
            confirmed: observation,
          });
      }
    }
  }
  if (
    plan.source === "standard-audit" &&
    plan.programs.some((p) => p.declaration === "undeclared")
  ) {
    for (const p of plan.programs) {
      if (
        p.code &&
        p.code !== "GE" &&
        p.declaration === "unknown" &&
        plan.requirements.some((r) => r.programId === p.id)
      ) {
        p.declaration = "declared";
      }
    }
  }
  plan.requirements = plan.requirements.map((r) => auditRequirement(plan, r));
  return plan;
}
