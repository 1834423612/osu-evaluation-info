import type { RmpAdminRow } from "./admin-types.ts";

const courseMatchReasons: Record<string, [string, string]> = {
  ambiguous_subject: [
    "The subject abbreviation fits several subjects.",
    "原标签中的缩写可指多个学科。",
  ],
  compact_decimal_collision: [
    "The final digits could be part of the course number or a section number.",
    "末尾数字既可能属于课号，也可能是分班号。",
  ],
  unverified_subject: [
    "The department suggests a subject, but the instructor’s subject is unverified on this campus.",
    "院系提供了学科线索，但尚未核实教师在本校区教授的学科。",
  ],
  invalid_course: [
    "The source label has no recognizable course number.",
    "原标签中没有可识别的课号。",
  ],
  unknown_subject: [
    "The subject abbreviation is unknown.",
    "无法识别原标签中的学科缩写。",
  ],
  missing_subject: [
    "The label omits the subject and the records do not identify it.",
    "原标签缺少学科，现有记录也无法确定学科。",
  ],
  outside_official_evidence: [
    "No matching number and subject in this campus’s official records.",
    "本校区的官方记录中未找到相符的学科和课号。",
  ],
  conflicting_subject_evidence: [
    "The subject abbreviation conflicts with the department or teaching records.",
    "学科缩写与院系或授课记录不符。",
  ],
  exact: [
    "The label matches the official course code.",
    "原标签与官方课号一致。",
  ],
  subject_alias: [
    "The subject abbreviation and course number identify one course.",
    "学科缩写与课号共同指向一门课程。",
  ],
  number_with_verified_subject: [
    "The number matches one course in the instructor’s verified subjects.",
    "该课号在教师已核实的授课学科中对应一门课程。",
  ],
  number_with_department: [
    "The number matches a course in the profile’s department.",
    "该课号与档案所列院系的一门课程相符。",
  ],
  compact_decimal: [
    "Restoring the decimal point identifies the course.",
    "补上课号中的小数点后可确定课程。",
  ],
  renamed_course_subject: [
    "Records link the former and current subject codes.",
    "官方记录关联了更名前后的学科代码。",
  ],
  quarter_course_equivalent: [
    "The quarter course has a documented semester equivalent.",
    "旧学季课程有正式记载的学期制对应课程。",
  ],
  verified_legacy_shorthand: [
    "Historical records and teaching evidence support this abbreviation.",
    "历史记录和授课证据支持该旧课号缩写。",
  ],
};
export function courseMatchReason(row: RmpAdminRow, zh: boolean) {
  if (row.automaticState === "stale" || row.reason === "source_missing")
    return zh ? "来源记录已失效。" : "The source record is no longer current.";
  if (row.reason === "ambiguous_subject" && /^\d/.test(row.token))
    return zh
      ? "原标签缺少学科，多个学科使用相同课号。"
      : "The label omits the subject and several subjects use this number.";
  return courseMatchReasons[row.reason]?.[zh ? 1 : 0] ?? row.reason;
}
export function candidateTeachingEvidence(
  key: string,
  evidence: RmpAdminRow["evidence"],
  zh: boolean,
) {
  const courses = evidence.official_teaching_courses;
  if (Array.isArray(courses) && courses.includes(key))
    return zh
      ? "教师在本校区有该课程的授课记录"
      : "Instructor taught this course on this campus";
  const subjects = evidence.verified_subjects;
  if (Array.isArray(subjects) && subjects.includes(key.match(/^[A-Z]+/)?.[0]))
    return zh
      ? "已核实教师在本校区教授此学科"
      : "Instructor’s subject verified on this campus";
  return zh
    ? "匹配记录未提供该候选的授课佐证"
    : "No teaching evidence for this candidate in the match record";
}
