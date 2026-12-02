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
  "academic-career": ["Student type", "适用学生类型"],
  "instruction-mode": ["Instruction mode", "授课方式"],
  "catalog-number": ["Course number", "课程编号"],
  "gen-categories": ["General education", "通识教育"],
  "class-session": ["Session", "学期时段"],
  component: ["Class component", "班次类型"],
  "enrollment-status": ["Availability", "开课状态"],
  "meeting-days": ["Meeting days", "上课日期"],
  "academic-program": ["College or academic unit", "开课学院或单位"],
  "class-attribute": ["Course designation category", "课程标记类别"],
  "class-attribute-value": ["Specific course designation", "具体课程标记"],
  evening: ["Time of day", "上课时段"],
};

export function localizedFacetValue(key: string, value: string, locale: Locale, fallback = value) {
  if (key === "evening") {
    if (value.toLowerCase() === "daytime") return text(locale, "Daytime", "日间");
    if (value.toLowerCase() === "evening") return text(locale, "Evening", "晚间");
  }
  return fallback;
}

export function localizedTerm(value: string, locale: Locale) {
  if (locale === "en") return value;
  return value
    .replace(/Spring\s*(\d{4})/i, "$1 春季")
    .replace(/Summer\s*(\d{4})/i, "$1 夏季")
    .replace(/Autumn\s*(\d{4})/i, "$1 秋季");
}
