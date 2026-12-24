import {
  privateReportLabel,
  reportCourses,
  termLabel,
} from "./report-grades.ts";
import { planSchema, type Plan } from "./model.ts";

type Rule = Plan["requirements"][number];
const identity =
  /\b(?:student|instructor|professor|advis(?:or|er|ing)|name|id|buckeye id|buckid|osuid|netid|username|emplid|ssn|dob|e-?mail|mobile|phone|contact|dr|mr|mrs|ms)\b/i;
function publicOption(course: Rule["alternatives"][number]) {
  return (
    course.evidenceRole === "option" &&
    !termLabel(course.subject) &&
    !identity.test(course.subject)
  );
}

// A previous import may have treated a progress summary or an individual's
// override as an ordinary heading. Its descendants are not generic options.
function personalBranch(label = "") {
  return (
    privateReportLabel(label) ||
    identity.test(label) ||
    /\b(?:unmatched|exceptions?|waiv(?:e|er|ed|ers)|exempt(?:ed|ion)?|substitut(?:e|ion|ions|ed)|override|petition|approved|granted|adjustments?|individual|personal|notes?|prepared for|printed by|last computed)\b/i.test(
      label,
    ) ||
    /\b(?:undeclared|declared|declaration|planned|intended|registered|enrolled|satisfied|unsatisfied|completed|incomplete|in[ -]progress|remaining|earned|taken|attempted|accepted|applied to|through|class standings?|[pc]?gpa|progress)\b/i.test(
      label,
    ) ||
    /\b(?:spring|summer|autumn|fall|AU|SP|SU)\s*['’]?(?:\d{2}|20\d{2})\b|\b\d+(?:\.\d+)?\s*(?:%|(?:of|\/)\s*\d)|\b[a-z]+\.\d+\b/i.test(
      label,
    ) ||
    /(?:\s|:|\()(?:[A-F][+−–-]?|EM|K[ABCD]?|EN|NP|PA|IP|NG|IX|W)\)?$|(?:hours?\)|credits?\)|:)\s*I\)?$/.test(
      label,
    ) ||
    /姓名|学号|例外|豁免|免修|替代|申报|成绩/.test(label)
  );
}

function neutralTitle(rule: Rule, options: Set<string>) {
  const { title } = rule;
  if (!title) return;
  // Only retain a course heading backed by a printed option, or a neutral
  // structural heading. Other free text stays in the private plan.
  if (
    /^(?:(?:general|education|requirements?|world|language|major|minor|core|foundations?|writing|electives?|themes?|literacy|civic|capstone|choose|all|any|of|minimum|at|least|credits?|hours?|courses?|\d{1,3}(?:\.\d+)?(?=\s+(?:hours?|credits?|courses?)\b))(?:\s+|$))+$/i.test(
      title,
    )
  )
    return title;
  const headings = reportCourses(title);
  if (
    headings[0]?.index === 0 &&
    headings.length === 1 &&
    options.has(headings[0][0]) &&
    /^(?: [A-Za-z&'-]+)*$/.test(title.slice(headings[0][0].length))
  )
    return title;
}

/** Copy academic requirements only. A template has no student progress or course attempts. */
export function genericRequirementTemplates(input: unknown) {
  const plan = planSchema.parse(input);
  const sources = new Set(
    plan.documents
      .filter((d) => !d.transferTranscript && d.source.endsWith("-audit"))
      .map((d) => d.id),
  );
  return plan.programs
    .filter(
      (program) =>
        program.code &&
        !program.reference &&
        sources.has(program.documentId) &&
        !/\d{6}|(?:STUDENT|BUCKID|OSUID|NETID|EMAIL|EMPLID|USERNAME|DECLARED|PLANNED|INTENDED)/.test(
          program.code,
        ),
    )
    .flatMap((program) => {
      const programRules = plan.requirements.filter(
        (rule) => rule.programId === program.id,
      );
      const byId = new Map(programRules.map((rule) => [rule.id, rule]));
      const excluded = new Set(
        // Redaction can remove the only evidence of a private exception.
        // Do not promote children of an unclassified branch.
        programRules.filter(
          (rule) => !rule.title || personalBranch(rule.title),
        ),
      );
      const requirements = programRules.filter((rule) => {
        let node: typeof rule | undefined = rule;
        while (node) {
          if (excluded.has(node)) return false;
          node = node.parentId ? byId.get(node.parentId) : undefined;
        }
        return true;
      });
      if (!requirements.length) return [];
      // Standard exports can put the option on the following sibling rule.
      const options = new Set(
        requirements.flatMap((r) =>
          r.alternatives
            .filter(publicOption)
            .map((a) => a.subject + " " + a.number),
        ),
      );
      const ids = new Map(
        requirements.map((rule, index) => [rule.id, `r${index + 1}`]),
      );
      return [
        {
          programCode: program.code!,
          // Program headings can include declaration, status, or owner text.
          title: undefined,
          appliedVersion: program.appliedVersion,
          catalogTerm: program.catalogTerm,
          requirements: requirements.map((rule) => ({
            id: ids.get(rule.id)!,
            parentId: rule.parentId ? (ids.get(rule.parentId) ?? null) : null,
            title: neutralTitle(rule, options),
            kind: rule.kind,
            category: rule.category,
            minimumCredits: rule.minimumCredits,
            minimumCourses: rule.minimumCourses,
            alternatives: rule.alternatives
              .filter(publicOption)
              .map((course) => ({
                subject: course.subject,
                number: course.number,
                evidenceRole: "option" as const,
              })),
          })),
        },
      ];
    });
}
