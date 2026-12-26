/** Public allow-list for the OSU degree reference. No student match, status, or attempt fields. */
export const referenceEdition = "20261212-r02";
export const referenceCampuses = [
  "COL",
  "LMA",
  "MNS",
  "MRN",
  "NWK",
  "WST",
] as const;
export type Campus = (typeof referenceCampuses)[number];
export type RefVersion = {
  id: number;
  label: string;
  termHint: string | null;
  state: string;
  treeId: string | null;
  observedAt: string | null;
  nodeCount: number;
  ruleCount: number;
  publishedAt: string | null;
  manualCount: number;
  variableCount: number;
};
export type RefProgram = {
  id: number;
  code: string;
  title: string;
  fullName: string;
  college: string;
  degree: string | null;
  career: string;
  category: string;
  categoryZh: string;
  url: string;
  campuses: string[];
  versions: RefVersion[];
  hold: boolean;
  examples: number;
  fourYear: number;
};
export type ReferenceIndex = {
  edition: string;
  asOf: string;
  programs: RefProgram[];
};
export type RefRule = {
  no: number;
  kind: string;
  family: string;
  comparison: string | null;
  metric: string | null;
  threshold: number | null;
  grade: string | null;
  wording: string;
  review: string;
  manual: boolean;
  variable: boolean;
};
export type RefNode = {
  path: string;
  parent: string | null;
  order: number;
  title: string;
  kind: string;
  check: boolean;
  concentration: boolean;
  review: boolean;
  priority: number | null;
  rules: RefRule[];
  options: string[];
  unresolved: string[];
  excluded: string[];
};
export type RefNotice = {
  kind: string;
  label: string;
  appliesTo: string | null;
  date: string | null;
  url: string | null;
};
export type RefTree = {
  edition: string;
  program: RefProgram;
  version: RefVersion;
  nodes: RefNode[];
  omitted: number;
  notices: RefNotice[];
  examples: {
    path: string;
    code: string;
    title: string;
    description: string;
    url: string | null;
  }[];
};
export type RefSample = {
  id: string;
  title: string;
  focus: string | null;
  campus: string | null;
  year: string | null;
  version: string | null;
  geSystem?: string | null;
  type: string;
  publication: string;
  review: string;
  programIds: number[];
  semesters: number;
  periods: number;
  url: string;
  checkedAt: string | null;
  verifiedVersion: number | null;
  usage: string[];
  candidate: boolean;
};
export type SampleIndex = { edition: string; samples: RefSample[] };
export type SampleCourseRef = {
  printed: string;
  code: string | null;
  status: string;
  relation: string;
  versionId: number | null;
  route: string | null;
};
/** Historical number comparisons never establish a placement or award credit. */
export type SampleNumber = {
  printed: string;
  matches: {
    semester: string;
    page: number | null;
    conditional: boolean;
    catalog: string | null;
  }[];
};
export type SampleItem = {
  order: number;
  label: string;
  type: string;
  locator: string | null;
  courses: SampleCourseRef[];
  numbers?: SampleNumber[];
};
export type SamplePeriod = {
  order: number;
  label: string;
  year: number | null;
  season: string | null;
  items: SampleItem[];
};
export type SampleDetail = {
  edition: string;
  sample: RefSample;
  programId: number | null;
  periods: SamplePeriod[];
};
export type Requisite = {
  op: string;
  code?: string;
  args?: Requisite[];
  arg?: Requisite;
  grade?: string;
};
export type CatalogRule = {
  kind: string;
  text: string;
  parse: string;
  expression: Requisite | null;
  mentions: string[];
};
export type TermOffering = {
  term: string;
  campus: Campus;
  code: string;
  courseId: string;
  offering: string;
  title: string;
  career: string;
  status: "fixed" | "variable" | "ambiguous" | "inactive" | "unknown";
  credits: number | null;
  min: number | null;
  max: number | null;
  /** Public course-level GE/CIV attributes for this offering only. */
  tags?: string[];
  verifiedRules: boolean;
  rules: CatalogRule[];
  fetchedAt: string;
};
export type ProgramCatalog = {
  edition: string;
  programId: number;
  versionId: number;
  campus: Campus;
  publication: string | null;
  publishedAt: string | null;
  terms: string[];
  status: "published" | "unavailable" | "no_complete_publication";
  offerings: TermOffering[];
  /** Published unit values only. These do not describe available sections. */
  referenceHours?: {
    term: string;
    campus: Campus;
    career: ReferenceCareer;
    hours: Record<string, number>;
  }[];
};

export const referenceCareers = {
  UGRD: "Undergraduate",
  GRAD: "Graduate",
  PROF: "Professional",
  LAW: "Law",
} as const;
export type ReferenceCareer = keyof typeof referenceCareers;
export const historyPageSize = 2048;
export const historyPageLimit = 128;
export type HistoryRow = {
  code: string;
  courseId: string;
  offering: string;
  title: string;
  term: string;
  state: "offered" | "absent" | "unknown" | "ambiguous";
  credits: number | null;
};
export type HistoryPage = {
  campus: Campus;
  career: ReferenceCareer;
  publication: string;
  asOf: string;
  version: string;
  page: number;
  nextPage: number | null;
  terms: { term: string; complete: boolean; publishedAt: string | null }[];
  entries: HistoryRow[];
};
export type StudyHistory = {
  state: "ready" | "unavailable";
  version: string;
  pages: HistoryPage[];
};
type CareerIdentity = Pick<RefProgram, "code" | "id" | "career">;
/** BDP #1004 is the JD. Some LAW numbers are offered through Graduate as well.
 * A different professional program must supply its own evidence. */
export function referenceCareerKey(
  program: CareerIdentity,
): ReferenceCareer | undefined {
  if (
    program.id === 1004 &&
    program.code === "LAW-JD" &&
    program.career === "PROF"
  )
    return "LAW";
  if (
    program.career === "UGRD" ||
    program.career === "GRAD" ||
    program.career === "PROF"
  )
    return program.career;
}
export function referenceCareer(program: CareerIdentity): string | undefined {
  const key = referenceCareerKey(program);
  return key && referenceCareers[key];
}
export function assignmentCareer(program?: {
  code?: string | null;
  reference?: { career?: string; programId: number };
}) {
  const { career, programId } = program?.reference ?? {};
  return career &&
    programId &&
    referenceCareerKey({ career, id: programId, code: program?.code ?? "" }) ===
      "LAW"
    ? "Law"
    : career;
}
export type CampusWorkload = Pick<
  ProgramCatalog,
  "edition" | "campus" | "publication" | "offerings"
> & {
  career: ReferenceCareer;
  term: string;
  referenceHours?: Record<string, number>;
};

export function refCodeParts(code: string) {
  const match = /^([A-Z][A-Z& ]{1,11}) (\d{4}(?:\.\d{1,2})?[A-Z]?)$/.exec(code);
  return match ? { subject: match[1], number: match[2] } : null;
}

export function referenceUrl(params: Record<string, string | number>) {
  return (
    "/api/planning/reference?" +
    new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
  );
}
