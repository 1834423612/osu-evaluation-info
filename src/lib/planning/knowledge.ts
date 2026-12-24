import { referenceCampuses } from "./reference-model.ts";
import { publicUrl } from "./curriculum.ts";
import { z } from "zod";

const identifier = z.string().regex(/^[\w.-]{1,80}$/);
const term = z.string().regex(/^(SP|SU|AU)20\d\d$/);
export const knowledgeScope = z.strictObject({
  program: identifier,
  version: identifier,
  track: identifier,
  career: identifier,
  campus: z.enum(referenceCampuses),
  requirementTerm: term,
  population: identifier,
});
export type KnowledgeScope = z.infer<typeof knowledgeScope>;
export const knowledgeKinds = [
  "eligibility",
  "degree_requirement",
  "admission",
  "campus_change",
  "example_sequence",
  "workload",
  "advisory",
] as const;
type Kind = (typeof knowledgeKinds)[number];
type Origin = { span: string; scope: KnowledgeScope };
export type Rule = Origin &
  (
    | { op: "course"; code: string }
    | { op: "any" | "all" | "atLeast" | "exact"; args: Rule[]; count?: number }
  );
export function termOrdinal(value: string) {
  term.parse(value);
  return (
    Number(value.slice(2)) * 3 + ["SP", "SU", "AU"].indexOf(value.slice(0, 2))
  );
}

/** Only parsed, labelled rule fields are candidates. Free prose never enters the grammar. */
export function parseRule(
  text: string,
  subjects: readonly string[],
  evidence: Origin,
): Rule {
  const origin = {
    scope: knowledgeScope.parse(evidence.scope),
    span: identifier.parse(evidence.span),
  };
  if (text.length > 2000) throw Error("Rule too long");
  const tokens = text.toUpperCase().match(/[(),]|[^\s(),]+/g) ?? [];
  if (tokens.length > 180) throw Error("Rule too complex");
  let at = 0;
  const seen = new Set<string>();
  function consume(token: string) {
    if (tokens[at] !== token) return false;
    at++;
    return true;
  }
  function expect(token: string) {
    if (!consume(token)) throw Error("Unrecognized rule syntax");
  }
  function atom(): Rule {
    if (consume("(")) {
      const node = expression();
      expect(")");
      return node;
    }
    const exact = consume("EXACT");
    if (exact || /^\d+$/.test(tokens[at] ?? "")) {
      const count = Number(tokens[at++]);
      expect("OF");
      expect("(");
      const args = [atom()];
      while (consume(",")) args.push(atom());
      expect(")");
      if (!Number.isInteger(count) || count < 1 || count > args.length)
        throw Error("Unsupported minimum");
      return { ...origin, op: exact ? "exact" : "atLeast", count, args };
    }
    const subject = tokens[at++],
      number = tokens[at++];
    const code = subject + " " + number;
    if (
      !subjects.includes(subject) ||
      !/^[A-Z][A-Z&]{1,11}$/.test(subject) ||
      !/^\d{4}(?:\.\d{1,2})?[A-Z]?$/.test(number) ||
      seen.has(code)
    )
      throw Error("Ambiguous course");
    seen.add(code);
    return { ...origin, op: "course", code };
  }
  function conjunction(): Rule {
    const args = [atom()];
    while (consume("AND")) args.push(atom());
    return args.length === 1 ? args[0] : { ...origin, op: "all", args };
  }
  function expression(): Rule {
    const args = [conjunction()];
    while (consume("OR")) args.push(conjunction());
    return args.length === 1 ? args[0] : { ...origin, op: "any", args };
  }
  const result = expression();
  if (at !== tokens.length) throw Error("Unsupported condition");
  return result;
}

export function evaluateRule(
  rule: Rule,
  completed: Readonly<Record<string, boolean | null>>,
): boolean | null {
  if (rule.op === "course") return completed[rule.code] ?? null;
  const answers = rule.args.map((arg) => evaluateRule(arg, completed));
  const minimum = answers.filter((a) => a === true).length;
  const maximum = answers.filter((a) => a !== false).length;
  const required =
    rule.op === "all" ? answers.length : rule.op === "any" ? 1 : rule.count!;
  if (maximum < required || (rule.op === "exact" && minimum > required))
    return false;
  if (minimum < required || (rule.op === "exact" && maximum > required))
    return null;
  return true;
}

const scopeFields = knowledgeScope.keyof().options;
export function compileDecision(
  item: Origin & {
    kind: Kind;
    state: string;
    from: string;
    until: string;
    rule: Rule;
  },
  target: KnowledgeScope & { term: string },
  completed: Readonly<Record<string, boolean | null>>,
  enabled: readonly Kind[] = [],
) {
  if (
    item.state !== "approved" ||
    !enabled.includes(item.kind) ||
    !["degree_requirement", "eligibility"].includes(item.kind) ||
    !knowledgeScope.safeParse(item.scope).success ||
    !term.safeParse(target.term).success ||
    !term.safeParse(item.from).success ||
    !term.safeParse(item.until).success ||
    scopeFields.some((k) => item.scope[k] !== target[k]) ||
    termOrdinal(target.term) < termOrdinal(item.from) ||
    termOrdinal(target.term) >= termOrdinal(item.until)
  )
    return null;
  const matches = (rule: Rule): boolean =>
    rule.span === item.span &&
    scopeFields.every((k) => rule.scope[k] === item.scope[k]) &&
    (rule.op === "course" || rule.args.every(matches));
  return matches(item.rule) ? evaluateRule(item.rule, completed) : null;
}

export type KnowledgeBinding = {
  referenceEdition: string;
  catalogPublication: string;
  knowledgeRelease: string;
};
export async function bindKnowledge<T extends KnowledgeBinding>(
  expected: KnowledgeBinding,
  load: () => Promise<T[]>,
) {
  for (let i = 0; i < 2; i++) {
    try {
      const items = await load();
      if (
        items.length &&
        items.every(
          (row) =>
            row.referenceEdition === expected.referenceEdition &&
            row.catalogPublication === expected.catalogPublication &&
            row.knowledgeRelease === expected.knowledgeRelease,
        )
      )
        return { status: "ready" as const, items };
    } catch {
      break;
    }
  }
  return { status: "review" as const, items: [] as T[] };
}

export type KnowledgeContext = KnowledgeBinding & {
  scope: KnowledgeScope;
  term: string;
};
const courseCode = z
  .string()
  .regex(/^[A-Z][A-Z&]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?$/);
const common = z.object({
  claim: z.string().regex(/^[a-f0-9]{64}$/),
  course: courseCode,
  source: publicUrl,
  from: term,
  untilExclusive: term,
});
const hint = z.discriminatedUnion("kind", [
  common.extend({
    kind: z.literal("example_sequence"),
    status: z.literal("approved"),
    before: courseCode,
  }),
  common.extend({
    kind: z.literal("workload"),
    status: z.literal("approved"),
    term,
    classNumber: z.string().regex(/^\d{1,12}$/),
    weeklyHours: z.number().min(0).max(168),
  }),
  common.extend({ kind: z.literal("conflict"), status: z.literal("review") }),
]);
export type KnowledgeHint = z.infer<typeof hint>;
export type KnowledgeHints = KnowledgeContext & { items: KnowledgeHint[] };
const payload = z.object({
  scope: knowledgeScope,
  term,
  referenceEdition: identifier,
  catalogPublication: identifier,
  knowledgeRelease: identifier,
  items: z.array(z.unknown()).max(200),
});
/** Optional ranking signals only. Missing or stale evidence cannot authorize a course. */
export function knowledgeHints(
  input: unknown,
  expected?: KnowledgeContext | null,
): KnowledgeHint[] {
  const result = payload.safeParse(input);
  if (!result.success || !expected) return [];
  const data = result.data;
  if (
    data.term !== expected.term ||
    data.referenceEdition !== expected.referenceEdition ||
    data.catalogPublication !== expected.catalogPublication ||
    data.knowledgeRelease !== expected.knowledgeRelease ||
    scopeFields.some((key) => data.scope[key] !== expected.scope?.[key])
  )
    return [];
  for (const raw of data.items) {
    if (!raw || typeof raw !== "object") return [];
    for (const key of [
      "knowledgeRelease",
      "referenceEdition",
      "catalogPublication",
    ] as const) {
      if (key in raw && Reflect.get(raw, key) !== expected[key]) return [];
    }
    if ("scope" in raw) {
      const itemScope = knowledgeScope.safeParse(raw.scope);
      if (
        !itemScope.success ||
        scopeFields.some((key) => itemScope.data[key] !== data.scope[key])
      )
        return [];
    }
  }
  return data.items.flatMap((raw) => {
    const parsed = hint.safeParse(raw);
    if (!parsed.success) return [];
    const row = parsed.data;
    if (row.kind === "example_sequence" && row.course === row.before) return [];
    if (row.kind === "workload" && row.term !== data.term) return [];
    if (
      termOrdinal(row.from) > termOrdinal(data.term) ||
      termOrdinal(row.untilExclusive) <= termOrdinal(data.term)
    )
      return [];
    return [row];
  });
}
