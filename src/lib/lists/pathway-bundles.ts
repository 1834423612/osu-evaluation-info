import type { CourseEvidence } from "./pathway-schedule.ts";
import type { Observation } from "./substitution-schema.ts";
import type {
  BundleCatalog,
  SubstitutionResult,
  SubstitutionOption,
} from "./substitution-types.ts";

export function bestObservation(
  rows: Observation[],
  term: string,
  campus: string,
) {
  const score = (o: Observation) =>
    (o.campus === campus ? 16 : 0) +
    (o.observed === term ? 8 : 0) +
    (o.observed.at(-1) === term.at(-1) ? 4 : 0) +
    (o.campus === "COL" ? 2 : 0) +
    (o.classes ? 1 : 0);
  return rows.reduce((a, b) => (score(a) > score(b) ? a : b));
}

export function courseEvidenceFor(
  row: Observation,
  ratings?: BundleCatalog["metrics"][string],
): CourseEvidence {
  const { observed, title, rules, tags, credits, classes, distance } = row;
  return {
    seasons: {
      [observed.slice(-1)]: {
        observed,
        title,
        rules,
        tags,
        credits,
        ...(classes && { classes, distance }),
      },
    },
    metrics: [],
    ...(row.campus === "COL" && ratings),
  };
}

export function bundleCourse(
  source: BundleCatalog,
  slot: SubstitutionResult,
  code: string,
) {
  if (source.release !== slot.release || !Object.hasOwn(source.courses, code))
    return;
  const rows = source.courses[code].filter((r) => r.classes);
  if (rows.length) return bestObservation(rows, slot.term, slot.campus);
}

function classify(
  slot: SubstitutionResult,
  codes: string[],
  rows: Observation[],
): Pick<
  SubstitutionOption,
  "status" | "reason" | "reasonZh" | "planningOnly" | "minimumGrade"
> {
  const known = slot.options.find(
    (o) =>
      o.codes.length === codes.length &&
      codes.every((c) => o.codes.includes(c)),
  );
  if (known) return known;
  const rule = slot.bundle!;
  const planningOnly = { status: "planning", planningOnly: true } as const;
  if (rule.kind === "lab")
    return {
      ...planningOnly,
      reason:
        "Natural Sciences requires an approved lab. This combination has no verified lecture and lab match here.",
      reasonZh:
        "自然科学要求认可的实验课。这组课未核实为指定的讲课与实验搭配。",
    };
  if (rule.kind === "theme") {
    if (
      codes.length === 2 &&
      codes.every((c) => rule.themeChoices?.includes(c)) &&
      rows.every((r) => r.credits === 3 && r.department) &&
      rows[0].department !== rows[1].department &&
      codes[0].split(" ")[0] !== codes[1].split(" ")[0]
    )
      return {
        status: "planning",
        reason:
          "Two courses in the same theme. Confirm department and degree restrictions.",
        reasonZh: "同主题的两门课，需核实院系及专业限制。",
      };
    return {
      ...planningOnly,
      reason:
        "A GE theme normally requires one approved 4-credit course or two approved 3-credit courses in different disciplines.",
      reasonZh:
        "通识主题通常要求 1 门获批的 4 学分课，或不同学科各 1 门获批的 3 学分课。",
    };
  }
  const pool = rule.pools.find((p) => codes.every((c) => p.codes.includes(c)));
  if (pool)
    return {
      status: "planning",
      reason:
        "Same degree credit pool. Verify the total, prerequisites and eligibility with your college.",
      reasonZh: "同一专业学分池，须向学院核实总学分、先修及适用资格。",
      ...(pool.grade && { minimumGrade: pool.grade }),
    };
  return {
    ...planningOnly,
    reason:
      "The credits count toward your planned workload. Ask your college whether these courses meet the requirement.",
    reasonZh: "学分仅计入课单负荷。能否满足原要求，请向学院核实。",
  };
}

// Only codes travel in the shared URL. Rebuild hours, approval and observation
// evidence from this release, regardless of the order in which courses were added.
export function resolveBundle(
  source: BundleCatalog,
  slot: SubstitutionResult,
  codes: string[],
  occupied: ReadonlySet<string>,
) {
  if (
    !slot.bundle ||
    codes.length < 2 ||
    codes.length > 3 ||
    new Set(codes).size !== codes.length
  )
    return;
  const rows: Observation[] = [];
  const catalog: Record<string, CourseEvidence> = {};
  for (const code of codes) {
    if (code === slot.course || occupied.has(code)) return;
    const row = bundleCourse(source, slot, code);
    if (!row || (row.eq && rows.some((r) => r.eq === row.eq))) return;
    rows.push(row);
    catalog[code] = courseEvidenceFor(row, source.metrics[code]);
  }
  const credits = rows.reduce((total, row) => total + row.credits, 0);
  if (credits < slot.requiredCredits) return;
  const choice: SubstitutionOption = {
    ...classify(slot, codes, rows),
    codes,
    credits,
    observed: rows.every(
      (r) => r.observed === slot.term && r.campus === slot.campus,
    ),
    referenceTerms: rows.map((r) => r.observed),
    referenceCampuses: rows.map((r) => r.campus),
  };
  return { choice, catalog };
}
