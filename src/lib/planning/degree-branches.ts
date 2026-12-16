import { foundationTag } from "./degree-attributes.ts";
import { courseSelector, exactCode, negativeSet } from "./degree-membership.ts";
import { exactHours } from "./study-campus.ts";
import { isUniversitySurvey } from "./degree-policy.ts";
import type {
  RefTree,
  RefNode,
  RefRule,
  RefProgram,
} from "./reference-model.ts";
import type { StudyInput } from "./reference-profile.ts";
import type { StudyIssue } from "./reference-needs.ts";
import type { campusIndex } from "./study-campus.ts";

type Index = ReturnType<typeof campusIndex>;
const normalized = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const honorsOnly = (s: string) =>
  /^(?:college )?honors(?:\s+(?:courses|requirements|project|track|option|program)\b|\s*-|$)/i.test(
    s,
  );
const underneath = (path: string, at: string) =>
  path === at || path.startsWith(at + ".");
type Option = { path: string; title: string };
export type Concentration = {
  path: string;
  label: string;
  choices: Option[];
  selected: Option;
};

function childrenOf(tree: RefTree) {
  const byParent = new Map<string, RefNode[]>();
  for (const n of tree.nodes)
    if (n.parent) {
      if (!byParent.has(n.parent)) byParent.set(n.parent, []);
      byParent.get(n.parent)!.push(n);
    }
  return byParent;
}

/** Use the actual version's path and display title. The default is an
 * editable scenario and must never be persisted as a declared concentration. */
export function studyTracks(
  tree: RefTree,
  honors = false,
  values: Record<string, string> = {},
) {
  const groups = childrenOf(tree),
    result: Concentration[] = [],
    dropped: string[] = [];
  const score = (t: string) =>
    /\b(?:integrated general|general|traditional|standard)\b/i.test(t)
      ? -2
      : /\b(?:individualized|contract|honors|pre-education|licensure)\b/i.test(
            t,
          )
        ? 2
        : 0;
  for (const n of tree.nodes) {
    if (
      !n.concentration ||
      n.check ||
      dropped.some((at) => underneath(n.path, at))
    )
      continue;
    const one = n.rules.some(
      (r) => r.kind === "anyxof" && r.threshold === 1 && r.comparison !== "all",
    );
    if (!one) continue;
    const choices = (groups.get(n.path) ?? [])
      .filter((c) => !c.check && (honors || !honorsOnly(c.title)))
      .map(({ path, title }) => ({ path, title }));
    if (!choices.length) continue;
    const picked = values[n.path];
    const selected = picked
      ? choices.find((c) => c.path === picked)
      : [...choices].sort((a, b) => score(a.title) - score(b.title))[0];
    if (!selected) throw Error("invalid_track");
    result.push({ path: n.path, label: n.title, choices, selected });
    for (const c of groups.get(n.path) ?? [])
      if (!c.check && c.path !== selected.path) dropped.push(c.path);
  }
  return result;
}

// An attribute-only Survey does not list an exact section. These are
// suggestions only, restricted to live catalog identities and never linked.
export function collegeSurveys(p: RefProgram) {
  if (p.code === "DENTHYG-BS") return ["DENTHYG 1100"];
  if (/^(?:MLTMLS|RADDCP|ACCLNUR|DNHBDCP|LPNNURS)-BS$/.test(p.code)) return [];
  if (p.code === "NEURO-BS") return ["NRO 1100"];
  const suggestions: Record<string, string[]> = {
    "Arts and Sciences": ["ARTSSCI 1100.01"],
    Engineering: ["ENGR 1100.15"],
    Architecture: ["KNOW 1100"],
    "Education and Human Ecology": ["EHE 1100"],
    "Public Health": ["PUBHLTH 1100"],
    Pharmacy: ["PHR 1100"],
    "Undergraduate Medicine": ["BIOMSCI 1100"],
    "Social Work": ["SOCWORK 1100"],
    Business: ["BUSADM 1100"],
    "Health & Rehabilitation Sci": ["HTHRHSC 1100.01"],
    "Environment & Natural Resource": ["ENR 1100"],
    Nursing: ["NURSING 1100"],
  };
  return suggestions[p.college] ?? [];
}

type Restriction = RefRule & { comparison: "allow_only" | "except" };
const context = (r: RefRule): r is Restriction =>
  r.kind === "programdependentanyxof" &&
  (r.comparison === "allow_only" || r.comparison === "except");
// Some audit labels attach "-" to the name while their conditional rules
// insert spaces. Accept only complete choices in one group of this version.
const trackKey = (name: string) => normalized(name).replace(/\s*-\s*/g, "-");
function sameTrackGroup(tracks: Concentration[], expression: string) {
  const key = trackKey(expression);
  const matches = tracks.flatMap((t) => {
    const byName = new Map(t.choices.map((c) => [trackKey(c.title), c.path]));
    if (byName.size !== t.choices.length) return [];
    const choices = byName.has(key) ? [key] : key.split(" or ");
    if (!choices.every((name) => byName.has(name))) return [];
    return [choices.some((name) => byName.get(name) === t.selected.path)];
  });
  return matches.length === 1 ? matches[0] : undefined;
}
function partition(
  n: RefNode,
  children: RefNode[],
  tracks: Concentration[],
  honors: boolean,
  code: string,
) {
  const restrictions = n.rules.filter(context);
  if (!restrictions.length) return null;
  let accepted = children,
    matched = false;
  for (const r of restrictions) {
    const text = normalized(r.wording);
    const track =
      /^for plans (with|without) (.+) program (.+?) concentrations?,/.exec(
        text,
      );
    const honor = /^for students (with|without) honors-asc\s*tag/.exec(
      text,
    )?.[1];
    if (track) {
      // A pre-major can list the same concentration title. Match the
      // program code as well and never infer a second enrollment.
      if (!track[2].endsWith(" - " + normalized(code))) continue;
      const selected = sameTrackGroup(tracks, track[3]);
      if (selected === undefined || selected !== (track[1] === "with"))
        continue;
    } else if (honor) {
      // A single exception for students without the tag imposes no
      // restriction on those with it, given a known nonempty child list.
      if ((honor === "with") !== honors) {
        matched = true;
        continue;
      }
    } else return undefined;
    const names = text.split(
      r.comparison === "allow_only"
        ? "only the following subrequirements can be used: "
        : "following subrequirements can be used except ",
    )[1];
    if (!names) return undefined;
    if (
      r.comparison === "except" &&
      names === "honors courses completed" &&
      !children.some((c) => honorsOnly(c.title))
    ) {
      matched = true;
      continue;
    }
    let left = names;
    const list = new Set<string>();
    const longest = [...children].sort(
      (a, b) => b.title.length - a.title.length,
    );
    while (left) {
      const item = longest.find(
        (c) =>
          normalized(c.title) &&
          (left === normalized(c.title) ||
            left.startsWith(normalized(c.title) + ", ")),
      );
      if (!item || list.has(item.path)) return undefined;
      list.add(item.path);
      left = left.slice(normalized(item.title).length).replace(/^, /, "");
    }
    accepted = accepted.filter(
      (c) => c.check || list.has(c.path) === (r.comparison === "allow_only"),
    );
    matched = true;
  }
  return matched && accepted.length ? accepted : undefined;
}

function candidates(n: RefNode, index: Index, conditional: boolean) {
  if (n.check) return n.options;
  // A resolved literal and an explicit numeric range can share a pool.
  // Preserve literal identities when the student changes campus.
  const found = new Set(n.options);
  const allow = n.rules.filter(
    (r) =>
      r.kind === "xfromcourseset" &&
      [
        "at_least",
        "exactly",
        "count_all_matching",
        "only_matches",
        "only",
      ].includes(r.comparison ?? ""),
  );
  if (
    n.options.length &&
    !allow.some((r) =>
      /Course (?:within one of these ranges|that match one of these patterns):/i.test(
        r.wording,
      ),
    )
  )
    return n.options;
  if (
    conditional &&
    n.kind === "course_leaf" &&
    n.rules.some((r) => r.kind === "course") &&
    n.unresolved.length === 1 &&
    n.title === n.unresolved[0] &&
    exactCode.test(n.title)
  )
    found.add(n.title);
  if (allow.length === 1) {
    const lines = allow[0].wording.trim().split("\n");
    // The OSC transfer tag remains a review condition, not a new route.
    const transfer =
      /^BIOLOGY (1113|1114)$/.test(n.title) &&
      lines.length === 3 &&
      lines[1].trim().endsWith(": " + n.title + "~") &&
      /^Course with one of these enrollment tags: OSC\d+ \(hidden from the student unless taken\)/.test(
        lines[2],
      );
    const positive = courseSelector(
      transfer
        ? { ...allow[0], wording: lines.slice(0, 2).join("\n") }
        : allow[0],
      conditional ? new Set(n.unresolved) : undefined,
    );
    const foundation = foundationTag(allow[0].wording);
    if (foundation && allow[0].comparison === "at_least") {
      for (const [code, rows] of index.offerings) {
        const values = [...rows.values()];
        if (
          values.length &&
          values.every(
            (c) => !!c?.verifiedRules && c.tags?.includes(foundation),
          )
        )
          found.add(code);
      }
    }
    if (positive) {
      for (const c of positive.names) found.add(c);
      if (positive.open)
        for (const c of index.offerings.keys())
          if (positive.matches(c)) found.add(c);
    }
  }
  if (
    allow.length > 1 &&
    allow.every(
      (r) =>
        r.comparison === "at_least" &&
        r.threshold !== null &&
        r.metric === allow[0].metric,
    )
  ) {
    // Nested subsets share one pool (e.g. 9 elective credits, including
    // 3 higher-level credits). The second bound is checked again on real seats.
    const pools = allow
      .map((r) => ({ rule: r, test: courseSelector(r) }))
      .sort((a, b) => b.rule.threshold! - a.rule.threshold!);
    if (pools.every((item) => item.test)) {
      const observed = [...index.offerings.keys()];
      const broad = pools[0].test!;
      if (
        pools
          .slice(1)
          .every((s) =>
            observed.every((c) => !s.test!.matches(c) || broad.matches(c)),
          )
      )
        for (const c of observed) if (broad.matches(c)) found.add(c);
    }
  }
  const excluded = new Set(n.excluded);
  for (const r of n.rules) {
    const cap = r.kind === "xfromcourseset" && r.comparison === "at_most";
    if (
      !cap &&
      !negativeSet(r) &&
      !/^(?:do not count|following courses may not count)/i.test(r.wording)
    )
      continue;
    const entries = courseSelector(r);
    if (!entries) return [];
    for (const c of found) {
      if (!entries.matches(c)) continue;
      // A nonzero cap is a joint bound. Eliminate a course here only if
      // even its smallest catalog load cannot fit that bound.
      if (
        cap &&
        r.threshold !== null &&
        r.threshold > 0 &&
        ((r.metric === "courses" && r.threshold >= 1) ||
          (r.metric === "credits" &&
            [...(index.offerings.get(c)?.values() ?? [])].some(
              (row) => !!row && (exactHours(row) ?? Infinity) <= r.threshold!,
            )))
      )
        continue;
      excluded.add(c);
    }
  }
  return [...found].filter(
    (c) =>
      (n.options.includes(c) || index.offerings.has(c)) && !excluded.has(c),
  );
}

export function degreeBranches(input: StudyInput, index: Index) {
  const { tree, options } = input,
    goal = options.degree;
  const provisional = new Set<string>(),
    checks: StudyIssue[] = [];
  if (!goal) return { tree, provisional, checks, tracks: [] };
  const tracks = studyTracks(tree, !!options.honors, goal.tracks);
  const children = childrenOf(tree);
  const kept: RefNode[] = [];
  const capstones = tree.nodes
    .filter(
      (n) =>
        /\b(?:senior )?capstone (?:design|projects?)\b/i.test(n.title) &&
        n.rules.some((r) => r.kind === "anyxof"),
    )
    .map((n) => n.path);
  const exclusive = new Set(
    tree.nodes
      .filter((n) => capstones.some((at) => underneath(n.path, at)))
      .flatMap((n) => n.options),
  );
  function visit(n: RefNode, inherited: boolean) {
    const all = children.get(n.path) ?? [];
    const choice = tracks.find((t) => t.path === n.path);
    let selected = partition(
      n,
      all,
      tracks,
      !!options.honors,
      tree.program.code,
    );
    // The Animal Biosciences sheet (AU23) requires the matching additional
    // science route. The conditional audit only lists the Industries case.
    if (
      selected === undefined &&
      tree.program.code === "ANIMSC-BS" &&
      n.title === "Additional Science" &&
      tracks.some(
        (t) => t.selected.title === "Animal Bio Sciences - Animal Sciences",
      )
    ) {
      const matches = all.filter(
        (c) => c.title === "Animal Biosciences Additional Science",
      );
      if (matches.length === 1) selected = matches;
    }
    let branches = selected ?? all;
    // Only the standard single-major route can be suggested without an
    // explicitly declared extra credential. The complete tree stays intact.
    const contingent = (title: string) =>
      /(?:^| - )With Minor, Double Major, or Dual Degree|^Requirements if Completing (?:Research Distinction|(?:an? )?Approved Minor\b)/i.test(
        title,
      );
    if (
      n.rules.some(
        (r) =>
          r.kind === "anyxof" && r.threshold === 1 && r.comparison !== "all",
      ) &&
      branches.some((c) => contingent(c.title)) &&
      branches.some(
        (c) =>
          !c.check &&
          !contingent(c.title) &&
          (/^Standard Requirements?\b| - Standard Requirement\b/i.test(
            c.title,
          ) ||
            normalized(c.title) === normalized(n.title)),
      )
    )
      branches = branches.filter((c) => c.check || !contingent(c.title));
    const unknown =
      selected === undefined &&
      n.rules.some((r) => r.kind === "programdependentanyxof");
    const hard =
      unknown ||
      n.rules.some(
        (r) =>
          r.manual ||
          r.variable ||
          r.kind === "staticonly" ||
          r.kind === "program",
      );
    if (choice)
      branches = branches.filter(
        (c) => c.check || c.path === choice.selected.path,
      );
    const preview = (inherited || !!selected) && !hard;
    const surveyAttribute =
      n.rules.some(
        (r) =>
          r.kind === "xfromcourseset" &&
          r.wording.includes("attribute University Survey Course"),
      ) &&
      (isUniversitySurvey(n.title) ||
        /^(?:HRS College Requirement|Knowlton School of Architecture Requirements)$/.test(
          n.title,
        ));
    const survey = surveyAttribute && !all.length;
    const suggestSurvey = survey && !n.options.length;
    const pool =
      /elective|other courses that can count towards/i.test(n.title) &&
      n.rules.some(
        (c) =>
          c.kind === "xfromcourseset" &&
          ["only_matches", "count_all_matching"].includes(c.comparison ?? ""),
      );
    const summary =
      !all.length &&
      /\btotal (?:major |program )?(?:hours|credits)\b/i.test(n.title) &&
      n.rules.some(
        (r) => r.kind === "dc" && r.comparison === "unlimited_in_scope",
      ) &&
      n.rules.some(
        (r) =>
          r.kind === "xfromcourseset" &&
          r.metric === "credits" &&
          r.comparison === "at_least",
      );
    const supplemental = n.check || pool || summary;
    let codes =
      hard || all.length
        ? n.options
        : supplemental
          ? candidates({ ...n, check: false }, index, false)
          : suggestSurvey
            ? collegeSurveys(tree.program).filter((code) =>
                index.offerings.has(code),
              )
            : candidates(n, index, preview);
    // A regional entrant may not have any matching college 1100 in
    // their opening term. EXP is a permission-dependent suggestion only
    // for an explicit survey attribute. Never suggest the transfer-only
    // section to a new student, or change a department-only requirement.
    const home = index.home(options.start);
    if (
      surveyAttribute &&
      !hard &&
      !all.length &&
      home !== "COL" &&
      options.start === goal?.entry &&
      !n.excluded.includes("EXP 1100.01") &&
      !codes.some((c) =>
        index.candidates(c, options.start).some((o) => o.campus === home),
      )
    ) {
      const local = index
        .candidates("EXP 1100.01", options.start)
        .find(
          (o) =>
            o.campus === home &&
            /^University Exploration Survey$/i.test(o.title.trim()) &&
            exactHours(o) === 1,
        );
      if (local) {
        codes = ["EXP 1100.01"];
        provisional.add(n.path);
      }
    }
    if (
      exclusive.size &&
      codes.length > 1 &&
      /elective/i.test(n.title) &&
      !capstones.some((at) => underneath(n.path, at))
    )
      codes = codes.filter((c) => !exclusive.has(c));
    const expanded = codes.some((c) => !n.options.includes(c));
    const required = n.rules.find((r) => r.kind === "anyxof");
    const container = !!required && all.length > 0;
    const clear = preview && (container || !!codes.length);
    const informational =
      /^ABET EAC - .*check.*within degree requirements/i.test(n.title) ||
      (!options.honors && /^honors requirements$/i.test(n.title));
    const check = supplemental || informational;
    const review = hard || (!clear && n.review);
    const node = {
      ...n,
      ...(survey && { title: "University Survey" }),
      options: codes,
      review,
      check,
    };
    if (inherited || selected || expanded || supplemental) {
      provisional.add(n.path);
      if (selected || (expanded && !inherited))
        checks.push({
          path: n.path,
          title: n.title,
          kind: "condition",
          ...(selected ? {} : { detail: "catalog-match" }),
        });
    }
    kept.push(node);
    if (hard || check) return;
    for (const child of branches) visit(child, preview);
  }
  visit(tree.nodes[0], false);
  return { tree: { ...tree, nodes: kept }, provisional, tracks, checks };
}
