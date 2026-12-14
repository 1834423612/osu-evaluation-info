import {
  refCodeParts,
  type RefSample,
  type RefProgram,
  type SampleCourseRef,
  type SampleDetail,
} from "@/lib/planning/reference-model";
import { text, type Locale } from "@/lib/i18n";

export function category(sample: RefSample) {
  if (
    /histor|archive/.test(sample.publication) ||
    sample.usage.includes("history_or_index_only")
  )
    return "history";
  if (
    /proposal/.test(sample.publication) ||
    sample.usage.includes("proposal_review")
  )
    return "proposal";
  if (sample.usage.includes("new_entry_hold")) return "hold";
  if (sample.usage.includes("identity_review")) return "identity";
  return sample.candidate ? "candidate" : "review";
}
export function sampleLabel(sample: RefSample, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return {
    history: t("Historical", "历史资料"),
    proposal: t("Proposal", "提案资料"),
    hold: t("New entry on hold", "新生录取暂停"),
    identity: t("Verify course identity", "课号待核验"),
    candidate: t("Published example", "已发布示例"),
    review: t("Review needed", "需核对"),
  }[category(sample)];
}
export function sampleKind(sample: RefSample, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  if (sample.type === "four_year_example") return t("Four years", "四年课表");
  if (sample.type === "first_semester_example")
    return t("First semester", "第一学期");
  if (sample.type.includes("graduate") || sample.type.includes("doctoral"))
    return t("Graduate schedule", "研究生示例");
  if (sample.type.includes("four_year"))
    return t("Four-year outline", "四年安排");
  return t("Other schedule", "其他安排");
}
export function programTitle(p: RefProgram) {
  return [p.title, p.degree, p.code].filter(Boolean).join(" · ");
}
export function priority(sample: RefSample) {
  return (
    (category(sample) === "candidate"
      ? 0
      : sample.usage.includes("history_or_index_only")
        ? 4
        : 2) + (sample.type === "four_year_example" ? 0 : 1)
  );
}
export function placement(
  detail: SampleDetail,
  course: SampleCourseRef,
  program?: RefProgram,
) {
  const sample = detail.sample;
  if (
    !program ||
    program.hold ||
    detail.programId !== program.id ||
    !sample.programIds.includes(program.id) ||
    category(sample) !== "candidate" ||
    !sample.candidate ||
    sample.publication !== "published_example" ||
    !sample.usage.includes("verify_before_advice") ||
    sample.usage.some((u) => u !== "verify_before_advice") ||
    course.relation !== "example_placement" ||
    !course.code
  )
    return null;
  if (
    course.status === "as_printed_number_only" &&
    course.printed === course.code
  )
    return refCodeParts(course.code);
  if (
    course.status === "confirmed" &&
    course.versionId !== null &&
    course.versionId === sample.verifiedVersion &&
    program.versions.some((v) => v.id === course.versionId) &&
    !course.route
  )
    return refCodeParts(course.code);
  return null;
}

export type Archive = {
  id: string;
  program: string;
  college: string;
  academicYear?: string;
  specialization?: string;
  campus?: string;
  version: string;
  source: { url: string; fetchedAt: string };
  semesters: { label: string; entries: { evidence: string }[] }[];
};
export function historical(sample: Archive): SampleDetail {
  return {
    edition: "archive",
    programId: null,
    sample: {
      id: sample.id,
      title: sample.program,
      focus: [sample.specialization, sample.college]
        .filter(Boolean)
        .join(" · "),
      campus: sample.campus ?? null,
      year: sample.academicYear ?? null,
      version: sample.version,
      type: "four_year_example",
      publication: "historical_example",
      review: "archive_excluded",
      programIds: [],
      semesters: sample.semesters.length,
      periods: sample.semesters.length,
      url: sample.source.url,
      checkedAt: sample.source.fetchedAt,
      verifiedVersion: null,
      usage: ["history_or_index_only"],
      candidate: false,
    },
    periods: sample.semesters.map((s, order) => ({
      label: s.label,
      order,
      year: null,
      season: null,
      items: s.entries.map((e, i) => ({
        order: i,
        label: e.evidence,
        courses: [],
        type: "archive",
        locator: null,
      })),
    })),
  };
}
