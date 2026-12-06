import { editDistance, fold, terms } from "../search/analyzer.ts";

export type GuideCourse = { subject: string; number: string; title: string };
export type GuideRow = {
  group: string;
  page: number;
  quarter: GuideCourse | null;
  semester: GuideCourse | null;
  raw: string;
  note: string;
  relation: string;
  noteReferences?: GuideCourse[];
};
type Side = "quarter" | "semester" | "note";
type Entry = {
  side: Side;
  course: GuideCourse;
  groups: Set<string>;
  titles: Set<string>;
};
export type GuideQuery = { q: string; page: number; pageSize: number };
type ItemMatch = "exact" | "approximate" | "subject" | "note";
type Match =
  "exact" | "approximate" | "ambiguous" | "subject" | "none" | "insufficient";
export class GuideQueryError extends Error {}
const key = (s: string) => fold(s).replace(/[^a-z0-9]/g, "");
const courseKey = (c: GuideCourse) =>
  key(c.subject) + ":" + c.number.trim().toUpperCase();
const exactText = (s: string) =>
  fold(s)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const guideWords = (s: string) => [...new Set(terms(s))];
const compareText = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
}).compare;

// Historical labels independently checked in the 2011–2012 Course Offerings Bulletin,
// pp. 1 and 415 (https://hdl.handle.net/1811/51194). Distinct ArtsSci and ArtsCol remain separate.
const historicalNames: Record<string, string[]> = {
  artscol: ["College of the Arts", "Arts College"],
  acctmis: ["Accounting and Management Information Systems"],
};
export function parseGuideQuery(params: URLSearchParams): GuideQuery {
  const seen = new Set<string>();
  for (const name of params.keys()) {
    if (!["q", "page", "pageSize", "limit"].includes(name) || seen.has(name))
      throw new GuideQueryError("Unknown or repeated query parameter.");
    seen.add(name);
  }
  const raw = params.get("q") ?? "";
  const q = raw.trim();
  if (raw.length > 150)
    throw new GuideQueryError("Query exceeds 150 characters.");
  const integer = (raw: string | null, fallback: number, max: number) => {
    if (raw === null) return fallback;
    if (!/^[1-9]\d*$/.test(raw) || Number(raw) > max)
      throw new GuideQueryError("Invalid pagination.");
    return Number(raw);
  };
  if (params.has("pageSize") && params.has("limit"))
    throw new GuideQueryError("Conflicting page sizes.");
  return {
    q,
    page: integer(params.get("page"), 1, 100000),
    pageSize: integer(params.get("pageSize") ?? params.get("limit"), 20, 100),
  };
}

export function createGuideIndex(
  rows: GuideRow[],
  vocabulary: { code: string; title: string }[] = [],
) {
  const groups = new Map<string, GuideRow[]>();
  const entries = new Map<string, Entry>();
  const byCourse = new Map<string, Entry[]>();
  const quarterSubjects = new Map<string, Entry[]>();
  const titleFields = new Map<string, { text: string; words: string[] }>();
  const subjectKeys = new Map<string, Set<string>>();
  const indexedLabels = new Map<string, { code: string; words: string[] }[]>();
  const subjects = new Map<string, Set<string>>();
  const titleWords = new Map<string, Set<Entry>>();
  const currentNames = new Map(vocabulary.map((x) => [key(x.code), x.title]));
  for (const row of rows) {
    const members = groups.get(row.group);
    if (members) members.push(row);
    else groups.set(row.group, [row]);
  }
  for (const row of rows) {
    const references: { side: Side; course: GuideCourse | null }[] = [
      { side: "quarter", course: row.quarter },
      { side: "semester", course: row.semester },
    ];
    for (const course of row.noteReferences ?? []) {
      if (
        !course.subject ||
        groups
          .get(row.group)!
          .some((r) =>
            [r.quarter, r.semester].some(
              (c) => c && courseKey(c) === courseKey(course),
            ),
          )
      )
        continue;
      references.push({ side: "note", course });
    }
    for (const { side, course } of references) {
      if (!course?.number) continue;
      const code = key(course.subject);
      // A number printed without a subject has no cross-block identity.
      const id =
        side +
        ":" +
        (code ? courseKey(course) : row.group + ":" + course.number);
      let entry = entries.get(id);
      if (!entry) {
        entry = { side, course, groups: new Set(), titles: new Set() };
        entries.set(id, entry);
        if (code) {
          const id = courseKey(course);
          const numbered = byCourse.get(id);
          if (numbered) numbered.push(entry);
          else byCourse.set(id, [entry]);
          if (side === "quarter") {
            const list = quarterSubjects.get(code);
            if (list) list.push(entry);
            else quarterSubjects.set(code, [entry]);
          }
          let labels = subjects.get(code);
          if (!labels) {
            labels = new Set();
            subjects.set(code, labels);
          }
          labels.add(course.subject);
          const current = currentNames.get(code);
          if (current) labels.add(current);
          for (const label of historicalNames[code] ?? []) labels.add(label);
        }
      }
      entry.groups.add(row.group);
      if (course.title && !entry.titles.has(course.title)) {
        entry.titles.add(course.title);
        let field = titleFields.get(course.title);
        if (!field) {
          field = {
            text: exactText(course.title),
            words: guideWords(course.title),
          };
          titleFields.set(course.title, field);
        }
        for (const word of field.words) {
          let found = titleWords.get(word);
          if (!found) {
            found = new Set();
            titleWords.set(word, found);
          }
          found.add(entry);
        }
      }
    }
  }
  for (const [code, labels] of subjects) {
    for (const label of labels) {
      const normalized = key(label),
        codes = subjectKeys.get(normalized);
      if (codes) codes.add(code);
      else subjectKeys.set(normalized, new Set([code]));
      const words = guideWords(label),
        lookup = words.join(" "),
        refs = indexedLabels.get(lookup);
      if (refs) refs.push({ code, words });
      else indexedLabels.set(lookup, [{ code, words }]);
    }
  }
  // Corpus-only structures. Lazy subject sorting avoids charging the first course-number request.
  return {
    groups,
    byCourse,
    quarterSubjects,
    sortedSubjects: new Set<string>(),
    subjectKeys,
    indexedLabels,
    titleWords,
    titleFields,
    similarWords: wordLookup(titleWords),
    titleCache: new Map<string, { entry: Entry; cost: number }[]>(),
  };
}
type Index = ReturnType<typeof createGuideIndex>;

// Only allow short input as an exact complete subject. One extra/missing substantive
// word needs two independently matching words. Course numbers never enter the fuzzy matcher.
function wordCost(a: string, b: string) {
  if (a === b) return 0;
  if (/\d/.test(a) || /\d/.test(b)) return Infinity;
  if (a.length < 4 || b.length < 4) return Infinity;
  const budget = Math.min(a.length, b.length) >= 8 ? 2 : 1;
  if (Math.abs(a.length - b.length) > budget) return Infinity;
  const d = editDistance(a, b, budget);
  return d <= budget ? d : Infinity;
}
// With k insertions, deletions, substitutions or adjacent swaps, at least one of k+1
// disjoint fragments separated by a character must survive unchanged. Verify every shortlist
// member with the original distance function; all printed course numbers stay literal.
function wordLookup(postings: Map<string, Set<Entry>>) {
  let fragments: Map<string, string[]> | undefined;
  const cache = new Map<string, string[]>();
  return (word: string): string[] => {
    if (word.length < 4 || /\d/.test(word) || word.length > 64)
      return postings.has(word) ? [word] : [];
    const cached = cache.get(word);
    if (cached) {
      cache.delete(word);
      cache.set(word, cached);
      return cached;
    }
    if (!fragments) {
      fragments = new Map();
      for (const token of postings.keys()) {
        if (token.length < 4 || /\d/.test(token)) continue;
        const unique = new Set<string>();
        for (let i = 0; i < token.length; i++)
          for (let width = 1; width <= 3 && i + width <= token.length; width++)
            unique.add(token.slice(i, i + width));
        for (const part of unique) {
          const list = fragments.get(part);
          if (list) list.push(token);
          else fragments.set(part, [token]);
        }
      }
    }
    const k = word.length >= 8 ? 2 : 1,
      width = Math.min(3, Math.floor((word.length - k) / (k + 1)));
    const candidates = new Set<string>();
    for (let i = 0; i <= k; i++) {
      const start = i * (width + 1),
        part = word.slice(start, start + width);
      for (const token of fragments.get(part) ?? [])
        if (Math.abs(token.length - word.length) <= k) candidates.add(token);
    }
    const matches = [...candidates].filter((token) =>
      Number.isFinite(wordCost(word, token)),
    );
    if (postings.has(word)) {
      if (cache.size >= 128) cache.delete(cache.keys().next().value!);
      cache.set(word, matches);
    }
    return matches;
  };
}
function scoreWords(wanted: string[], actual: string[]) {
  if (!wanted.length || !actual.length) return Infinity;
  const available = new Set(actual);
  let matched = 0,
    edits = 0;
  for (const word of [...wanted].sort(
    (a, b) => Number(actual.includes(b)) - Number(actual.includes(a)),
  )) {
    let bestWord = "",
      best = Infinity;
    for (const token of available) {
      const score = wordCost(word, token);
      if (score < best) {
        best = score;
        bestWord = token;
      }
      if (best === 0) break;
    }
    if (!bestWord && /\d/.test(word)) return Infinity;
    if (bestWord) {
      available.delete(bestWord);
      matched++;
      edits += best;
    }
  }
  const extra = wanted.length - matched,
    missing = actual.length - matched;
  if (!matched || (extra && (extra > 1 || matched < 2))) return Infinity;
  return edits * 3 + extra * 8 + missing;
}
function resolveSubjects(index: Index, value: string) {
  const code = key(value);
  const exact = index.subjectKeys.get(code);
  if (exact) return { codes: exact, exact: true };
  // BIO is the reviewed RMP shorthand for old Biology 113; its number still has to match the guide.
  if (code === "bio" && index.subjectKeys.has("biology"))
    return { codes: new Set(["biology"]), exact: false };
  const wanted = guideWords(value);
  const specificWords = wanted.filter(
    (word) => !["college", "department", "school"].includes(word),
  );
  if (specificWords.length >= 2 && specificWords.length < wanted.length) {
    const named = index.indexedLabels.get(specificWords.join(" "));
    if (named)
      return { codes: new Set(named.map((v) => v.code)), exact: false };
  }
  if (code.length < 4 || !wanted.length)
    return { codes: new Set<string>(), exact: false };
  let best = Infinity;
  const codes = new Set<string>();
  for (const labels of index.indexedLabels.values()) {
    const actual = labels[0].words;
    if (
      (wanted.length === 1) !== (actual.length === 1) ||
      Math.abs(wanted.length - actual.length) > 1
    )
      continue;
    const score = scoreWords(wanted, actual);
    if (!Number.isFinite(score) || score > best) continue;
    if (score < best) {
      best = score;
      codes.clear();
    }
    for (const { code } of labels) codes.add(code);
  }
  return { codes, exact: false };
}
function quarterEntries(index: Index, codes: Set<string>) {
  let result: Entry[] = [];
  for (const code of codes) {
    const list = index.quarterSubjects.get(code);
    if (!list) continue;
    if (!index.sortedSubjects.has(code)) {
      list.sort((a, b) => compareText(a.course.number, b.course.number));
      index.sortedSubjects.add(code);
    }
    if (codes.size === 1) return list;
    result = result.concat(list);
  }
  return result.sort((a, b) =>
    compareText(courseKey(a.course), courseKey(b.course)),
  );
}
function titleHits(index: Index, value: string) {
  const wanted = guideWords(value);
  if (!wanted.length || wanted.length > 20 || wanted.every((w) => w.length < 3))
    return [];
  const text = exactText(value),
    cacheKey = JSON.stringify([text, wanted]),
    cached = index.titleCache.get(cacheKey);
  if (cached) {
    index.titleCache.delete(cacheKey);
    index.titleCache.set(cacheKey, cached);
    return cached;
  }
  const candidates = new Map<Entry, number>();
  for (const word of wanted) {
    const entries = new Set<Entry>();
    for (const token of index.similarWords(word))
      for (const entry of index.titleWords.get(token)!) entries.add(entry);
    for (const entry of entries)
      candidates.set(entry, (candidates.get(entry) ?? 0) + 1);
  }
  const hits = [];
  for (const [entry, matched] of candidates) {
    if (matched < wanted.length && (matched < 2 || matched < wanted.length - 1))
      continue;
    let cost = Infinity;
    for (const title of entry.titles) {
      const field = index.titleFields.get(title)!;
      if (field.text === text) {
        cost = -1;
        break;
      }
      cost = Math.min(cost, scoreWords(wanted, field.words));
    }
    if (Number.isFinite(cost)) hits.push({ entry, cost });
  }
  hits.sort(
    (a, b) =>
      a.cost - b.cost ||
      Number(a.entry.side === "semester") -
        Number(b.entry.side === "semester") ||
      compareText(courseKey(a.entry.course), courseKey(b.entry.course)),
  );
  // A title shared by both eras of a single block should be displayed once.
  const quarterGroups = new Set(
    hits
      .filter((h) => h.entry.side === "quarter")
      .flatMap((h) => [...h.entry.groups]),
  );
  const ranked = hits.filter(
    ({ entry }) =>
      entry.side === "quarter" ||
      [...entry.groups].some((g) => !quarterGroups.has(g)),
  );
  // Cache only exact titles or individual words present in the corpus, never arbitrary
  // unsuccessful searches. The 32-entry/512-hit limits cap retained result references.
  if (
    ranked.length > 0 &&
    ranked.length <= 512 &&
    (ranked[0].cost < 0 ||
      (wanted.length === 1 && text === wanted[0] && index.titleWords.has(text)))
  ) {
    if (index.titleCache.size >= 32)
      index.titleCache.delete(index.titleCache.keys().next().value!);
    index.titleCache.set(cacheKey, ranked);
  }
  return ranked;
}
function resultItem(index: Index, entry: Entry, match: ItemMatch) {
  const rows = [...entry.groups].flatMap((g) => index.groups.get(g) ?? []);
  const targets = new Set(
    rows.flatMap((r) => (r.semester ? [courseKey(r.semester)] : [])),
  );
  const incomplete = rows.some(
    (r) => !r.quarter?.subject || !r.semester?.subject,
  );
  const status = incomplete
    ? targets.size > 1
      ? "mixed"
      : "incomplete"
    : targets.size > 1
      ? "multiple"
      : "single";
  return {
    quarter:
      entry.side === "quarter"
        ? entry.course
        : entry.side === "semester" && rows.length === 1
          ? rows[0].quarter
          : null,
    noteReference: entry.side === "note" ? entry.course : null,
    semester: entry.side === "semester" ? entry.course : null,
    matchedSide: entry.side,
    match: entry.side === "note" ? "note" : match,
    status,
    rows,
    pages: [...new Set(rows.map((r) => r.page))].sort((a, b) => a - b),
  };
}
export const insufficientGuideQuery = (q: string) =>
  !q || !/\p{L}/u.test(q) || key(q).length < 2;
export function searchGuide(index: Index, input: GuideQuery) {
  const { q, page, pageSize } = input;
  const output = (
    entries: Entry[],
    match: Match,
    classify: (entry: Entry) => ItemMatch = () =>
      match === "subject" || match === "exact" ? match : "approximate",
    ambiguity?: "subject" | "entries" | "title",
  ) => ({
    query: q,
    match,
    ...(match === "ambiguous" && { ambiguity }),
    total: entries.length,
    page,
    pageSize,
    items: entries
      .slice((page - 1) * pageSize, page * pageSize)
      .map((entry) => resultItem(index, entry, classify(entry))),
  });
  if (insufficientGuideQuery(q)) return output([], "insufficient");
  const course =
    /^([^\d]+?)\s*[-:#]?\s*(\d{2,5}(?:\.\d{1,4})?[a-z]{0,2})$/i.exec(q);
  if (course) {
    let subjectText = course[1].trim(),
      number = course[2].toUpperCase();
    let subject;
    // Older bulletins print H241, 241H and sometimes E251. Only split a compact prefix
    // after recognizing the complete subject; a trailing H in ENGLISH belongs to its code.
    const honors = /^(.*?)([HE])$/i.exec(subjectText);
    if (
      honors &&
      honors[1].trim() &&
      (!index.subjectKeys.has(key(subjectText)) || /\s[HE]$/i.test(subjectText))
    ) {
      const shorter = resolveSubjects(index, honors[1].trim());
      if (
        /\s[HE]$/i.test(subjectText) ||
        shorter.exact ||
        key(honors[1]) === "bio"
      ) {
        subjectText = honors[1].trim();
        subject = shorter;
        number = honors[2].toUpperCase() + number;
      }
    }
    subject ??= resolveSubjects(index, subjectText);
    if (key(subjectText).length < 2 && !subject.exact)
      return output([], "insufficient");
    const entries = [...subject.codes]
      .flatMap((code) => index.byCourse.get(code + ":" + number) ?? [])
      .sort((a, b) => Number(a.side === "note") - Number(b.side === "note"));
    return output(
      entries,
      !entries.length
        ? "none"
        : subject.codes.size > 1 || entries.length > 1
          ? "ambiguous"
          : subject.exact && entries[0].side !== "note"
            ? "exact"
            : "approximate",
      () => (subject.exact ? "exact" : "approximate"),
      subject.codes.size > 1 ? "subject" : "entries",
    );
  }
  // A malformed course identifier must not silently become a title search.
  if (/^\D*\d[\d\s.\-/:a-z]*$/i.test(q) && /\d\s*[-/:]\s*\d/.test(q))
    return output([], "insufficient");
  const exact = index.subjectKeys.get(key(q));
  if (exact) {
    const entries = quarterEntries(index, exact);
    if (entries.length) return output(entries, "subject");
  }
  const hits = titleHits(index, q);
  if (hits.length) {
    const costs = new Map(hits.map((hit) => [hit.entry, hit.cost]));
    return output(
      hits.map((h) => h.entry),
      hits.filter((h) => h.cost === hits[0].cost).length > 1
        ? "ambiguous"
        : hits[0].cost < 0
          ? "exact"
          : "approximate",
      (entry) => ((costs.get(entry) ?? 0) < 0 ? "exact" : "approximate"),
      "title",
    );
  }
  const subject = resolveSubjects(index, q);
  if (subject.codes.size) {
    const candidates = quarterEntries(index, subject.codes);
    return output(
      candidates,
      candidates.length
        ? subject.codes.size > 1
          ? "ambiguous"
          : "approximate"
        : "none",
      undefined,
      "subject",
    );
  }
  return output([], "none");
}
