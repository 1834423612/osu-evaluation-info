import type { Campus } from "./reference-model.ts";
import { scale, units } from "./reference-optimizer.ts";
export { campusDecisions } from "./campus-feasibility.ts";
export type VisitRow = {
  code: string;
  instance?: string;
  campus: Campus | null;
  hours: number | null;
  state: "published" | "forecast" | "posted" | "review" | "withdrawn";
  delivery?: "async" | "online" | "in_person" | "hybrid";
  site?: Campus;
};
type VisitContext = {
  term: string;
  homeCampus: Campus;
  career: string;
  entry?: string;
  mode?: "strict" | "compare" | "no_col" | "no_travel";
  priorEarned: number | null;
  priorConditional: number;
  applyTerm: string | null;
  gpa?: number;
  afterHighSchool?: boolean;
  permission?: "denied" | "requested" | "confirmed";
};
export type VisitPolicy = {
  version: string;
  home: Campus;
  career: string;
  from: string;
  through: string;
  approval: "advisor" | "registration";
  threshold: number;
};
type Status = "met" | "unmet" | "unknown" | "needs_approval";
type Support = "supported" | "simulation_only" | "unsupported";
type Decision = "allow" | "review" | "block";
/** Single-visit planning guard inherited from the product. This is not a registration policy. */
export function evaluateCampusTerm(
  ctx: VisitContext,
  rows: VisitRow[],
  policy?: VisitPolicy,
) {
  const { homeCampus, term, entry, mode } = ctx;
  const byOfferingCampus: Partial<Record<Campus, number | null>> = {};
  const reasons = new Set<string>(),
    unknownRows = new Set<string>(),
    sites = new Set<Campus>();
  const unique = new Map<string, VisitRow>();
  const prior = ctx.priorEarned;
  const applicable = policy
    ? !!policy.version &&
      policy.home === homeCampus &&
      policy.career === ctx.career &&
      policy.from <= term &&
      policy.through >= term &&
      Number.isFinite(policy.threshold) &&
      policy.threshold > 0
    : ctx.career === "UGRD";
  const threshold = applicable ? (policy?.threshold ?? 30) : null;
  for (const row of rows) {
    if (row.state === "withdrawn") continue;
    const id = row.instance ?? row.code;
    const old = unique.get(id);
    if (
      old &&
      (old.campus !== row.campus ||
        old.hours !== row.hours ||
        old.state !== row.state)
    ) {
      reasons.add("evidence_conflict");
      unique.set(id, {
        ...row,
        hours: null,
        campus: old.campus === row.campus ? row.campus : null,
        state: "review",
      });
    } else if (!old) unique.set(id, row);
    if (row.site) sites.add(row.site);
    if (
      row.campus !== homeCampus &&
      row.campus &&
      homeCampus !== "COL" &&
      mode === "no_travel" &&
      !["async", "online"].includes(row.delivery ?? "")
    ) {
      if (
        (row.site && row.site !== homeCampus) ||
        row.delivery === "in_person" ||
        row.delivery === "hybrid"
      )
        reasons.add("no_travel");
      else if (!row.site) reasons.add("attendance_unknown");
    }
  }
  let local = 0,
    away = 0,
    posted = 0,
    known = 0,
    forecast = 0;
  const courses: string[] = [];
  for (const { code, campus, hours, state } of unique.values()) {
    const other = campus !== homeCampus;
    if (other && campus) {
      courses.push(code);
      if (state === "posted") reasons.add("posted_away");
      if (campus === "COL" && mode === "no_col") reasons.add("no_col");
      if (state === "forecast") reasons.add("predicted");
    }
    if (
      !campus ||
      !hours ||
      !Number.isFinite(hours) ||
      hours < 0 ||
      state === "review"
    ) {
      reasons.add(campus ? "credits_unknown" : "campus_unknown");
      unknownRows.add(code);
      if (campus) byOfferingCampus[campus] = null;
      continue;
    }
    const n = units(hours);
    if (byOfferingCampus[campus] !== null)
      byOfferingCampus[campus] = (byOfferingCampus[campus] ?? 0) + n;
    if (other) away += n;
    else local += n;
    if (state === "posted") posted += n;
    else if (state === "forecast") forecast += n;
    else known += n;
  }
  for (const c of Object.keys(byOfferingCampus) as Campus[])
    if (byOfferingCampus[c] != null) byOfferingCampus[c] /= scale;
  const visitCount = courses.length;
  const remaining =
    threshold === null || prior === null
      ? null
      : Math.max(0, units(threshold) - units(prior)) / scale;
  let registration: Status = "needs_approval",
    productSupport: Support = "supported",
    decision: Decision = "allow";
  const billingReview = !!visitCount && (unknownRows.size > 0 || away >= local);
  if (visitCount && homeCampus !== "COL") {
    reasons.add("permission_required");
    if (!applicable) reasons.add("policy_unknown");
    if (!entry || prior === null) reasons.add("prior_unknown");
    else if (Number(term) < Number(entry) + 10) reasons.add("first_year");
    if (ctx.gpa === undefined) reasons.add("gpa_unknown");
    else if (!Number.isFinite(ctx.gpa) || ctx.gpa < 2) reasons.add("gpa_short");
    if (!ctx.afterHighSchool) reasons.add("diploma_unknown");
    if (ctx.permission === "denied") reasons.add("permission_denied");
    if (remaining !== null && remaining > 0)
      reasons.add(
        units(remaining) <= units(ctx.priorConditional)
          ? "prior_conditional"
          : "prior_short",
      );
    if (ctx.applyTerm === term) reasons.add("threshold_same_term");
    if (visitCount > 1) reasons.add("multiple_visits");
    if (!unknownRows.size && away >= local)
      reasons.add(away === local ? "equal_load" : "away_majority");
    const unknown =
      !applicable ||
      !entry ||
      prior === null ||
      !!unknownRows.size ||
      reasons.has("attendance_unknown") ||
      reasons.has("evidence_conflict");
    const hard =
      unknown ||
      !ctx.applyTerm ||
      ctx.applyTerm >= term ||
      [
        "first_year",
        "permission_denied",
        "gpa_short",
        "prior_short",
        "posted_away",
        "no_col",
        "no_travel",
      ].some((k) => reasons.has(k));
    if (hard) {
      registration = unknown
        ? "unknown"
        : ctx.permission === "denied" || reasons.has("prior_short")
          ? "unmet"
          : "needs_approval";
      productSupport = "unsupported";
      decision = "block";
    } else if (visitCount > 1 || billingReview) {
      productSupport = "simulation_only";
      decision = mode === "compare" ? "review" : "block";
    } else if (
      policy &&
      ctx.permission === "confirmed" &&
      ctx.afterHighSchool &&
      ctx.gpa !== undefined &&
      ctx.gpa >= 2 &&
      !remaining &&
      !reasons.has("predicted")
    ) {
      registration = "met";
      reasons.delete("permission_required");
    }
  }
  return {
    homeCampus,
    term,
    byOfferingCampus,
    attendanceSites: [...sites].sort(),
    postedHours: posted / scale,
    knownHours: known / scale,
    forecastHours: forecast / scale,
    unknownRows: [...unknownRows].sort(),
    courses: courses.sort(),
    visitCount,
    registration,
    billingReview,
    productSupport,
    decision,
    reasons: [...reasons].sort(),
    threshold,
    remaining,
    priorEarned: prior,
    priorConditional: ctx.priorConditional,
    policyVersion: applicable
      ? (policy?.version ?? "planning-single-v1")
      : null,
  };
}
