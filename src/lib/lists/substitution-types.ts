import type { CourseEvidence } from "./pathway-schedule.ts";

export type SubstitutionOption = {
  /** One to three distinct courses. Companion fields use this same order. */
  codes: string[];
  credits: number;
  status: "official" | "planning";
  reason: string;
  reasonZh: string;
  /** All courses have a section observation on the requested campus and term. */
  observed: boolean;
  referenceTerms: string[];
  referenceCampuses: string[];
  minimumGrade?: string;
};

export type SubstitutionResult = {
  release: string;
  major: string;
  variant: string;
  course: string;
  term: string;
  campus: string;
  category: "survey" | "requirement" | "ge" | "none";
  label: string;
  labelZh: string;
  requiredCredits: number;
  /** Author-selected fill for a Survey planning slot only. */
  allowAny: boolean;
  options: SubstitutionOption[];
  catalog: Record<string, CourseEvidence>;
  sources: { title: string; url: string }[];
};

export type SubstitutionBatch = {
  release: string;
  results: Record<string, SubstitutionResult>;
};
