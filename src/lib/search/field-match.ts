import type { SearchEvidence } from "./types";
import {
  editDistance,
  fold,
  processTerm,
  tokenize,
  spellingBudget,
  joinedWords,
  splitWord,
} from "./analyzer.ts";

/** Match one token at a time: a wildcard never crosses a person's word boundary. */
function globMatches(pattern: string, word: string) {
  const pieces = pattern.split("*");
  if (!word.startsWith(pieces[0])) return false;
  let offset = pieces[0].length;
  for (const part of pieces.slice(1, -1)) {
    const at = word.indexOf(part, offset);
    if (at < 0) return false;
    offset = at + part.length;
  }
  const last = pieces.at(-1)!;
  return word.endsWith(last) && word.length - last.length >= offset;
}

// Each tier exceeds the combined costs of the 24 allowed query tokens.
export const MATCH_TIER = 128;
export function fieldMatchMode(cost: number): SearchEvidence["mode"] {
  return cost >= 2 * MATCH_TIER
    ? "fuzzy"
    : cost >= MATCH_TIER
      ? "prefix"
      : "exact";
}

export type FieldText = { raw: string; words: string[] };
export function indexFieldText(value: string, instructor = false): FieldText {
  const tokens = tokenize(value);
  return {
    raw: value,
    words: instructor
      ? tokens
      : tokens.map((word) => processTerm(word) ?? word),
  };
}

/** A query is compiled once. Only tokens from one field or one instructor can satisfy it. */
export function fieldTextScore(
  input: string,
  {
    instructor = false,
    suggestNumbers = false,
  }: { instructor?: boolean; suggestNumbers?: boolean } = {},
) {
  const folded = fold(input).trim();
  const tokens = instructor
    ? (folded.match(/[\p{L}\p{N}*]+/gu) ?? [])
    : tokenize(input);
  const words = tokens.map(processTerm).filter((w): w is string => Boolean(w));
  const wanted = instructor || !words.length ? tokens : words;
  const valid =
    wanted.length > 0 &&
    wanted.length <= 24 &&
    wanted.every((word) => /[\p{L}\p{N}]/u.test(word));
  const costs = new Map<string, Map<string, number>>();
  function cost(needle: string, word: string) {
    if (needle === word) return 0;
    if (needle.includes("*")) return globMatches(needle, word) ? 1 : Infinity;
    const numeric = /^\d/.test(needle);
    if (numeric && !suggestNumbers) return Infinity;
    if (needle.length >= 2 && word.startsWith(needle)) return 1;
    const budget = numeric
      ? needle.length >= 3 && !needle.includes(".")
        ? 1
        : 0
      : spellingBudget(needle, wanted.length);
    if (!budget || Math.abs(word.length - needle.length) > budget)
      return Infinity;
    const distance = editDistance(needle, word, budget);
    return distance <= budget ? 2 + distance : Infinity;
  }
  function tokenCost(needle: string, word: string) {
    let cache = costs.get(needle);
    if (!cache) costs.set(needle, (cache = new Map()));
    let score = cache.get(word);
    if (score === undefined) {
      score = cost(needle, word);
      if (cache.size < 8192) cache.set(word, score);
    }
    return score;
  }
  function score(
    value: string | FieldText,
    corrections?: SearchEvidence["corrections"],
  ) {
    if (!valid) return Infinity;
    const doc =
      typeof value === "string" ? indexFieldText(value, instructor) : value;
    if (fold(doc.raw).trim() === folded) return 0;
    const actual = doc.words;
    const vocabulary = { has: (word: string) => actual.includes(word) };
    const joined = joinedWords(wanted, vocabulary);
    let worst = joined.length === wanted.length ? 0 : 3,
      total = 1;
    if (worst && corrections)
      corrections.push({ from: input, to: joined.join(" "), kind: "word" });
    for (const needle of joined) {
      let best = Infinity,
        replacement = "";
      for (const word of actual) {
        const part = tokenCost(needle, word);
        if (part < best) {
          best = part;
          replacement = word;
        }
        if (!best) break;
      }
      if (best > 1 && !/\d/.test(needle)) {
        const pair = splitWord(needle, vocabulary)[0];
        if (pair) {
          best = 3;
          replacement = pair.join(" ");
        }
      }
      if (!Number.isFinite(best)) return Infinity;
      if (best > 1 && corrections) {
        const to =
          tokenize(doc.raw)[actual.indexOf(replacement)] ?? replacement;
        corrections.push({
          from: tokens.find((t) => processTerm(t) === needle) ?? needle,
          to,
          kind: /^\d/.test(needle) ? "number" : "word",
        });
      }
      worst = Math.max(worst, best);
      total += best;
    }
    return worst * MATCH_TIER + total;
  }
  /** Candidate postings are a superset. Verify the complete value before ranking. */
  function candidates(postings: ReadonlyMap<string, Set<string>>) {
    const ids = new Set<string>();
    if (!valid) return ids;
    const first = wanted[0];
    const add = (word: string) => {
      for (const id of postings.get(word) ?? []) ids.add(id);
    };
    for (const word of postings.keys())
      if (Number.isFinite(tokenCost(first, word))) add(word);
    if (wanted[1]) add(first + wanted[1]);
    // Another document may use two separate words even if the joined spelling exists.
    for (const [left] of splitWord(first, {
      has: (word) => word !== first && postings.has(word),
    }))
      add(left);
    return ids;
  }
  return Object.assign(score, { candidates });
}
