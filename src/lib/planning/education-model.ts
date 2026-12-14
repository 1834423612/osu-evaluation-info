import { refCodeParts, type Campus } from "./reference-model.ts";

export const degreeScopes = ["UG", "BA", "BS", "PPA"] as const;
export type Scope = (typeof degreeScopes)[number];
export type Selection = {
  scope: Scope;
  category: string;
  term: string;
  campus: Campus;
};
export type EducationIndex = {
  edition: string;
  categories: { id: string; label: string }[];
  lists: {
    scope: Scope;
    edition: string;
    audience: string;
    categories: string[];
    url: string | null;
  }[];
  rules: {
    id: string;
    scope: string;
    topic: string;
    criteria: {
      seminars?: string[];
      transfer?: string;
      areas?: string[];
      calculus?: string[][];
      grade?: string;
      gradingExceptions?: string[];
      majorThemeLimit?: number;
      entry?: string;
      graduation?: string;
      planningFrom?: string;
    };
    label: string;
    locator: string;
    url: string | null;
  }[];
  terms: string[];
};
export type Listed = {
  key: string;
  code: string | null;
  role: string;
  partner: string | null;
  relation: string | null;
  flags: string[];
  first: string | null;
  last: string | null;
  locator: string;
  qualifier: string | null;
  line: string;
};
export type Offering = {
  code: string;
  title: string;
  career: string;
  active: string | null;
  lo: string | null;
  hi: string | null;
  tags: string[] | null;
};
function units(raw: string | null) {
  return raw !== null && /^\d{1,2}(?:\.\d{1,6})?$/.test(raw)
    ? Number(raw)
    : null;
}
function windowFor(row: Listed, term: string) {
  if (
    !row.first &&
    !row.last &&
    !row.flags.includes("unqualified_term_ambiguous")
  )
    return "unspecified";
  if (!term || row.flags.includes("unqualified_term_ambiguous"))
    return "review";
  if ((row.first && row.first > term) || (row.last && row.last < term))
    return "outside";
  return row.first || row.last ? "inside" : "unspecified";
}
export function projectEducation(
  listed: Listed[],
  live: Offering[] | null,
  context: Selection,
) {
  const byCode = new Map<string, Offering[]>();
  for (const item of live ?? []) {
    if (item.career !== "Undergraduate" || !refCodeParts(item.code)) continue;
    const matches = byCode.get(item.code) ?? [];
    matches.push(item);
    byCode.set(item.code, matches);
  }
  function unique(code: string) {
    const matches = byCode.get(code);
    return matches?.length === 1 && matches[0].active === "A"
      ? matches[0]
      : null;
  }
  const source: Listed[] =
    context.scope === "UG"
      ? Array.from(byCode.keys())
          .filter((code) => unique(code)?.tags?.includes(context.category))
          .map((code) => ({
            key: code,
            code,
            role: "catalog",
            partner: null,
            relation: null,
            flags: [],
            first: null,
            last: null,
            locator: "",
            line: "",
            qualifier: null,
          }))
      : listed;
  return source.map((row) => {
    const code =
      row.code &&
      refCodeParts(row.code) &&
      !row.flags.includes("title_match_only")
        ? row.code
        : null;
    const match = code ? unique(code) : null;
    const state = !code
      ? "reference"
      : !live
        ? "unavailable"
        : match
          ? "published"
          : (byCode.get(code)?.length ?? 0) > 1
            ? "ambiguous"
            : "missing";
    const lo = units(match?.lo ?? null),
      hi = units(match?.hi ?? null);
    return {
      ...row,
      state,
      title: match?.title ?? null,
      window: windowFor(row, context.term),
      tag: match?.tags?.includes(context.category) ?? null,
      credits: lo !== null && lo === hi ? lo : null,
      variable: lo !== null && hi !== null && hi > lo,
      partnerOffered: row.partner && live ? !!unique(row.partner) : null,
    };
  });
}
export type EducationResults = Selection & {
  publishedAt: string | null;
  tagsAvailable: boolean;
  rows: ReturnType<typeof projectEducation>;
};
