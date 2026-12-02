import type { SearchEvidence } from "./types";
import {
  editDistance,
  fold,
  processTerm,
  tokenize,
  typoBudget,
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
const MATCH_TIER = 128;
export function fieldMatchMode(cost: number): SearchEvidence["mode"] {
  return cost >= 2 * MATCH_TIER
    ? "fuzzy"
    : cost >= MATCH_TIER
      ? "prefix"
      : "exact";
}

/** Compile the input once. Lower scores put exact words ahead of prefixes and typos. */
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
  const words = tokens
    .map((word) => processTerm(word))
    .filter((w): w is string => Boolean(w));
  const wanted = instructor || !words.length ? tokens : words;
  const valid =
    wanted.length > 0 &&
    wanted.length <= 24 &&
    wanted.every((word) => /[\p{L}\p{N}]/u.test(word));
  const costs = wanted.map(() => new Map<string, number>());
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
      : typoBudget(needle) ||
        (needle.length === 3 && wanted.length > 1 ? 1 : 0);
    if (!budget || Math.abs(word.length - needle.length) > budget)
      return Infinity;
    const distance = editDistance(needle, word, budget);
    return distance <= budget ? 2 + distance : Infinity;
  }
  return (value: string) => {
    if (!valid) return Infinity;
    if (fold(value).trim() === folded) return 0;
    const tokens = tokenize(value);
    const actual = instructor
      ? tokens
      : tokens.map((word) => processTerm(word) ?? word);
    let worst = 0;
    let total = 1;
    for (const [index, needle] of wanted.entries()) {
      let best = Infinity;
      const cache = costs[index];
      for (const word of actual) {
        let score = cache.get(word);
        if (score === undefined) {
          score = cost(needle, word);
          if (cache.size < 8192) cache.set(word, score);
        }
        best = Math.min(best, score);
        if (!best) break;
      }
      if (!Number.isFinite(best)) return Infinity;
      worst = Math.max(worst, best);
      total += best;
    }
    return worst * MATCH_TIER + total;
  };
}
