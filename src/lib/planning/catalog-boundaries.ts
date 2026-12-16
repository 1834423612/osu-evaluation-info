import type { RefNode, RefTree } from "./reference-model.ts";
import { isSplitSurvey, isUniversitySurvey } from "./degree-policy.ts";

// Only resolve documented families. A bare four-digit number cannot
// otherwise widen a prohibition across a whole subject or numeric stem.
export function expandCreditFamily(code: string, keys: ReadonlySet<string>) {
  if (/^[A-Z& ]+ \d{4}\.XXH?$/.test(code)) {
    const prefix = code.slice(0, code.indexOf(".") + 1);
    const suffix = code.endsWith("H") ? /^\d{1,2}H$/ : /^\d{1,2}$/;
    return [
      code,
      ...[...keys].filter(
        (c) => c.startsWith(prefix) && suffix.test(c.slice(prefix.length)),
      ),
    ];
  }
  if (
    !/^(?:ENGLISH 1110|BIOLOGY 111[34]|STAT (?:1430|1450|2450|3450|3470)|ENGR 118[12])$/.test(
      code,
    )
  )
    return [code];
  const base = code + ".";
  return [
    code,
    ...[...keys].filter(
      (c) => c.startsWith(base) && /^\d{1,2}$/.test(c.slice(base.length)),
    ),
  ];
}

export function futureMathCredit(
  code: string,
  text: string,
  keys: Iterable<string>,
) {
  if (
    !/^MATH \d{4}/.test(code) ||
    !/^Not open to students with credit for /i.test(text)
  )
    return [];
  const floor =
    /\b(?:any )?Math courses? (?:numbered )?(\d{4})(?: \(\d{3}\))? or (?:above|higher)\b/i.exec(
      text,
    );
  if (
    !floor &&
    code === "MATH 2153" &&
    /^Not open to students with credit for any course 2153 or above, or for any quarter-system class 254\.xx or above\.$/i.test(
      text,
    )
  )
    return [...keys].filter(
      (c) =>
        /^MATH \d{4}/.test(c) &&
        c !== code &&
        Number.parseInt(c.slice(5)) >= 2153,
    );
  if (!floor) return [];
  const threshold = Number(floor[1]);
  if (Number.parseInt(code.slice(5)) > threshold) return [];
  return [...keys].filter(
    (c) =>
      c !== code &&
      /^MATH \d{4}/.test(c) &&
      Number.parseInt(c.slice(5)) >= threshold,
  );
}

export function standaloneRank(text: string) {
  if (
    /\bor (?:a |an )?(?:permission|consent|grad\b|graduate|equiv|waiver|instructor|department|other)|\bunless\b/i.test(
      text,
    )
  )
    return 0;
  const clauses = text
    .replace(/^Prereq(?: or concur)?:\s*/i, "")
    .split(/;\s*(?:and\s+)?/i);
  if (clauses.some((c) => /^or\b/i.test(c))) return 0;
  const required = clauses.filter((c) =>
    /^(?:soph(?:omore)?|jr|junior|sr|senior)\.?\s+standing\.?$/i.test(c.trim()),
  );
  return required.length === 1
    ? /^soph/i.test(required[0])
      ? 30
      : /^j/i.test(required[0])
        ? 60
        : 90
    : 0;
}

export function nestedSurveys(tree: RefTree) {
  const paths = tree.nodes
    .filter(
      (n) =>
        !n.check && (isUniversitySurvey(n.title) || isSplitSurvey(n.title)),
    )
    .map((n) => n.path);
  return new Set(
    tree.nodes.flatMap((n) =>
      paths.some((p) => n.path === p || n.path.startsWith(p + "."))
        ? n.options
        : [],
    ),
  );
}

/** Dates printed in a selected curriculum branch guide sequencing. They
 * never override the student's start, catalog availability or prerequisites. */
export function termPreference(
  nodes: Map<string, RefNode>,
  path: string,
  entry: string,
  term: string,
) {
  for (
    let item = nodes.get(path);
    item;
    item = item.parent ? nodes.get(item.parent) : undefined
  ) {
    const hint = /^(Autumn|Fall|Spring|Summer) Year ([1-6])$/i.exec(
      item.title.trim(),
    );
    if (!hint) continue;
    const start = Number(entry.slice(1, 3));
    const autumn = /^(?:Autumn|Fall)$/i.test(hint[1]);
    const year =
      start + Number(hint[2]) - 1 + Number(!autumn && entry.endsWith("8"));
    const suffix = autumn ? "8" : /^Spring$/i.test(hint[1]) ? "2" : "4";
    const target = year * 2 + Number(suffix === "8"),
      actual = Number(term.slice(1, 3)) * 2 + Number(term.endsWith("8"));
    return (
      12500 * (target - actual) ** 2 + Number(!term.endsWith(suffix)) * 4800
    );
  }
  return 0;
}

/** Keep a buffer before graduation for advanced cores. Only the nearest
 * unambiguous published category supplies this preference. It cannot add
 * a dependency or pull a capstone away from its own timing rule. */
export function coreBuffer(
  nodes: Map<string, RefNode>,
  path: string,
  title: string,
  code: string,
) {
  if (
    !/ [345]\d{3}/.test(code) ||
    /\b(?:capstone|senior|thesis|strategic management|culminating|practicum|internship|field placement|design project|seminar|research|clinical)\b/i.test(
      title,
    )
  )
    return 0;
  let core = false;
  for (
    let group = nodes.get(path);
    group;
    group = group.parent ? nodes.get(group.parent) : undefined
  ) {
    if (
      group.check ||
      /\b(?:electives?|optional|honors|capstone|thesis|year [1-6]|senior|internship|practicum)\b/i.test(
        group.title,
      )
    )
      return 0;
    if (
      /\b(?:core|foundations?|required (?:course|class)\w*|major prerequisites?|required major)\b/i.test(
        group.title,
      )
    )
      core = true;
  }
  return core ? 1 : 0;
}
