import {
  referenceEdition,
  refCodeParts,
  type RefSample,
  type RefTree,
  type SampleDetail,
} from "./reference-model.ts";
import type { SampleCourse, PublicSample } from "./recommendation.ts";
import type { z } from "zod";
import type { curriculumSchema } from "./curriculum.ts";

export function sampleReferenceReader(
  subjects: { code: string; title: string }[],
) {
  const aliases = new Map<string, string>();
  const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, " ");
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const subject of subjects)
    for (const name of [subject.code, subject.title])
      aliases.set(normalize(name), subject.code);
  for (const [alias, code] of [
    ["bio", "BIOLOGY"],
    ["asc", "ARTSSCI"],
    ["engr", "ENGR"],
    ["gened", "GENED"],
    ["swk", "SOCWORK"],
    ["mse", "MATSCEN"],
    ["stats", "STAT"],
  ])
    if (subjects.some((subject) => subject.code === code))
      aliases.set(alias, code);
  const names = [...aliases.keys()]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join("|");
  const pattern = new RegExp(
    "(?<![A-Za-z])(" +
      names +
      ")\\s+(\\d{4}(?:\\.\\d{1,2})?[A-Z]?)(?![A-Za-z0-9.])",
    "gi",
  );
  return (evidence: string) =>
    (/^\s*\[|\bif not\b/i.test(evidence)
      ? []
      : [...evidence.matchAll(pattern)]
    ).map((match) => ({
      subject: aliases.get(normalize(match[1]))!,
      number: match[2].toUpperCase(),
    }));
}

export function publicSamples(
  curricula: z.infer<typeof curriculumSchema>[],
  subjects: { code: string; title: string }[],
): PublicSample[] {
  const references = sampleReferenceReader(subjects);
  return curricula
    .filter((c) => c.documentKind === "sample-plan")
    .map((c) => ({
      id: c.id,
      program: c.program,
      label: c.specialization
        ? c.program + " · " + c.specialization
        : c.evidence.some((e) => /^Example [0-9]/.test(e))
          ? c.program + " · " + c.evidence.find((e) => /^Example [0-9]/.test(e))
          : c.program,
      url: c.source.url,
      reviewStatus: c.reviewStatus,
      courses: c.semesters.flatMap((semester, semesterIndex) =>
        semester.entries.flatMap((entry) => {
          const matches = references(entry.evidence);
          return matches.flatMap((m) => {
            const { subject, number } = m;
            if (!/^[A-Z][A-Z& ]{1,11}$/.test(subject)) return [];
            // Historical samples expose the printed code for compatibility only.
            const credits = null;
            return [
              {
                subject,
                number,
                credits,
                semesterIndex,
                year:
                  Number(semester.label.match(/Year\s+(\d+)/i)?.[1]) ||
                  undefined,
                season: semester.label.match(
                  /Autumn|Spring|Summer/,
                )?.[0] as SampleCourse["season"],
              } satisfies SampleCourse,
            ];
          });
        }),
      ),
    }));
}

export function hasQuarters(s: Pick<RefSample, "usage" | "type" | "version">) {
  return (
    s.usage.includes("exclude_quarter") ||
    /quarter|mixed_calendar/.test(s.type) ||
    /\b(?:quarters?|conversion)\b/i.test(s.version ?? "")
  );
}

export function legacyEducation(s: Pick<RefSample, "geSystem">) {
  return /^(GEL|GEC|legacy(?: GE| terminology)?|mixed_legacy|historical)$/i.test(
    s.geSystem?.trim() ?? "",
  );
}

/** Shared by the index, the gallery and timing hints. A source label alone
 * does not override a proposal, an excluded calendar or a missing link. */
export function publishedSemesterSample(s: Omit<RefSample, "candidate">) {
  return (
    s.programIds.length > 0 &&
    s.type === "four_year_example" &&
    s.publication === "published_example" &&
    (s.semesters ?? s.periods) > 0 &&
    !hasQuarters(s) &&
    !legacyEducation(s) &&
    !/propos(?:al|ed)|draft|archived?|historical/i.test(
      [s.review, s.version, s.title].join(" "),
    ) &&
    s.review !== "semester_label_review" &&
    s.usage.length === 1 &&
    s.usage[0] === "verify_before_advice"
  );
}

/** Only published, linked schedules are relevant. A missing audit link is disclosed in the UI. */
export function applicableSample(s: RefSample, tree: RefTree) {
  return (
    s.candidate &&
    publishedSemesterSample(s) &&
    !tree.program.hold &&
    s.programIds.includes(tree.program.id) &&
    (s.verifiedVersion === null || s.verifiedVersion === tree.version.id)
  );
}
export function sequenceHints(detail: SampleDetail, tree: RefTree) {
  const byCode = new Map<string, { year: number; season: string }[]>();
  const sample = detail.sample;
  if (
    detail.edition !== referenceEdition ||
    detail.edition !== tree.edition ||
    detail.programId !== tree.program.id ||
    !applicableSample(sample, tree) ||
    detail.periods.length !== sample.periods
  )
    return byCode;
  for (const period of detail.periods) {
    const { year, season } = period;
    if (
      year === null ||
      !season ||
      !["Autumn", "Spring", "Summer"].includes(season)
    )
      continue;
    for (const item of period.items)
      for (const ref of item.courses) {
        if (
          ref.relation !== "example_placement" ||
          !ref.code ||
          oldSubjectNumber(ref.code) ||
          !refCodeParts(ref.code)
        )
          continue;
        const exact =
          ref.status === "as_printed_number_only" && ref.printed === ref.code;
        const confirmed =
          ref.status === "confirmed" &&
          ref.versionId === tree.version.id &&
          ref.versionId === sample.verifiedVersion &&
          !ref.route;
        if (!exact && !confirmed) continue;
        byCode.set(ref.code, [
          ...(byCode.get(ref.code) ?? []),
          { year, season },
        ]);
      }
  }
  return byCode;
}

// Exact numbers only. The OSU 2021–22 and 2025–26 bulletins list the same
// four Fisher courses under the two different subjects. The GE change is
// documented by ASC Curriculum and Assessment Services (request 5628).
export function oldSubjectNumber(code: string) {
  switch (code) {
    case "ACADAFF 1201":
    case "ACADAFF 4001":
      return code.replace("ACADAFF", "GENED");
    case "BUSMGT 2320":
    case "BUSMGT 2321":
    case "BUSMGT 3130":
    case "BUSMGT 3230":
      return code.replace("BUSMGT", "BUSOBA");
  }
}
