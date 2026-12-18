import { prerequisiteHeading } from "../catalog/prerequisite-heading.ts";
import { catalogSubjectNames } from "./catalog-keywords.ts";
import { fold } from "./analyzer.ts";

export function prerequisiteText(description: string) {
  const value = description
    .normalize("NFKC")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ");
  const parts: string[] = [];
  let rest = value,
    heading = prerequisiteHeading(rest);
  while (heading) {
    const header = rest.slice(heading.start, heading.end);
    rest = rest.slice(heading.end);
    heading = prerequisiteHeading(rest);
    // Cut independent restrictions, but retain credit thresholds and GE
    // conditions that introduce a course within the prerequisite sentence.
    const clause = rest
      .slice(0, heading?.start)
      .split(
        /\b(?:co[ -]?req(?:uisite)?s?|(?<!or )concur(?:rent)?(?=\s*[:.(])|not (?:open|available)|repeatab(?:le|ility)|cross[- ]listed)\b|[.]\s+(?=GE (?:foundation|theme)\b|credit hours\b)/i,
      )[0]
      .trim();
    if (clause)
      parts.push(
        parts.length || /concur|coreq/i.test(header)
          ? header + " " + clause
          : clause,
      );
  }
  return parts.join(" ");
}

const connector =
  /^(?:in|of|and|or|for|with|either|both|concurrent|is|only|to|above|before|from|than|except|through|course|credit|numbered|taking|level|grade|concur|corequisites|beyond|completed|include|including|instead|repeat|after|at|like|complete|completion|equivalent|passing|prereq|prerequisite|following|groups?|courses|requirements)$/i;
const listGap =
  /^(?:[,;/()]|\b(?:and|or|to|through|either|in)\b|\(\s*(?:[a-z]{2,14}\s*)?\d{3}(?:\.\d+)?[a-z]?\s*\)|\s)*$/i;
type Subject = { code: string; label: string };

/** Resolve a mention for retrieval only. In particular "or" does not prove eligibility.
 * Build the alias dictionary once per publication, not once per description. */
export function createPrerequisiteReader(subjects: readonly Subject[]) {
  const aliases = new Map<string, string>();
  for (const [code, title] of catalogSubjectNames) {
    const name = fold(title).trim();
    aliases.set(name, aliases.has(name) ? "" : code);
  }
  for (const code of catalogSubjectNames.keys()) aliases.set(fold(code), code);
  for (const { code, label } of subjects) {
    const name = fold(label).trim();
    aliases.set(
      name,
      aliases.has(name) && aliases.get(name) !== code ? "" : code,
    );
  }
  for (const { code } of subjects) aliases.set(fold(code), code);
  function named(gap: string) {
    const end = gap.replace(/[\s:#-]+$/, "");
    const last = end.match(/([a-z][a-z&-]*)$/i)?.[1];
    if (!last || connector.test(last)) return;
    // A department need not offer a section in the selected term.
    const phrase = fold(end).split(" ").slice(-10);
    for (let i = 0; i < phrase.length; i++) {
      const name = phrase
        .slice(i)
        .join(" ")
        .replace(/^[^a-z]+/, "");
      if (aliases.has(name)) return aliases.get(name);
    }
    return (
      aliases.get(fold(last)) ??
      (/^[A-Z][A-Za-z&-]{1,19}$/.test(last) ? last.toUpperCase() : "")
    );
  }
  return (description: string, owner: string) => {
    const wording = prerequisiteText(description);
    const codes = new Set<string>();
    let previous = 0;
    let subject = owner;
    for (const match of wording.matchAll(
      /(?<![\d.])\d{4}(?:\.(?:\d{1,3}|xx?))?[a-z]{0,2}(?!\w|\.[x\d])/gi,
    )) {
      const gap = wording.slice(previous, match.index);
      const number = match[0].toUpperCase();
      const carry = previous > 0 && listGap.test(gap);
      previous = match.index + match[0].length;
      if (
        /(?:\b(?:autumn|spring|fall|summer|year|during|since|after|before|from|in|au|sp|su))\s*$/i.test(
          gap,
        ) &&
        /^(?:19|20)\d\d$/.test(number) &&
        !/\bgrade\b.*\bin $/i.test(gap)
      )
        continue;
      if (!carry) subject = named(gap) ?? owner;
      if (subject && !number.includes(".X")) codes.add(subject + " " + number);
    }
    return { wording, codes: [...codes] };
  };
}
