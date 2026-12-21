import index from "../../../data/planning/pathway-index.json" with { type: "json" };

export const pathwayThemes = [
  { id: "standard", en: "Four-year plan", zh: "四年基准" },
  { id: "math", en: "Math preparation", zh: "数学打基础" },
  { id: "science", en: "Separate sciences", zh: "理科分开修" },
  { id: "writing", en: "Writing support", zh: "英语与写作" },
  { id: "history", en: "Civic literacy", zh: "历史与公民素养" },
  { id: "light", en: "Lighter terms", zh: "学期减负" },
  { id: "transfer", en: "Summer transfer", zh: "暑期外修" },
  { id: "work", en: "Work or internship", zh: "兼职与实习" },
];
export type PathwaySummary = {
  code: string;
  title: string;
  titleZh: string;
  college: string;
  courses: string[];
  variants: {
    id: string;
    theme: string;
    title: string;
    titleZh: string;
    courses: string[];
    options: Record<string, string[]>;
    hosts: { school: string; online: boolean }[];
  }[];
};
// Store the shared schedule just once. Search uses each version's actual courses.
export const pathwayIndex: PathwaySummary[] = index.map(
  ({ required, variants, ...summary }) => ({
    ...summary,
    variants: variants.map(({ added, options, ...v }) => ({
      ...v,
      courses: [...required, ...added],
      options: Object.fromEntries(Object.entries(options)),
    })),
  }),
);
