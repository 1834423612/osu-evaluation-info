// src/lib/history/offerings.ts (course history only)
export type HistoryCampus = "COL" | "LMA" | "MNS" | "MRN" | "NWK" | "WST";
export type HistoryQuery = {
  campus: HistoryCampus;
  codes: string[];
  detail?: boolean;
  from?: string;
  through?: string;
  latestBefore?: string;
  publication?: string;
  asOf?: string;
  excludeInferred?: boolean;
  career?: string;
  identities?: { code: string; courseId: string; offering: string }[];
};
export type HistorySource = {
  kind: "grade" | "eari" | "schedule" | "catalog" | "evaluation" | "bulletin";
  url: string | null;
};
export type HistoryObservation = {
  term: string;
  evidence:
    | "grade_and_enrolled"
    | "grade_observed"
    | "enrolled"
    | "schedule_only"
    | "listed_zero"
    | "catalog"
    | "evaluation"
    | "cancelled"
    | "unknown";
  inferred: boolean;
  sources: HistorySource[];
};
export type HistoryDetail = HistoryObservation & {
  conflictedSections?: number;
  historyTitle?: string | null;
  identifiedSections: number;
  gradeSections: number;
  listedSections: number;
  schedulePositive: number;
  scheduleEnrolled: number | null;
  scheduleCapacity: number | null;
  eariSections: number | null;
  eariEnrolled: number | null;
  eariCapacity: number | null;
  reportTerm: string | null;
  basis: "prior_15_day" | "report_current" | null;
  reportedTotal: number | null;
  lettersAE: number | null;
  marks: Record<string, number | null> | null;
  catalogSections: number;
  evalSections: number;
  originalTerm: string | null;
  locators: string[];
};
export type GradeSummary = {
  term: string;
  sections: number;
  reported: number;
  bands: Record<"A" | "B" | "C" | "D" | "E", number | null>;
  withdrawals: number | null;
  includesW: boolean;
  other: number | null;
  otherLabels: string[];
  sources: string[];
};
export type HistoryCourse<T extends HistoryObservation = HistoryObservation> = {
  code: string;
  gradeSummary?: GradeSummary;
  /** Eligible releases, newest first, including gradeSummary. Omitted for one term. */
  gradeSeries?: GradeSummary[];
  identity: "matched" | "unknown" | "conflict";
  /** A campus and printed course code may cover several distinct offerings. */
  historyScope?: "course_code";
  conflictReason?:
    | "multiple_careers"
    | "multiple_offerings"
    | "career_mismatch"
    | "identity_mismatch"
    | "section_mismatch";
  conflictTerms?: string[];
  coverage?: { terms: number; first: string; last: string };
  missingReason?:
    | "identity_conflict"
    | "unverified_identity"
    | "unknown_at_cutoff"
    | "no_observations";
  observations: T[];
};
export type OfferingHistory<T extends HistoryObservation = HistoryObservation> =
  { version: string; campus: HistoryCampus; courses: HistoryCourse<T>[] };
