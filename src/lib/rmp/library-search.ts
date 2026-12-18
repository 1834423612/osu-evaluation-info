import {
  canonicalCourseKeyword,
  catalogSubjects,
} from "../search/catalog-keywords.ts";
import {
  fieldTextScore,
  indexFieldText,
  type FieldText,
} from "../search/field-match.ts";
import { rmpServingSQL } from "./admin-namespace.ts";
import {
  RMP_LIBRARY_PAGE_SIZE,
  rmpNameTokens,
  rmpSearchTokens,
  type RmpLibraryInput,
} from "./library-input.ts";
import {
  LIBRARY_CORRECTED_NAMES_SQL,
  LIBRARY_CORRECTED_SQL,
  LIBRARY_PUBLIC_NAMES_SQL,
  LIBRARY_SCOPED_NAMES_SQL,
  LIBRARY_SEARCH_SQL,
} from "./library-queries.ts";
import type { RmpLibraryResult, RmpProfile } from "./library-types.ts";

type Read = <Row extends Record<string, unknown>>(
  sql: string,
  params: unknown[],
) => Promise<{ rows: Row[] }>;
type PublicName = Pick<RmpProfile, "id" | "name">;
type NamePreview = Pick<RmpProfile, "id" | "name" | "department" | "username">;
type ProfileRow = RmpProfile & { total: number };

function indexNames(rows: PublicName[]) {
  const names = new Map<string, FieldText>();
  const postings = new Map<string, Set<string>>();
  for (const { id, name } of rows) {
    const doc = indexFieldText(name, true);
    names.set(id, doc);
    for (const word of doc.words) {
      let ids = postings.get(word);
      if (!ids) postings.set(word, (ids = new Set()));
      ids.add(id);
    }
  }
  return (query: string) => {
    const score = fieldTextScore(query, { instructor: true });
    return Array.from(score.candidates(postings)).flatMap((id) => {
      const doc = names.get(id)!;
      const cost = score(doc);
      return Number.isFinite(cost) ? [{ id, name: doc.raw, cost }] : [];
    });
  };
}

// One short-lived names-only index per data source. Concurrent misses share
// the build. Neither user queries nor mappings, ratings or reviews are cached.
const indexes = new WeakMap<
  Read,
  { expires: number; index: Promise<ReturnType<typeof indexNames>> }
>();
async function correctedNames(read: Read, query: string) {
  let entry = indexes.get(read);
  if (!entry || entry.expires <= Date.now()) {
    const index = read<PublicName>(LIBRARY_PUBLIC_NAMES_SQL, []).then(
      ({ rows }) => indexNames(rows),
    );
    entry = { expires: Date.now() + 300_000, index };
    indexes.set(read, entry);
    index.catch(() => {
      if (indexes.get(read)?.index === index) indexes.delete(read);
    });
  }
  return (await entry.index)(query);
}

export async function searchPublicNames(
  read: Read,
  { query, campus, identity }: RmpLibraryInput,
) {
  const tokens = rmpNameTokens(query);
  if (!tokens.length) return [];
  const { rows } = await read<NamePreview>(LIBRARY_SCOPED_NAMES_SQL, [
    campus,
    identity,
    tokens,
  ]);
  if (rows.length) return rows;
  const candidates = await correctedNames(read, query);
  if (!candidates.length) return [];
  return (
    await read<NamePreview>(LIBRARY_CORRECTED_NAMES_SQL, [
      campus,
      identity,
      JSON.stringify(candidates),
    ])
  ).rows;
}

export async function searchLibraryPage(
  read: Read,
  { query, campus, identity, offset }: RmpLibraryInput,
): Promise<RmpLibraryResult> {
  const keyword = canonicalCourseKeyword(query);
  const course = /^([A-Z]{2,20}) (\d{4}(?:\.\d{1,3})?[A-Z]{0,2})$/.exec(
    keyword,
  );
  const tokens = rmpSearchTokens(
    course && catalogSubjects.has(course[1]) ? course[1] + course[2] : keyword,
  );
  const page = async (sql: string, match: string[] | string) =>
    (
      await read<ProfileRow>(sql, [
        campus,
        identity,
        match,
        RMP_LIBRARY_PAGE_SIZE,
        offset,
      ])
    ).rows;
  let rows = await page(rmpServingSQL(LIBRARY_SEARCH_SQL), tokens);
  if (!rows.length && rmpNameTokens(query).length) {
    const candidates = await correctedNames(read, query);
    if (candidates.length)
      rows = await page(LIBRARY_CORRECTED_SQL, JSON.stringify(candidates));
  }
  const total = rows[0]?.total ?? 0;
  const profiles = offset < total ? rows : [];
  const next = offset + profiles.length;
  return { profiles, total, nextOffset: next < total ? next : null };
}
