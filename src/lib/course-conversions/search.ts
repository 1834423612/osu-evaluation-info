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
  const q = (params.get("q") ?? "").trim();
  if (q.length > 150)
    throw new GuideQueryError("Query exceeds 150 characters.");
  const integer = (raw: string | null, fallback: number, max: number) => {
    if (raw === null) return fallback;
    if (!/^[1-9]\d*$/.test(raw) || Number(raw) > max)
      throw new GuideQueryError("Invalid pagination.");
    return Number(raw);
  };
  if (
    params.has("pageSize") &&
    params.has("limit") &&
    params.get("pageSize") !== params.get("limit")
  )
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
  const byNumber = new Map<string, Entry[]>();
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
          const n = course.number.toUpperCase(),
            numbered = byNumber.get(n);
          if (numbered) numbered.push(entry);
          else byNumber.set(n, [entry]);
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
        for (const word of guideWords(course.title)) {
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
  return {
    groups,
    entries: [...entries.values()],
    byNumber,
    subjects,
    titleWords,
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
  const exact = [...index.subjects].filter(
    ([k, labels]) =>
      k === code || [...labels].some((label) => key(label) === code),
  );
  if (exact.length)
    return { codes: new Set(exact.map(([k]) => k)), exact: true };
  // BIO is the reviewed RMP shorthand for old Biology 113; its number still has to match the guide.
  if (code === "bio" && index.subjects.has("biology"))
    return { codes: new Set(["biology"]), exact: false };
  const wanted = guideWords(value);
  const specificWords = wanted.filter(
    (word) => !["college", "department", "school"].includes(word),
  );
  if (specificWords.length >= 2 && specificWords.length < wanted.length) {
    const named = [...index.subjects].filter(([, labels]) =>
      [...labels].some(
        (label) => guideWords(label).join(" ") === specificWords.join(" "),
      ),
    );
    if (named.length)
      return { codes: new Set(named.map(([k]) => k)), exact: false };
  }
  if (code.length < 4 || !wanted.length)
    return { codes: new Set<string>(), exact: false };
  const ranked = [...index.subjects]
    .map(([k, labels]) => {
      let score = Infinity;
      for (const label of labels) {
        const actual = guideWords(label);
        // A single shared word cannot identify a multi-word department.
        if (wanted.length === 1 && actual.length !== 1) continue;
        if (wanted.length > 1 && actual.length === 1) continue;
        if (Math.abs(wanted.length - actual.length) > 1) continue;
        score = Math.min(score, scoreWords(wanted, actual));
      }
      return { k, score };
    })
    .filter((x) => Number.isFinite(x.score))
    .sort((a, b) => a.score - b.score);
  return {
    codes: new Set(
      ranked.filter((x) => x.score === ranked[0]?.score).map((x) => x.k),
    ),
    exact: false,
  };
}
function titleHits(index: Index, value: string) {
  const wanted = guideWords(value);
  if (!wanted.length || wanted.length > 20 || wanted.every((w) => w.length < 3))
    return [];
  const candidates = new Map<Entry, number>();
  for (const word of wanted) {
    const entries = new Set<Entry>();
    for (const [w, posting] of index.titleWords) {
      if (Number.isFinite(wordCost(word, w)))
        for (const entry of posting) entries.add(entry);
    }
    for (const entry of entries)
      candidates.set(entry, (candidates.get(entry) ?? 0) + 1);
  }
  const hits = [];
  for (const [entry, matched] of candidates) {
    if (matched < wanted.length && (matched < 2 || matched < wanted.length - 1))
      continue;
    let cost = Infinity;
    for (const title of entry.titles) {
      if (exactText(title) === exactText(value)) {
        cost = -1;
        break;
      }
      cost = Math.min(cost, scoreWords(wanted, guideWords(title)));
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
  return hits.filter(
    ({ entry }) =>
      entry.side === "quarter" ||
      [...entry.groups].some((g) => !quarterGroups.has(g)),
  );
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
export function searchGuide(index: Index, input: GuideQuery) {
  const { q, page, pageSize } = input;
  const output = (
    entries: Entry[],
    match: Match,
    classify: (entry: Entry) => ItemMatch = () =>
      match === "subject" || match === "exact" ? match : "approximate",
  ) => ({
    query: q,
    match,
    total: entries.length,
    page,
    pageSize,
    items: entries
      .slice((page - 1) * pageSize, page * pageSize)
      .map((entry) => resultItem(index, entry, classify(entry))),
  });
  if (!q || !/\p{L}/u.test(q) || key(q).length < 2)
    return output([], "insufficient");
  const course =
    /^([^\d]+?)\s*[-:#]?\s*(\d{2,5}(?:\.\d{1,4})?[a-z]{0,2})$/i.exec(q);
  if (course) {
    let subjectText = course[1].trim(),
      number = course[2].toUpperCase();
    let subject = resolveSubjects(index, subjectText);
    // Older bulletins print H241, 241H and sometimes E251. Only split a compact prefix
    // after recognizing the complete subject; a trailing H in ENGLISH belongs to its code.
    const honors = /^(.*?)([HE])$/i.exec(subjectText);
    if (
      honors &&
      honors[1].trim() &&
      (!subject.exact || /\s[HE]$/i.test(subjectText))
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
    if (key(subjectText).length < 2 && !subject.exact)
      return output([], "insufficient");
    const entries = (index.byNumber.get(number) ?? [])
      .filter((e) => subject.codes.has(key(e.course.subject)))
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
    );
  }
  // A malformed course identifier must not silently become a title search.
  if (/^\D*\d[\d\s.\-/:a-z]*$/i.test(q) && /\d\s*[-/:]\s*\d/.test(q))
    return output([], "insufficient");
  const subject = resolveSubjects(index, q);
  if (subject.exact) {
    const entries = index.entries
      .filter(
        (e) => e.side === "quarter" && subject.codes.has(key(e.course.subject)),
      )
      .sort((a, b) => compareText(courseKey(a.course), courseKey(b.course)));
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
    );
  }
  if (subject.codes.size) {
    const candidates = index.entries
      .filter(
        (e) => e.side === "quarter" && subject.codes.has(key(e.course.subject)),
      )
      .sort((a, b) => compareText(courseKey(a.course), courseKey(b.course)));
    return output(
      candidates,
      candidates.length
        ? subject.codes.size > 1
          ? "ambiguous"
          : "approximate"
        : "none",
    );
  }
  return output([], "none");
}
