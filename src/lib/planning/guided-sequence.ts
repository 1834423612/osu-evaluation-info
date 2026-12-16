import type {
  CatalogRule,
  Requisite,
  TermOffering,
} from "./reference-model.ts";
import type { Ordering, Predicate, Slot } from "./reference-optimizer.ts";
import type { Route } from "./reference-needs.ts";
import type { prepareStudy, StudyInput } from "./reference-profile.ts";
import { exactHours, type campusIndex } from "./study-campus.ts";
type Index = ReturnType<typeof campusIndex>;
type Profile = ReturnType<typeof prepareStudy>;

const distinct = (list: string[]) => [...new Set(list)];
const numeric = (code: string) => Number.parseInt(code.split(" ")[1], 10);
const collect = (r: Requisite | null): string[] =>
  r?.code
    ? [r.code]
    : r?.arg
      ? collect(r.arg)
      : (r?.args?.flatMap(collect) ?? []);
const positive = (r: CatalogRule) =>
  ["prerequisite", "prerequisite_or_concurrent", "concurrent"].includes(r.kind);
export function statedCodes(r: CatalogRule) {
  return distinct([...r.mentions, ...collect(r.expression)]);
}

const course = (code: string, order: Ordering = "before"): Predicate => ({
  op: "course",
  code,
  order,
});
const all = (...args: Predicate[]): Predicate => ({ op: "all", args });
const any = (...args: Predicate[]): Predicate => ({ op: "any", args });
const review = (
  rule: CatalogRule,
  reason = "program_condition",
): Predicate => ({ op: "review", message: rule.text, reason, cost: 4 });
const sameCodes = (a: string[], b: string[]) =>
  a.length === b.length && b.every((code) => a.includes(code));
const exactCourses = (
  node: Requisite | undefined,
  op: string,
  codes: string[],
) =>
  node?.op === op &&
  node.args?.length === codes.length &&
  node.args.every((a) => a.op === "course" && a.code) &&
  sameCodes(collect(node), codes);

// Do not use an ambiguous offering or one favorable term of a conflicting
// snapshot as evidence for a catalog exception.
function corroborates(
  index: Index,
  code: string,
  valid: (r: TermOffering) => boolean,
  campus?: TermOffering["campus"],
) {
  let identity: string | undefined;
  for (const [key, row] of index.offerings.get(code) ?? []) {
    if (campus && !key.startsWith(campus + "|")) continue;
    if (!row?.verifiedRules || exactHours(row) === null || !valid(row))
      return false;
    const keyId = row.courseId + "|" + row.offering;
    if (identity && identity !== keyId) return false;
    identity = keyId;
  }
  return !!identity;
}
const inProgram = (input: StudyInput, code: string, parent?: string) =>
  input.tree.nodes.some(
    (n) =>
      (!parent || n.parent === parent) &&
      !n.check &&
      !n.excluded.includes(code) &&
      (n.options.includes(code) ||
        (n.kind === "course_leaf" &&
          n.title === code &&
          n.unresolved.length === 1 &&
          n.unresolved[0] === code)),
  );

// The ordinary .xx matcher deliberately excludes honors suffixes. In both
// ECE tracks the programming choice explicitly names these two alongside
// CSE 1222. Do not infer the same from a shared course ID or an intro group.
function honorsProgramming(input: StudyInput, eligible: Set<string>) {
  if (input.tree.program.code !== "ECENG-BS") return [];
  const choices = input.tree.nodes.filter(
    (n) =>
      !n.check &&
      n.title === "Computer Programming" &&
      n.rules.length === 1 &&
      n.rules[0].kind === "anyxof" &&
      n.rules[0].threshold === 1 &&
      !n.rules[0].manual &&
      inProgram(input, "CSE 1222", n.path),
  );
  if (!choices.length) return [];
  return ["ENGR 1281.01H", "ENGR 1281.02H"].filter(
    (code) =>
      eligible.has(code) &&
      choices.every((n) => inProgram(input, code, n.path)),
  );
}

const machinePrereqs = [
  "MECHENG 2020",
  "MECHENG 2030",
  "MECHENG 2850",
  "MATSCEN 2010",
];
const machineList = (r: CatalogRule) =>
  r.kind === "prerequisite" &&
  r.parse === "mentions_only" &&
  !r.expression &&
  sameCodes(r.mentions, machinePrereqs) &&
  /^Prereq: 2020, 2030, 2850 and MatScEn 2010; and enrollment as MechEng-BS student; or permission of department\.$/i.test(
    r.text,
  );

const logic = ["ECE 2000", "ECE 2001", "ECE 2060", "ECE 2061"];
const labs = ["ECE 2000.07", "ECE 2017"];
const programming = [
  "CSE 1221",
  "CSE 1222",
  "ENGR 1281.01H",
  "ENGR 1281.02H",
  "ENGR 1222",
];
const transferLabs = ["ECE 2010", "ECE 2067"];
const logicList = (r: CatalogRule) =>
  r.kind === "prerequisite" &&
  r.parse === "mentions_only" &&
  !r.expression &&
  sameCodes(r.mentions, logic) &&
  /^Prereq: 2000, 2001, 2060, or 2061 and$/i.test(r.text);

function microcontrollerSplit(row: TermOffering) {
  const [first, middle, last, extra] = row.rules.filter(positive);
  if (!first || !middle || !last || extra || !logicList(first)) return false;
  const expr = middle.expression?.arg,
    branch = expr?.args?.[1],
    end = last.expression;
  return (
    middle.kind === "prerequisite_or_concurrent" &&
    middle.parse === "conditional_expression" &&
    middle.expression?.op === "linked_clause" &&
    expr?.op === "all" &&
    expr.args?.length === 2 &&
    exactCourses(expr.args[0], "any", labs) &&
    branch?.op === "all" &&
    branch.args?.length === 2 &&
    exactCourses(branch.args[0], "any", programming) &&
    branch.args[1].op === "program_condition" &&
    sameCodes(middle.mentions, [...labs, ...programming]) &&
    /^prereq or concur: 2000\.07 or 2017; and CSE 1221, 1222, Engr 1281\.01H, 1281\.02H, or 1222, and enrollment in ECE, CSE, or EngPhysics major; or$/i.test(
      middle.text,
    ) &&
    last.kind === "prerequisite_or_concurrent" &&
    last.parse === "conditional_expression" &&
    end?.op === "all" &&
    end.args?.length === 2 &&
    exactCourses(end.args[0], "any", transferLabs) &&
    end.args[1].op === "permission" &&
    sameCodes(last.mentions, transferLabs) &&
    /^prereq or concur: 2010 or 2067, and permission of department\.$/i.test(
      last.text,
    )
  );
}

function accountingLegal(row: TermOffering) {
  const [rule, extra] = row.rules.filter(positive);
  return (
    !!rule &&
    !extra &&
    rule.kind === "prerequisite_or_concurrent" &&
    rule.parse === "conditional_expression" &&
    /^Prereq or concur: 3500 and BusMHR 2291 \(BusAdm 499\.01\)\.$/i.test(
      rule.text,
    ) &&
    sameCodes(rule.mentions, ["BUSFIN 3500", "BUSMHR 2291"]) &&
    rule.expression?.op === "with_parenthetical_numbers" &&
    exactCourses(rule.expression.arg, "all", ["BUSFIN 3500", "BUSMHR 2291"])
  );
}

// The ISE core lists the two delivery modes of Engineering Economics as
// alternatives. Resolve only the positive options of this major and keep
// the grade and enrollment checks. MECHENG 2040 has a different role.
function industrialCore(
  input: StudyInput,
  row: TermOffering,
  rule: CatalogRule,
  eligible: Set<string>,
): Predicate | null {
  if (
    rule.parse !== "mentions_only" ||
    rule.expression ||
    input.tree.program.category !== "major"
  )
    return null;
  const direct = (codes: string[], order: Ordering = "before") => {
    const active = codes.filter((c) => eligible.has(c) && inProgram(input, c));
    return active.length ? any(...active.map((c) => course(c, order))) : null;
  };
  if (
    row.code === "ISE 3600" &&
    rule.kind === "prerequisite" &&
    sameCodes(rule.mentions, ["ISE 2040", "STAT 3470"]) &&
    /^Prereq: 2040 and Stat 3470, and enrollment in ISE or Engineering Physics major; CPHR 3\.0 or above for students not enrolled in ISE or Engineering Physics major\.$/i.test(
      rule.text,
    )
  ) {
    const econ = direct(["ISE 2040.01", "ISE 2040.02"]),
      statistics = direct(["STAT 3470.01", "STAT 3470.02"]);
    if (econ && statistics) return all(econ, statistics, review(rule));
  }
  if (
    row.code === "ISE 3600" &&
    rule.kind === "prerequisite_or_concurrent" &&
    sameCodes(rule.mentions, ["ISE 2400", "MECHENG 2040"]) &&
    /^Prereq or concur: ISE 2400 and MechEng 2040 for students enrolled in ISE major\.$/i.test(
      rule.text,
    )
  )
    return all(
      course("ISE 2400", "by"),
      course("MECHENG 2040", "by"),
      review(rule),
    );
  if (
    row.code === "ISE 3200" &&
    rule.kind === "prerequisite" &&
    sameCodes(rule.mentions, [
      "CSE 1224",
      "CSE 2112",
      "CSE 2221",
      "ENGR 1281.01H",
      "ENGR 1281.02H",
      "ISE 2400",
      "MATH 2174",
      "MATH 2568",
    ]) &&
    /^Prereq: C- or above in Math 2568 or 2174; and CSE 1224, or 2221, or Engr 1281\.01H or 1281\.02H; and enrollment in ISE or Engineering Physics major\. Additional prereq or concur for students enrolled in ISE major: ISE 2400 and CSE 2112\.$/i.test(
      rule.text,
    )
  ) {
    return all(
      any(course("MATH 2568"), course("MATH 2174")),
      any(
        ...["CSE 1224", "CSE 2221", "ENGR 1281.01H", "ENGR 1281.02H"].map((c) =>
          course(c),
        ),
      ),
      course("ISE 2400", "by"),
      course("CSE 2112", "by"),
      review(rule, "minimum_grade"),
    );
  }
  const senior = [
    "2400",
    "2500",
    "3200",
    "3210",
    "3400",
    "3600",
    "3700",
    "3800",
    "4100",
    "4120",
  ].map((n) => "ISE " + n);
  if (
    row.code === "ISE 4900" &&
    rule.kind === "prerequisite" &&
    /^Prereq: 2040, 2400, 2500, 3200, 3210, 3400, 3600, 3700, 3800, 4100, and 4120, and GenEd 1201 or 2601, and enrollment in ISE major\.$/i.test(
      rule.text,
    ) &&
    sameCodes(rule.mentions, [
      "ISE 2040",
      ...senior,
      "GENED 1201",
      "GENED 2601",
    ])
  ) {
    const econ = direct(["ISE 2040.01", "ISE 2040.02"]);
    if (econ)
      return all(
        econ,
        ...senior.map((c) => course(c)),
        any(course("GENED 1201"), course("GENED 2601")),
        review(rule),
      );
  }
  return null;
}

/** Rules whose published wording and structured representation are known to
 * disagree. Keep the literal as a check and never replace the underlying row. */
export function sequencePredicate(
  input: StudyInput,
  index: Index,
  row: TermOffering,
  rule: CatalogRule,
  eligible: Set<string>,
): Predicate | null {
  if (
    !input.options.degree ||
    !row.verifiedRules ||
    row.career !== "Undergraduate"
  )
    return null;
  const program = input.tree.program.code;
  if (program === "INDENG-BS" && row.code.startsWith("ISE ")) {
    const scoped = industrialCore(input, row, rule, eligible);
    if (scoped) return scoped;
  }
  // Current alternatives in https://math.osu.edu/courses. Quarter
  // numbers remain advisory and cannot act as semester prerequisites.
  if (
    row.code === "MATH 2415" &&
    rule.kind === "prerequisite" &&
    rule.parse === "mentions_only" &&
    !rule.expression &&
    /^Prereq: 2153, 2162\.xx, 2173, 2182H, 4182H, 254\.xx, 263\.xx, 263\.01H, or 264H; or 2568 and either 1172 or 1544 \(154\)\.$/i.test(
      rule.text,
    ) &&
    sameCodes(
      rule.mentions,
      ["2153", "2162.XX", "2173", "2182H", "4182H", "2568", "1172", "1544"].map(
        (n) => "MATH " + n,
      ),
    )
  ) {
    const calculus = [
      "MATH 2153",
      "MATH 2173",
      "MATH 2182H",
      "MATH 4182H",
      ...supportedFamily("MATH 2162.XX", eligible),
    ];
    return all(
      any(
        ...calculus.map((c) => course(c)),
        all(course("MATH 2568"), any(course("MATH 1172"), course("MATH 1544"))),
      ),
      review(rule, "legacy_credit"),
    );
  }
  if (
    row.code === "BIOCHEM 4511" &&
    rule.kind === "prerequisite" &&
    rule.parse === "mentions_only" &&
    !rule.expression &&
    /^Prereq: Chem 1220, 1250, 1620, or 1920H, and 2510, 2310, 2610, or 2910H and one semester of Biological Sciences\.$/i.test(
      rule.text,
    ) &&
    sameCodes(
      rule.mentions,
      ["1220", "1250", "1620", "1920H", "2510", "2310", "2610", "2910H"].map(
        (n) => "CHEM " + n,
      ),
    )
  ) {
    // Do not infer which Biology course qualifies. Require the published
    // organic sequence as well as the general chemistry group.
    return all(
      any(...["1220", "1250", "1620", "1920H"].map((n) => course("CHEM " + n))),
      any(...["2510", "2310", "2610", "2910H"].map((n) => course("CHEM " + n))),
      review(rule, "biology"),
    );
  }
  if (row.code === "MECHENG 3670" && machineList(rule)) {
    // https://mae.osu.edu/courses distinguishes the MechEng .01 from the ISE .02.
    // Without the active core and a published .01, retain the bare dependency.
    const core =
      program === "MECHENG-BS" &&
      !eligible.has("MECHENG 2850") &&
      inProgram(input, "MECHENG 2850.01") &&
      eligible.has("MECHENG 2850.01") &&
      corroborates(index, "MECHENG 2850.01", () => true, row.campus);
    return all(
      ...machinePrereqs.map((code) =>
        course(core && code === "MECHENG 2850" ? "MECHENG 2850.01" : code),
      ),
      review(rule),
    );
  }
  if (
    row.code === "ECE 5307" &&
    rule.kind === "prerequisite" &&
    !rule.expression &&
    rule.parse === "mentions_only" &&
    sameCodes(rule.mentions, [
      "CSE 1222",
      "ENGR 1281.XX",
      "MATH 2568",
      "STAT 3470",
    ]) &&
    /^Prereq: CSE 1222 or Engr 1281\.xx; and Math 2568 and Stat 3470; and enrollment in ECE major; or Grad standing in ECE\.$/i.test(
      rule.text,
    )
  ) {
    // https://ece.osu.edu/ece-course-listings — the graduate alternative is
    // not an undergraduate waiver. A missing member cannot erase a whole AND.
    const programming = [
      ...supportedFamily("ENGR 1281.XX", eligible),
      ...honorsProgramming(input, eligible),
    ];
    const statistics = ["STAT 3470.01", "STAT 3470.02"].filter((code) =>
      eligible.has(code),
    );
    return all(
      any(course("CSE 1222"), ...programming.map((c) => course(c))),
      course("MATH 2568"),
      any(course("STAT 3470"), ...statistics.map((c) => course(c))),
      review(rule),
    );
  }
  if (
    row.code === "ECE 2067" &&
    rule.kind === "prerequisite" &&
    rule.parse === "mentions_only" &&
    !rule.expression &&
    sameCodes(rule.mentions, ["ECE 2061"]) &&
    /^Prereq: 2061, and CPHR 2\.00 or above\.$/i.test(rule.text)
  )
    return all(course("ECE 2061"), review(rule, "minimum_grade"));
  if (row.code === "ECE 2560") {
    if (logicList(rule))
      return all(
        any(...logic.map((c) => course(c))),
        review(rule, "linked_clause"),
      );
    // ECE 2060 contains both lecture and lab. The separate 2061/2067 transfer
    // route still needs its own permission, handled by the next linked clause.
    // https://ece.osu.edu/transfer-credit-0
    // https://physics.osu.edu/engineering-physics-program/engineering-physics-degree-requirements
    if (
      program === "ECENG-BS" &&
      rule.expression?.op === "linked_clause" &&
      inProgram(input, "ECE 2060") &&
      inProgram(input, row.code) &&
      corroborates(index, row.code, microcontrollerSplit, row.campus) &&
      corroborates(
        index,
        "ECE 2060",
        (r) =>
          r.rules.some(
            (x) =>
              x.kind === "exclusion" &&
              x.parse === "mentions_only" &&
              !x.expression &&
              /^Not open to students with credit for 2000, 2000\.02, 2000\.07, 2001, 2010, or 2017\.$/i.test(
                x.text,
              ) &&
              labs.every((c) => x.mentions.includes(c)),
          ),
        row.campus,
      )
    ) {
      const by = (code: string) => course(code, "by");
      const separate = all(any(...labs.map(by)), any(...programming.map(by)));
      const integrated = all(
        course("ECE 2060"),
        any(by("CSE 1222"), by("ENGR 1281.01H"), by("ENGR 1281.02H")),
      );
      return all(any(separate, integrated), review(rule));
    }
  }
  // Fisher's Accounting curriculum lists 2292 *before* 4510; 3500 can
  // be concurrent. The catalog still refers to 2291. Never equate the two
  // courses in other contexts, or displace an actual 2291 observation.
  // https://fisher.osu.edu/undergraduate/academics/specializations/accounting
  if (
    row.code === "BUSFIN 4510" &&
    program === "ACCTING-BS" &&
    rule.kind === "prerequisite_or_concurrent" &&
    !eligible.has("BUSMHR 2291") &&
    eligible.has("BUSMHR 2292") &&
    !index.offerings.has("BUSMHR 2291") &&
    inProgram(input, row.code) &&
    inProgram(input, "BUSMHR 2292") &&
    !inProgram(input, "BUSMHR 2291") &&
    corroborates(index, row.code, accountingLegal, row.campus) &&
    corroborates(
      index,
      "BUSMHR 2292",
      (r) =>
        r.rules.some(
          (x) =>
            x.kind === "exclusion" &&
            x.parse === "mentions_only" &&
            !x.expression &&
            /^Not open to students with credit for 2291\.$/i.test(x.text) &&
            sameCodes(x.mentions, ["BUSMHR 2291"]),
        ),
      row.campus,
    )
  ) {
    return all(
      course("BUSFIN 3500", "by"),
      course("BUSMHR 2292"),
      review(rule, "catalog_version"),
    );
  }
  return null;
}

/** Include supporting courses reachable from this major's explicit clauses.
 * Keep GE exploration and the rest of the campus catalog outside this walk. */
export function supportPool(index: Index, major: Set<string>) {
  let front = [...major];
  const present = new Set(front);
  const eligible = new Set(index.offerings.keys());
  const families = new Map<string, string[]>();
  for (let depth = 0; depth < 5 && front.length; depth++) {
    const next: string[] = [];
    for (const code of front) {
      const seen = new Set<string>();
      for (const row of index.offerings.get(code)?.values() ?? []) {
        if (!row?.verifiedRules) continue;
        for (const clause of row.rules) {
          if (!positive(clause) || seen.has(clause.text)) continue;
          seen.add(clause.text);
          for (const dep of statedCodes(clause)) {
            if (!eligible.has(dep)) {
              if (!families.has(dep))
                families.set(dep, supportedFamily(dep, eligible));
              for (const c of families.get(dep) ?? []) {
                if (!present.has(c)) {
                  present.add(c);
                  next.push(c);
                }
              }
              continue;
            }
            if (present.has(dep)) continue;
            present.add(dep);
            next.push(dep);
          }
        }
      }
    }
    front = next;
  }
  return present;
}

export function sequenceException(
  owner: string,
  rule: CatalogRule,
  program: string,
) {
  if (owner === "MATH 3345" && rule.kind === "prerequisite") {
    // The registrar splits the two program-specific clauses and leaves the
    // *following* section heading at the end of the preceding text.
    const computing = [
      "CSENG-BS",
      "ECENG-BS",
      "CPTRINF-BS",
      "CPTRINF-BA",
    ].includes(program);
    if (computing && /\nIf CIS, CSE or ECE:/i.test(rule.text)) return true;
    if (
      ["MATH-BS", "MATH-BA", "STAT-BS"].includes(program) &&
      /in CSE 2321; and a grade/i.test(rule.text)
    )
      return true;
  }
  return false;
}

// https://chemistry.osu.edu/courses — 2510 is a stated prerequisite of both
// second courses. The first course bars *prior* credit for them, not a later
// enrollment. A one-sided exclusion is insufficient to reverse a conflict.
function organicSequence(index: Index, other: string, text: string) {
  if (
    !/^Not open to students with credit for Chem 2520, 2610, 2620, 2910H, or 2920H\.$/i.test(
      text,
    )
  )
    return false;
  const prior = ["CHEM 2510", "CHEM 2610", "CHEM 2910H"];
  function organicII(row: TermOffering) {
    if (
      row.rules.some(
        (r) => r.kind === "exclusion" && r.mentions.includes("CHEM 2510"),
      )
    )
      return false;
    const [rule, extra] = row.rules.filter(positive);
    if (
      !rule ||
      extra ||
      rule.kind !== "prerequisite" ||
      !rule.mentions.includes("CHEM 2510")
    )
      return false;
    if (other === "CHEM 2520")
      return (
        !rule.expression &&
        rule.parse === "mentions_only" &&
        /, and Chem 2510, 2610, or 2910H, and Math Placement/i.test(rule.text)
      );
    const expr = rule.expression;
    return (
      rule.parse === "conditional_expression" &&
      sameCodes(rule.mentions, prior) &&
      /^Prereq: 2510 \(252\), 2610, or 2910H; and Chemistry or Biochemistry major, or permission of Department\.$/i.test(
        rule.text,
      ) &&
      expr?.op === "all" &&
      expr.args?.length === 2 &&
      expr.args[0].op === "with_parenthetical_numbers" &&
      exactCourses(expr.args[0].arg, "any", prior) &&
      expr.args[1].op === "any" &&
      expr.args[1].args?.length === 2 &&
      expr.args[1].args[0].op === "program_condition" &&
      expr.args[1].args[1].op === "permission"
    );
  }
  return corroborates(
    index,
    "CHEM 2510",
    (first) =>
      first.rules.some(
        (r) =>
          r.kind === "exclusion" &&
          r.parse === "mentions_only" &&
          !r.expression &&
          r.text === text &&
          r.mentions.includes(other),
      ) && corroborates(index, other, organicII, first.campus),
  );
}

/** Only an explicit, directed sequence can relax a reverse conflict.
 * A completed higher course still blocks starting the lower course. */
export function forwardExclusion(
  owner: string,
  other: string,
  text: string,
  index?: Index,
) {
  if (!/not open to students with credit for/i.test(text)) return false;
  if (
    owner === "CHEM 2510" &&
    index &&
    (other === "CHEM 2520" || other === "CHEM 2620")
  )
    return organicSequence(index, other, text);
  if (
    /^([A-Z]+) 110[12](?:\.\d\d)?$/.test(owner) &&
    /^[A-Z]+ 110[23](?:\.\d\d)?$/.test(other) &&
    owner.split(" ")[0] === other.split(" ")[0] &&
    numeric(owner) < numeric(other) &&
    [
      "SPANISH",
      "FRENCH",
      "GERMAN",
      "ITALIAN",
      "CHINESE",
      "JAPANSE",
      "ASL",
      "KOREAN",
      "ARABIC",
      "RUSSIAN",
    ].includes(owner.split(" ")[0])
  )
    return true;
  if (/^ENGR 1181\.0\d$/.test(owner) && /^ENGR 1182\.0\d$/.test(other))
    return true;
  return (
    (owner === "MATH 1151" &&
      other === "MATH 1152" &&
      /1152 or 152\.xx, or above/i.test(text)) ||
    (owner === "MATH 1140" && other === "MATH 1141") ||
    (owner === "CHEM 1210" && other === "CHEM 1220")
  );
}

const departments =
  /^(?:ENGLISH 1110|BIOLOGY 111[34]|STAT (?:1430|1450|2450|3450|3470)|ENGR 118[12])$/;
export function supportedFamily(code: string, eligible: Set<string>) {
  if (!code.endsWith(".XX") && (!departments.test(code) || eligible.has(code)))
    return [];
  const base = code.replace(/\.XX$/, "") + ".";
  return [...eligible].filter(
    (c) => c.startsWith(base) && /^\d{1,2}$/.test(c.slice(base.length)),
  );
}

/** Narrow grammar for the catalog's *unparsed* lists. Every recognition
 * retains the full original for review. A terminal placement/permission
 * alternative never proves that earlier, independent groups were waived. */
export function routeClause(
  owner: string,
  rule: CatalogRule,
  tracks: string[],
) {
  // Numbered options are alternatives, not a list of additional classes.
  // Only project a branch with an explicit matching concentration.
  if (!/\bOption [12]\s*[-:]/i.test(rule.text)) return rule;
  if (
    owner === "ECE 3906" &&
    /\(EES subplan\)/.test(rule.text) &&
    /\(CES subplan\)/.test(rule.text)
  ) {
    const branch = tracks.some((t) => /^Electrical Engineering - /i.test(t))
      ? 1
      : tracks.some((t) => /^Computer Engineering - /i.test(t))
        ? 2
        : 0;
    const sections = rule.text.split(/(?:- )?Option [12] - /);
    if (branch && sections.length === 3)
      return { ...rule, text: sections[branch] };
  }
  // Do not create dependencies from an unknown alternative.
  return { ...rule, mentions: [] };
}

/** The subject alone cannot establish a student's major. Require the
 * field's full title, the named major core and a matching scope header. */
export function majorClause(
  input: StudyInput,
  row: TermOffering,
  rule: CatalogRule,
) {
  const { program, nodes } = input.tree;
  const subject = row.code.split(" ")[0];
  if (
    !input.options.degree ||
    program.category !== "major" ||
    rule.kind !== "scoped_prerequisite" ||
    rule.expression?.op !== "scope_header" ||
    !rule.expression.arg ||
    rule.parse !== "conditional_expression" ||
    !rule.text.startsWith(
      "Additional prereq for students enrolled in " + subject + " major: ",
    ) ||
    !rule.mentions.length ||
    !sameCodes(collect(rule.expression), rule.mentions)
  )
    return null;
  const name = program.title.replace(/ Eng$/, " Engineering");
  const initials = name
    .split(/\s+/)
    .filter((word) => !["and", "&", "of"].includes(word))
    .map((word) => word[0])
    .join("");
  if (
    subject.length < 2 ||
    initials !== subject ||
    !nodes.some((n) => !n.check && n.title === name + " Major Core")
  )
    return null;
  return rule.expression.arg;
}

export function literalLists(
  owner: string,
  rule: CatalogRule,
  order: Ordering,
  eligible: Set<string>,
): Predicate[] {
  if (
    rule.parse !== "mentions_only" ||
    !rule.mentions.length ||
    rule.expression
  )
    return [];
  const text = rule.text
    .split(/\nIf |;\s*or (?:Grad|permission|consent|by permission)/i)[0]
    .replace(/,\s*or equiv,\s*or permission of instructor\.?$/i, ", or equiv");
  if (
    /\b(?:either|except|unless|not open|not eligible|in lieu of|and\/or)\b/i.test(
      text,
    )
  )
    return [];
  function combine(op: "any" | "all", args: Predicate[]): Predicate | null {
    return !args.length ? null : args.length === 1 ? args[0] : { op, args };
  }
  function simple(part: string): Predicate | null {
    if (
      /permission of|enrollment in|grade point|credit for both|completed at least|student in/i.test(
        part,
      )
    )
      return null;
    if (
      /placement/i.test(part) &&
      !/^(?:CSE 2221|SPANISH 110[23]|FRENCH 110[23](?:\.01)?)$/.test(owner)
    )
      return null;
    const numbers = [
      ...part.matchAll(/\b(\d{4}(?:\.(?:\d{1,2}|XX))?[HE]?)\b/gi),
    ].map((m) => m[1].toUpperCase());
    const cleaned = part
      .replace(/\bor (?:above|higher|better)\b/gi, "")
      .replace(/\band\s*$/i, "");
    const any = /\bor\b/i.test(cleaned);
    const all = /\band\b/i.test(cleaned);
    if (!numbers.length || (numbers.length > 1 && any === all)) return null;
    const groups: Predicate[] = [];
    for (const num of distinct(numbers)) {
      const matches = rule.mentions.filter(
        (c) => c.endsWith(" " + num) && c !== owner,
      );
      const named = matches.filter((c) => {
        const s = c.slice(0, c.lastIndexOf(" "));
        if (!/^[A-Z][A-Z& ]+$/.test(s)) return false;
        const subject = s === "CHEM" ? "Chem(?:istry)?" : s;
        return new RegExp(
          "\\b" + subject + "\\s+" + num.replace(".", "\\.") + "\\b",
          "i",
        ).test(part);
      });
      // "2260, HCS 2260" names two distinct alternatives. Keep
      // the host's unqualified first number unless another department
      // has been set explicitly. A mixed AND/OR still needs review.
      const own = owner.split(" ")[0] + " " + num;
      if (
        any &&
        matches.includes(own) &&
        named.length &&
        part
          .trim()
          .replace(/^Prereq(?: or concur)?:\s*/i, "")
          .startsWith(num) &&
        eligible.has(own) &&
        !named.includes(own)
      )
        groups.push({ op: "course", code: own, order });
      const code =
        matches.length === 1
          ? matches[0]
          : named.length === 1
            ? named[0]
            : null;
      if (!code) {
        if (all) return null;
        continue;
      }
      const choices = eligible.has(code)
        ? [code]
        : supportedFamily(code, eligible);
      if (!choices.length) {
        if (all) return null;
        continue;
      }
      groups.push(
        combine(
          "any",
          choices.map((code) => ({ op: "course", code, order })),
        )!,
      );
    }
    return combine(any ? "any" : "all", groups);
  }
  const out: Predicate[] = [];
  // "2010, 2020, and 2030" is one conjunction. Splitting on the last
  // comma first makes the prefix ambiguous and silently drops two courses.
  const localList =
    /^(?:Prereq(?: or concur)?:\s*)?((?:\d{4},\s*){2,})and\s+(\d{4}[HE]?)(?:\s+or\s+(\d{4}[HE]?))?\.?$/i;
  const clauses = text.split(/\s*;\s*(?!\s*or\b)/i).flatMap((raw) => {
    const part = raw.replace(/^and\s+/i, "");
    if (localList.test(part.trim())) return [part];
    // Preserve the entire left side of "A, B, and C; or D".
    // Semicolons give the alternative scope over that conjunction.
    return (!/\bor\b/i.test(part) || /;\s*or\s+/i.test(part)) &&
      /\d{4},\s*(?:\d{4},\s*)+and\s+\d{4}/i.test(part)
      ? [part]
      : part.split(/\s*,\s*and\s+/i);
  });
  for (const part of clauses) {
    // In "A, B, and H or C; and Dept A" the first A is local, even
    // if the catalog also mentions that number in another department.
    const local = localList.exec(part.trim());
    if (local) {
      const codeFor = (n: string) =>
        owner.split(" ")[0] + " " + n.toUpperCase();
      const core = local[1].match(/\d{4}/g)!.map(codeFor);
      const final = local.slice(2).filter(Boolean).map(codeFor);
      const choices = final.filter((c) => eligible.has(c));
      if (
        [...core, ...final].every(
          (c) => c !== owner && rule.mentions.includes(c),
        ) &&
        core.every((c) => eligible.has(c)) &&
        choices.length
      ) {
        out.push(
          all(
            ...core.map((c) => course(c, order)),
            combine(
              "any",
              choices.map((c) => course(c, order)),
            )!,
          ),
        );
        continue;
      }
    }
    // After removing parenthetical quarter numbers, "(A and B) or H"
    // can only require the pair when the honors branch was not selected.
    const pair =
      /^(?:Prereq(?: or concur)?:\s*)?(\d{4}(?:\.\d{1,2})?)(?: \(\d{3}\))? and (\d{4}(?:\.\d{1,2})?),? or (\d{4}H)(?: \(\d{3}H\))?$/i.exec(
        part.trim(),
      );
    if (pair) {
      const codes = pair.slice(1).map((n) => owner.split(" ")[0] + " " + n);
      if (
        codes.every((c) => rule.mentions.includes(c)) &&
        codes.slice(0, 2).every((c) => eligible.has(c))
      ) {
        const both: Predicate = {
          op: "all",
          args: codes
            .slice(0, 2)
            .map((code) => ({ op: "course", code, order })),
        };
        out.push(
          eligible.has(codes[2])
            ? {
                op: "any",
                args: [both, { op: "course", code: codes[2], order }],
              }
            : both,
        );
        continue;
      }
    }
    const branches = part.split(/;\s*or\s+/i);
    const condition = combine(
      "any",
      branches.map(simple).filter((p) => p !== null),
    );
    if (condition) out.push(condition);
  }
  return out;
}

// A preference for the normal route loses to a real existing placement,
// a guaranteed prerequisite and a student's explicit limits.
export function pathCost(code: string, rows: TermOffering[], program: string) {
  const permissions = rows.every((r) =>
    r.rules.some(
      (x) =>
        /scholars status|enrollment in (?:the )?honors|membership in (?:the )?honors/i.test(
          x.text,
        ) && positive(x),
    ),
  );
  const accelerated =
    /\d[EH]$/.test(code) ||
    /^(?:MATH 1156|PHYSICS 1260|PHYSICS 1261|PHYSICS 1270|PHYSICS 1271)$/.test(
      code,
    );
  const standard =
    /^(?:ENGR 118[12]\.01|MATH 1151|CHEM 12[12]0|PHYSICS 125[01]|CSE 1223|ENGLISH 1110\.01|BIOLOGY 111[34]\.01)$/.test(
      code,
    );
  const courseLevel = numeric(code);
  const early = courseLevel < 3000 ? 3 : 0;
  return (
    (permissions ? 150 : 0) -
    early +
    (accelerated ? 30 : 0) -
    (standard ? 17 : 0) -
    (program === "Business" && code === "MATH 1131" ? 22 : 0)
  );
}

export function stageCost(
  input: StudyInput,
  row: TermOffering,
  at: number,
  terms: string[],
  flexible = false,
) {
  const goal = input.options.degree;
  if (!goal) return 0;
  const n = numeric(row.code);
  const year = (term: string) =>
    Number(term.slice(1, 3)) * 2 + (term.endsWith("8") ? 1 : 0);
  const first = Math.max(0, year(terms[0]) - year(goal.entry));
  const fromStart = Math.max(0, year(terms[at]) - year(goal.entry));
  const untilEnd = terms.length - at - 1;
  const cap =
    /\b(?:capstone|senior (?:project|thesis|design|seminar)|strategic management|culminating experience)\b/i.test(
      row.title,
    ) ||
    row.code === "GENED 4001" ||
    row.code === "HTHRHSC 4001";
  if (cap) {
    const firstPart = /\b(?:design|project|capstone|seminar)\s+(?:I|1)\b/i.test(
      row.title,
    );
    return 7800 * (untilEnd - Number(firstPart)) ** 2;
  }
  // Course level is a preference, not a prerequisite. Favor the beginning
  // of a sequence over a stand-alone course at the same level.
  const gateway =
    /^(?:ENGLISH 1110|ENGR 1181|MATH 11(?:31|51|40)|CSE 1223|BIOLOGY 1113|CHEM 1210|ECON 2001|PSYCH 1100|[A-Z]+ 1101)\b/.test(
      row.code,
    );
  const next =
    /^(?:ENGR 1182|MATH 11(?:52|72)|CHEM 1220|BIOLOGY 1114|CSE 2221|CSE 2111|[A-Z]+ 1102)\b/.test(
      row.code,
    );
  const introductory =
    /\b(?:introduction|introductory|principles|foundation[s]?|fundamentals) (?:of|to|in)\b/i.test(
      row.title,
    );
  const min = gateway
    ? 0
    : next
      ? 1
      : n >= 4000
        ? 4
        : n >= 3000
          ? 2
          : n >= 2000 && !introductory
            ? 1
            : 0;
  const max = gateway
    ? 0
    : next
      ? 1
      : n >= 4000
        ? 7
        : n >= 3000
          ? 5
          : n >= 2000
            ? introductory
              ? 2
              : 3
            : 2;
  const late = Math.max(0, fromStart - Math.max(max, first));
  return (
    Math.max(0, min - fromStart) ** 2 * 3600 +
    late ** 2 * (gateway ? 6500 : next ? 4700 : flexible ? 80 : 1250)
  );
}

/** Resolve a dependency using an existing branch before opening extra
 * seats. The same hard constraints are evaluated again during placement. */
export function withPrerequisites(
  input: StudyInput,
  p: Profile,
  route: Route,
): Route {
  if (!input.options.degree) return route;
  const known = new Set([
    ...Object.keys(p.fixed),
    ...route.needs.map((n) => n.code),
  ]);
  const needs = [...route.needs];
  type Bridge = { codes: string[]; cost: number };
  const none = (): Bridge => ({ codes: [], cost: 0 });
  const join = (a: Bridge, b: Bridge): Bridge => ({
    codes: distinct([...a.codes, ...b.codes]),
    cost: a.cost + b.cost,
  });
  const limit = needs.length + 24;
  let visits = 0;
  function forCourse(code: string, seen: Set<string>): Bridge | null {
    if (known.has(code)) return none();
    if (seen.has(code) || seen.size > 5 || ++visits > 2000) return null;
    const available = p.reachable.get(code);
    if (!available?.length || numeric(code) < 1100 || numeric(code) >= 6000)
      return null;
    if (available.every((s) => s.excludes.some((c) => known.has(c))))
      return null;
    if (
      [...known].some((c) =>
        p.slots.get(c)?.every((s) => s.excludes.includes(code)),
      )
    )
      return null;
    if (
      /^MATH 11(?:20|30|40|48|49|50)$/.test(code) &&
      [...known].some((c) => /^MATH (?:1131|1151|1152|1172)$/.test(c))
    )
      return null;
    const next = new Set([...seen, code]);
    const bridge = forSlots(available, next);
    if (!bridge) return null;
    const est = p.estimates.get(code);
    return join(
      {
        codes: [code],
        cost:
          100 +
          Math.max(-40, est?.rank ?? 0) +
          Number(/ [4-9]\d{3}/.test(code)) * 14,
      },
      bridge,
    );
  }
  function choose(predicate: Predicate, seen: Set<string>): Bridge | null {
    if (predicate.op === "review")
      return {
        codes: [],
        cost: /\bplacement\b/i.test(predicate.message)
          ? 0
          : (predicate.cost ?? 1) * 40,
      };
    if (predicate.op === "false") return null;
    if (predicate.op === "course") return forCourse(predicate.code, seen);
    if (predicate.op === "all") {
      let chosen = none();
      for (const child of predicate.args) {
        const extra = choose(child, seen);
        if (!extra) return null;
        chosen = join(chosen, extra);
      }
      return chosen;
    }
    let best: Bridge | null = null;
    for (const child of predicate.args) {
      const extra = choose(child, seen);
      if (extra && (!best || extra.cost < best.cost)) best = extra;
      if (!best?.cost && best) break;
    }
    return best;
  }
  function forSlots(slots: Slot[], seen: Set<string>) {
    const tested = new Set<string>();
    let best: Bridge | null = null;
    for (const slot of slots) {
      const key = slot.observedTerm + "|" + slot.campus;
      if (tested.has(key)) continue;
      tested.add(key);
      const option = choose({ op: "all", args: slot.depends }, seen);
      if (option && (!best || option.cost < best.cost)) best = option;
      if (best && best.cost === 0) break;
    }
    return best;
  }
  for (const { code } of route.needs) {
    if (Object.hasOwn(p.fixed, code)) continue;
    const bridge = forSlots(p.reachable.get(code) ?? [], new Set([code]));
    for (const extra of bridge?.codes ?? []) {
      if (extra === "GENED 1201" && input.options.degree.connection) continue;
      if (known.has(extra) || needs.length >= limit) continue;
      known.add(extra);
      needs.push({ code: extra, path: "degree/prepare/" + code });
    }
  }
  return { ...route, needs };
}
