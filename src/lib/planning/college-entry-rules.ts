// Public OSU guidance. Store the scope in each action so an exported row
// remains intelligible without the panel. Nothing here is a completion signal.
import sources from "./college-entry-snapshot.json" with { type: "json" };
export const entryReviewed = "2026-12-25";
export type EntryRule = {
  id: string;
  source: string;
  en: { title: string; detail: string };
  zh: { title: string; detail: string };
};
export function rule(
  id: string,
  source: string,
  title: string,
  titleZh: string,
  detail: string,
  detailZh: string,
): EntryRule {
  return {
    id,
    source,
    en: { title, detail },
    zh: { title: titleZh, detail: detailZh },
  };
}

export const declaration = sources.urls.current;
export const transfers = sources.urls.transfer;
export const directory =
  "https://undergrad.osu.edu/majors-and-academics/majors/detail/";
export const advising =
  "https://ugeducation.osu.edu/advising/students/change-your-major";
export const campusChange = rule(
  "campus-change",
  sources.urls.campus,
  "Before moving to Columbus",
  "转入 Columbus 前",
  `Usually you need ${sources.campus.hours} post-high-school credits excluding exam credit, a ${sources.campus.gpa} OSU GPA and a campus change request. This also covers online Columbus classes. Confirm exceptions and major admission separately.`,
  `通常需要高中毕业后修满 ${sources.campus.hours} 学分（不计考试学分）、OSU 累计 GPA 达 ${sources.campus.gpa} 并申请转校区。Columbus 的网课也适用。请另行核对例外和专业录取条件。`,
);
export const transferReview = rule(
  "transfer-review",
  transfers,
  "Transferring from another institution",
  "从外校转入",
  "Check your college’s transfer entry criteria. OSU reviews the major separately. A pre-major or Exploration placement leaves the major decision open.",
  "请查目标学院的转学条件。学校会另行审核专业资格。进入预专业或 University Exploration 后仍需取得专业录取。",
);

export const flight = rule(
  "flight",
  "https://aviation.osu.edu/getting-flight-slot",
  "Requesting flight training",
  "申请飞行训练",
  "Only enrolled Aviation BS or Air Transportation BA students in good standing may apply. Complete or enroll in AVIATN 2100 and file the interest survey in the first four weeks for next term. Seats are competitive.",
  "仅限学业状态良好的 Aviation BS 或 Air Transportation BA 在读生。须已修或正在修 AVIATN 2100，并在开学前四周内提交意向问卷，竞争下一学期的飞行名额。",
);
