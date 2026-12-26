import { text, type Locale } from "../i18n.ts";

// OSU Registrar's transcript key, supplemented by rules 3335-8-21 and 3335-8-32.
// The literal “No Grade” field in the release does not establish why it is missing.
export const gradePolicyUrl =
  "https://registrar.osu.edu/student-hub/transcripts-and-verifications/transcript-key/";
export const otherGradeLabels = [
  "EN",
  "I",
  "IX",
  "P",
  "PA",
  "S",
  "U",
  "UEN",
  "NEN",
  "NP",
  "No Grade",
] as const;
const meanings = new Map<string, [string, string]>([
  ["A", ["Excellent", "优秀"]],
  ["B", ["Above average", "高于平均水平"]],
  ["C", ["Average", "平均水平"]],
  ["D", ["Poor", "表现较弱"]],
  ["E", ["Failed", "未通过"]],
  ["EN", ["Failed due to nonattendance", "因未出勤而未通过"]],
  ["I", ["Coursework incomplete", "部分课程任务尚未完成"]],
  [
    "IX",
    ["Extra time approved to finish coursework", "未完成的任务已获准延期"],
  ],
  ["P", ["In progress, final mark pending", "课程仍在进行，待评最终成绩"]],
  ["PA", ["Passed on the PA/NP scale", "通过（PA/NP 制）"]],
  ["NP", ["Did not pass on the PA/NP scale", "未通过（PA/NP 制）"]],
  [
    "NEN",
    [
      "PA/NP course, failed due to nonattendance",
      "因未出勤而未通过（PA/NP 制）",
    ],
  ],
  ["S", ["Satisfactory", "达到课程要求（S/U 制）"]],
  ["U", ["Unsatisfactory", "未达到课程要求（S/U 制）"]],
  [
    "UEN",
    [
      "S/U course, unsatisfactory due to nonattendance",
      "因未出勤而未达到要求（S/U 制）",
    ],
  ],
  ["W", ["Recorded withdrawal", "已记入成绩单的退课"]],
  ["No Grade", ["No grade recorded in this release", "公开资料中未登记成绩"]],
]);

export function gradeMeaning(label: string, locale: Locale) {
  const key = /^(A-|[BC][+-]|D\+)$/.test(label) ? label[0] : label;
  const pair = meanings.get(key);
  return pair
    ? text(locale, ...pair)
    : text(locale, "See the source for this mark", "含义请参阅原始资料");
}
