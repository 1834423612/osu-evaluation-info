import type { Plan } from "./model.ts";
import type { RefProgram, TermOffering } from "./reference-model.ts";
import type { StudyInput } from "./reference-profile.ts";
import { homeFor } from "./study-campus.ts";
import {
  programStage,
  hasOfficialProgram,
  hasCurrentProgram,
  transitionOrigin,
} from "./program-stage.ts";
import {
  nursingAutumnBound,
  nursingEntry,
  nursingPrerequisites,
} from "./nursing-entry.ts";
import { localDay } from "./entry-applicability.ts";
import { planningHorizon } from "./degree-policy.ts";
import { businessCodes } from "./business-programs.ts";
import { regionalCompletion } from "./regional-programs.ts";

export const limitedEngineering = new Set([
  "MECHENG-BS",
  "AEROENG-BS",
  "BIOMEDE-BS",
]);
export function transitionBlock(plan: Plan, p: RefProgram, changing = false) {
  const stage = programStage(p);
  if (stage === "exploration" || stage === "undecided") return "choose_degree";
  if (
    p.code === "BIOMSCI-BS" &&
    !hasOfficialProgram(plan, p.code) &&
    (hasCurrentProgram(plan) || changing)
  )
    return "entry_unavailable";
}
export function engineeringDeadline(entry?: string) {
  if (!entry || !/^1\d\d[248]$/.test(entry)) return;
  const year = 2000 + Number(entry.slice(1, 3)) + (entry.endsWith("2") ? 1 : 2);
  return year + "-05-01";
}
export function transitionClock(input: StudyInput) {
  const { program } = input.tree;
  const deadline =
    limitedEngineering.has(program.code) &&
    engineeringDeadline(input.options.degree?.entry);
  const today = localDay(input.options.entryAsOf);
  return deadline && today ? today > deadline : undefined;
}
const admissionText =
  /\b(?:enroll(?:ed|ment)? (?:as|in)|admi(?:ssion|tted) to|open only to|majors only|standing in)\b[^.;]{0,160}(?:\b(?:major|program|college|specialization|pre-major)s?\b|\b[A-Z]+-B[A-Z]+\b)/i;
const businessMembership = /\b(?:business administration|bsba|fisher)\b/i;
const preAccess = /\b(?:pre[- ]?(?:major|nursing|business)|non[- ]?major)s?\b/i;
const restrictedHealth = new Set([
  "DENTHYG-BS",
  "RADSCI-BS",
  "MEDLBS-BS",
  "RESPTHR-BS",
  "HIMS-BS",
  "HSPROG-BS",
]);
export function transitionPolicy(input: StudyInput) {
  const { tree, options, plan } = input,
    target = tree.program.code;
  const origin = transitionOrigin(plan);
  const official = hasOfficialProgram(plan, target);
  const isNursing = target === "NUR-PRE" || target === "NURSING-BS";
  const nursing = isNursing ? nursingEntry(input) : null;
  const pre = target === "NUR-PRE";
  const admitted =
    !pre && (official || (!isNursing && options.specialization === "admitted"));
  const before = (term: string) =>
    !admitted &&
    (!options.specialization ||
      options.specialization === "pending" ||
      term < options.specialization);
  const eligibleStart = options.specialization;
  // A dated choice is a scenario. It cannot supply missing prerequisites, move
  // the student, or stand in for a BSN offer. A spring course may still be in progress.
  const possibleEntry = !!(
    nursing &&
    eligibleStart?.endsWith("8") &&
    nursing.earliestAutumn &&
    nursing.earliestAutumn <= eligibleStart &&
    nursing.combinedGpa !== "unmet"
  );
  const priority = new Set(nursingPrerequisites(tree).flat(2));
  const changing = !!(
    origin ||
    options.exploration ||
    programStage(tree.program) === "pre"
  );
  const enforced =
    changing ||
    ((restrictedHealth.has(target) || limitedEngineering.has(target)) &&
      options.entryPath === "current_osu");
  const exploring = origin?.stage === "exploration" || !!options.exploration;
  const preBusiness = origin?.code === "PREBSBA-PR" || target === "PREBSBA-PR";
  const business = businessCodes.has(target);
  const dates = [options.specialization, options.degree?.admission].filter(
    (d): d is string => !!d && /^1\d\d[248]$/.test(d),
  );
  const effective = dates.sort().at(-1);
  // A credit exclusion can have a second, independent enrollment clause.
  // A bare UUSS or an exclusion for a different major does not apply to EXP.
  const excluded = (row: TermOffering) =>
    row.rules.some(
      (r) =>
        r.kind === "exclusion" &&
        /\bnot (?:open|available) to\b/i.test(r.text) &&
        ((exploring && /\b(?:uexp|university exploration)\b/i.test(r.text)) ||
          (preBusiness && /\b(?:prebsba-pr|pre[- ]?business)\b/i.test(r.text))),
    );
  const title = tree.program.title.trim().toLowerCase();
  type Gate = "none" | "college" | "major" | "other";
  const gates = new WeakMap<TermOffering, Gate>();
  function gate(row: TermOffering): Gate {
    const cached = gates.get(row);
    if (cached) return cached;
    let required: Gate = excluded(row) ? "college" : "none";
    // A separate "or" branch is not a universal membership requirement.
    for (const rule of row.rules) {
      if (rule.kind === "exclusion") continue;
      for (const part of rule.text.split(";")) {
        if (
          !admissionText.test(part) ||
          preAccess.test(part) ||
          /\bnot (?:open|available|enrolled)|^\s*or\b|\bor permission\b/i.test(
            part,
          )
        )
          continue;
        if (!business) required = "other";
        else if (
          (title && part.toLowerCase().includes(title)) ||
          (target === "INFOSYS-BS" && /\bbusiness info sys\b/i.test(part))
        ) {
          if (required !== "other") required = "major";
        } else if (businessMembership.test(part)) {
          if (required === "none") required = "college";
        } else required = "other";
      }
    }
    gates.set(row, required);
    return required;
  }
  // Give a feasible spring cutoff priority over spreading preparation across
  // four years. Capacity is only an optimistic bound, never an admission claim.
  const earliest = nursing && nursingAutumnBound(options.entryAsOf);
  let cutoff: string | undefined;
  if (nursing && !admitted && earliest) {
    let possible = nursing.earnedHours + nursing.priorInProgressHours;
    for (const term of planningHorizon(
      options.start,
      options.count,
      options.summer,
    )) {
      possible += options.preferredLimit ?? options.limit;
      if (
        term.endsWith("2") &&
        possible >= 30 &&
        term.slice(0, 3) + "8" >= earliest
      ) {
        cutoff = term;
        break;
      }
    }
  }
  function intakeCost(code: string, term: string, at: number) {
    if (!nursing || admitted || /^(NURSING|NRSADVN) /.test(code)) return;
    const core = priority.has(code);
    const needed = nursing.earnedHours + nursing.priorInProgressHours < 30;
    if (!core && !needed) return;
    return (
      (core ? 60000 : 12000) * at +
      (cutoff && term > cutoff ? (core ? 800000 : 240000) : 0)
    );
  }
  function permits(code: string, row: TermOffering, term: string) {
    if (isNursing && /^(NURSING|NRSADVN) /.test(code)) {
      if (code === "NURSING 1100")
        return !!nursing?.preNursing && !nursing.admitted;
      if (pre || homeFor(input, term) !== "COL" || row.campus !== "COL")
        return false;
      if (!admitted && (!possibleEntry || before(term))) return false;
      if (code === "NURSING 2271" && !term.endsWith("8")) return false;
    }
    if (target === "PREBSBA-PR" && excluded(row)) return false;
    if (!enforced || official) return true;
    const requirement = gate(row);
    if (requirement === "none") return true;
    if (effective && term < effective) return false;
    if (!business) return !before(term);
    // Without a dated milestone, keep the current/published term closed.
    // A Columbus visit is not a change of campus. Regional Business
    // Management has its own verified route on four regional campuses.
    if (requirement === "other") return false;
    if (!before(term) || (requirement === "college" && effective)) return true;
    const home = homeFor(input, term);
    return (
      term > options.start &&
      term > (options.exploration?.start ?? "") &&
      row.term < term &&
      (target === "GENLBUS-BS"
        ? home === row.campus &&
          regionalCompletion(tree.program, home).state === "conditional"
        : home === "COL")
    );
  }
  return {
    permits,
    priority,
    intakeCost,
    conditional: (code: string, row: TermOffering) =>
      !official &&
      ((isNursing &&
        /^(NURSING|NRSADVN) /.test(code) &&
        code !== "NURSING 1100") ||
        (enforced && gate(row) !== "none")),
    pendingNursing: !!nursing && !admitted,
    // At a campus without this degree, only an undecided or pre-major
    // scenario may propose local preparation. Keep the campus gap visible.
    preparation: !official && (changing || !!nursing),
  };
}
