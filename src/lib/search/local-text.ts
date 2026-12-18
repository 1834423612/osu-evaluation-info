import { canonicalCourseKeyword, catalogSubjects } from "./catalog-keywords.ts";
import { splitCourseCode } from "./analyzer.ts";
import {
  fieldTextScore,
  indexFieldText,
  type FieldText,
} from "./field-match.ts";

/** Small device/public-release corpora stay local. Cache field normalization
 * rather than rebuilding strings and traversing memberships on every keypress. */
export function normalizeLocalSearchText(value: string) {
  return value
    .normalize("NFKC")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}
function localCode(query: string, subjects?: ReadonlySet<string>) {
  const raw = splitCourseCode(query);
  const { subjectInput, number } =
    raw.number && !subjects?.has(raw.subjectInput.toUpperCase())
      ? splitCourseCode(canonicalCourseKeyword(query))
      : raw;
  const known =
    catalogSubjects.has(subjectInput.toUpperCase()) ||
    subjects?.has(subjectInput.toUpperCase());
  const code =
    (known || number.length >= 3) &&
    /^[a-z][a-z&]{1,19}$/i.test(subjectInput) &&
    /^\d{1,5}(?:\.\d{1,3})?[a-z]{0,2}$/i.test(number);
  return { subjectInput, number, known, code };
}

export function isLocalCourseCodeQuery(
  query: string,
  subjects?: ReadonlySet<string>,
): boolean {
  return Boolean(localCode(query, subjects).code);
}

function localQuery(query: string, subjects?: ReadonlySet<string>) {
  const wanted = normalizeLocalSearchText(query);
  const words = [...new Set(wanted.split(" ").filter(Boolean))];
  const { subjectInput, number, known, code } = localCode(query, subjects);
  const score = fieldTextScore(query);
  const subject = code ? fieldTextScore(subjectInput) : null;
  function rank(text: string, doc: FieldText, title: string) {
    if (!wanted) return query.trim() ? -Infinity : 0;
    if (subject) {
      // The number must belong to this subject. A different decimal or honors
      // suffix is a different local item, even if its spelling is close.
      let cost = Infinity;
      for (const pair of text.matchAll(
        /(?:^|[^a-z])([a-z][a-z&]{0,19})\s*(\d{3,5}(?:\.\d{1,3})?[a-z]{0,2})(?![a-z0-9]|\.\d)/g,
      )) {
        if (
          /^\d{1,3}$/.test(number)
            ? !pair[2].startsWith(number)
            : pair[2] !== number
        )
          continue;
        if (pair[1] === subjectInput.toLowerCase()) cost = 0;
        else if (!known && !pair[1].startsWith(subjectInput.toLowerCase()))
          cost = Math.min(cost, subject(pair[1]));
      }
      return Number.isFinite(cost) ? 1000 - cost : -Infinity;
    }
    if (!words.every((word) => text.includes(word))) {
      // An approximate text match can never displace a literal match.
      if (words.some((word) => /^\d/.test(word) && !text.includes(word)))
        return -Infinity;
      return -score(doc);
    }
    const titleWords = words.filter((word) => title.includes(word)).length;
    return title === wanted
      ? 1000
      : title.startsWith(wanted)
        ? 800
        : titleWords === words.length
          ? 600
          : titleWords
            ? 200 + Math.min(titleWords, 12) * 20
            : text.includes(wanted)
              ? 100
              : 50;
  }
  return rank;
}

/** Compile once per filter. Never send saved, draft or historical text to a remote service. */
export function createLocalTextMatcher(
  query: string,
  subjects?: ReadonlySet<string>,
) {
  const rank = localQuery(query, subjects);
  return (value: string) => {
    const text = normalizeLocalSearchText(value);
    return Number.isFinite(rank(text, indexFieldText(text), text));
  };
}

export function createLocalTextIndex<T>(
  items: readonly T[],
  fields: (item: T) => readonly string[],
) {
  const subjects = new Set<string>();
  const entries = items.map((item, order) => {
    const normalized = fields(item).map(normalizeLocalSearchText),
      text = normalized.join(" ");
    for (const pair of text.matchAll(
      /(?:^|[^a-z])([a-z][a-z&]{0,19})\s*\d{3,5}/g,
    ))
      subjects.add(pair[1].toUpperCase());
    return {
      item,
      order,
      title: normalized[0] ?? "",
      text,
      doc: indexFieldText(text),
    };
  });
  function select(query: string, ranked: boolean) {
    const rank = localQuery(query, subjects);
    const matches = entries.flatMap(({ item, order, title, text, doc }) => {
      const score = rank(text, doc, title);
      return Number.isFinite(score) ? [{ item, order, score }] : [];
    });
    if (ranked) matches.sort((a, b) => b.score - a.score || a.order - b.order);
    return matches.map((entry) => entry.item);
  }
  return {
    search: (query: string) => select(query, true),
    filter: (query: string) => select(query, false),
  };
}
