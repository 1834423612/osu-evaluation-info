export type Locale = "en" | "zh";
export function text(locale: Locale, en: string, zh: string) {
  return locale === "zh" ? zh : en;
}

/** English count labels inflect while Chinese keeps the same measure word. */
export function countLabel(
  locale: Locale,
  count: number,
  singular: string,
  plural: string,
  chinese: string,
) {
  return `${count} ${text(locale, count === 1 ? singular : plural, chinese)}`;
}

export const campusOptions = [
  { value: "col", en: "Columbus", zh: "哥伦布" },
  { value: "lma", en: "Lima", zh: "利马" },
  { value: "mns", en: "Mansfield", zh: "曼斯菲尔德" },
  { value: "mrn", en: "Marion", zh: "马里恩" },
  { value: "nwk", en: "Newark", zh: "纽瓦克" },
  { value: "wst", en: "Wooster", zh: "伍斯特" },
] as const;

export function campusOption(value: string) {
  const normalized = value.trim().toLowerCase();
  return campusOptions.find(
    (option) =>
      option.value === normalized ||
      option.en.toLowerCase() === normalized ||
      option.zh === normalized,
  );
}
export function localizedCampus(value: string, locale: Locale) {
  if (value.trim().toLowerCase() === "all")
    return text(locale, "All campuses", "全部校区");
  return campusOption(value)?.[locale] ?? value;
}

export const facetLabels: Record<string, [string, string]> = {
  campus: ["Campus", "校区"],
  subject: ["Subject", "学科"],
  term: ["Term", "学期"],
  "academic-career": ["Academic Career", "适用学生类型"],
  "instruction-mode": ["Instruction Mode", "授课方式"],
  "catalog-number": ["Catalog Number", "课程编号"],
  "gen-categories": ["GEN Categories", "通识教育"],
  "class-session": ["Class Session", "学期时段"],
  component: ["Component", "班次类型"],
  "enrollment-status": ["Enrollment Status", "开课状态"],
  "meeting-days": ["Meeting Days", "上课日期"],
  "academic-program": ["Academic Program", "开课学院或单位"],
  "class-attribute": ["Class Attribute", "课程标记类别"],
  "class-attribute-value": ["Class Attribute Value", "具体课程标记"],
  evening: ["Evening", "上课时段"],
};

export function localizedTerm(value: string, locale: Locale) {
  if (locale === "en") return value;
  return value
    .replace(/Spring\s*(\d{4})/i, "$1 春季")
    .replace(/Summer\s*(\d{4})/i, "$1 夏季")
    .replace(/Autumn\s*(\d{4})/i, "$1 秋季");
}

export function localizedTermCode(value: string, locale: Locale) {
  const match = /^1(\d{2})([248])$/.exec(value);
  const season = { "2": "Spring", "4": "Summer", "8": "Autumn" };
  return localizedTerm(
    match ? season[match[2] as keyof typeof season] + " 20" + match[1] : value,
    locale,
  );
}
