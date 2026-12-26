import { z } from "zod";
import { referenceCampuses } from "./reference-model.ts";
import {
  studySnapshot,
  type StudyInput,
  type StudyPlan,
} from "./reference-solver.ts";
import { assignmentKey, policyVersion } from "./study-candidate.ts";
import { scenarioId, studyStamp } from "./study-session.ts";
import { searchReportSchema } from "./solver-status.ts";
import type { RiskRequest } from "./study-risk.ts";

export type { RiskRequest };
export type TimingRequest = { code: string; at: number };
export type StudyTask = { input: StudyInput } & (
  | { type: "solve" }
  | { type: "compare"; preview: StudyPlan; preferred?: string }
  | { type: "risk"; preview: StudyPlan; request?: RiskRequest }
  | { type: "timing"; timing: TimingRequest }
);
export const maxStudyMs = 40_000;
const identity = z.object({
  type: z.enum(["solve", "risk", "timing", "compare"]),
  key: z.string().min(1),
  publication: z.string().min(1),
  jobId: z.int().positive(),
});
type Identity = z.infer<typeof identity>;
export type StudyJob = StudyTask & Identity & { remainingMs: number };

// A retry gets a new jobId even if all solver inputs are identical. These
// fingerprints identify messages only. Application replays the actual picks.
export function studyJobKey(task: StudyTask) {
  const key = studySnapshot(task.input);
  switch (task.type) {
    case "solve":
      return key;
    case "timing":
      return studyStamp([task.type, key, task.timing]);
    case "compare":
      return studyStamp([
        task.type,
        key,
        policyVersion,
        task.preview,
        task.preferred,
      ]);
    case "risk":
      return studyStamp([
        task.type,
        key,
        policyVersion,
        task.preview,
        task.request,
      ]);
  }
}

export function studyJobIdentity(data: unknown) {
  return identity.safeParse(data).data;
}
const name = z.string().min(1);
const term = z.string().regex(/^1\d{2}[248]$/);
const count = z.int().nonnegative();
const list = z.array(z.string());
const eventKind = z.enum([
  "missed",
  "excludeTerm",
  "forceTerm",
  "lostOffering",
  "admissionDelayed",
  "removePin",
]);
const riskRequest = z.strictObject({
  event: z.strictObject({
    kind: eventKind,
    code: name,
    term,
    campus: z.enum(referenceCampuses).optional(),
    to: term.optional(),
    milestone: z.enum(["specialization", "admission"]).optional(),
    cause: z.enum(["withdrawn", "failed", "cancelled"]).optional(),
  }),
  extend: z.boolean().optional(),
});
const timingRequest = z.strictObject({ code: name, at: count });
const common = {
  ...identity.shape,
  remainingMs: z.number().positive().max(maxStudyMs),
  input: z.custom<StudyInput>(
    (v) =>
      !!v &&
      typeof v === "object" &&
      "catalog" in v &&
      "tree" in v &&
      "options" in v &&
      "plan" in v,
  ),
};
const preview = z.custom<StudyPlan>(
  (v) =>
    !!v &&
    typeof v === "object" &&
    "key" in v &&
    "publication" in v &&
    "picks" in v,
);
const requests = z.discriminatedUnion("type", [
  z.strictObject({ ...common, type: z.literal("solve") }),
  z.strictObject({
    ...common,
    type: z.literal("compare"),
    preview,
    preferred: z
      .string()
      .regex(/^-?\d+--?\d+-\d+$/)
      .max(48)
      .optional(),
  }),
  z.strictObject({
    ...common,
    type: z.literal("timing"),
    timing: timingRequest,
  }),
  z.strictObject({
    ...common,
    type: z.literal("risk"),
    preview,
    request: riskRequest.optional(),
  }),
]);
export function readStudyJob(data: unknown): StudyJob | undefined {
  const parsed = requests.safeParse(data);
  if (!parsed.success) return;
  // Use the original values. Field order matters to studyStamp.
  const job = data as StudyJob;
  if (
    job.input.catalog.publication !== job.publication ||
    job.key !== studyJobKey(job)
  )
    return;
  if (
    (job.type === "risk" || job.type === "compare") &&
    !validSolve(job.preview, studySnapshot(job.input), job.publication)
  )
    return;
  if (job.type === "timing" && job.timing.at >= job.input.options.count) return;
  return job;
}

const issue = z.object({ path: z.string(), title: z.string(), kind: name });
const solveResult = z.object({
  key: name,
  publication: name,
  report: searchReportSchema,
  expanded: count,
  limited: z.boolean(),
  priorCredits: z.number(),
  picks: z.array(
    z.object({
      path: name,
      code: name,
      term,
      observedTerm: z.string(),
      credits: z.number().nullable(),
      estimatedHours: z.number().optional(),
      campus: z.enum(referenceCampuses).optional(),
      conditional: z.boolean().optional(),
      heavy: z.boolean(),
      prerequisites: list,
      review: list,
    }),
  ),
  terms: z.array(
    z.object({
      term,
      load: z.number(),
      knownCredits: z.number(),
      blocked: z.boolean(),
      heavy: count,
      locked: z.number(),
    }),
  ),
  matches: z.array(
    z.object({
      path: name,
      code: name,
      courseId: name,
      term: z.string(),
      status: z.enum(["planned", "completed", "in-progress"]),
      linked: z.boolean(),
    }),
  ),
  matched: z.array(z.object({ path: name, code: name })),
  gaps: z.array(issue),
  checks: z.array(issue),
  witness: z
    .strictObject({
      version: z.literal(1),
      publication: name,
      assignment: name,
      policy: z.literal(policyVersion),
      route: name,
      width: count,
      refinement: z
        .array(
          z.strictObject({
            original: name,
            retained: list.max(180),
            residual: name,
            width: count.min(1).max(48),
          }),
        )
        .min(1)
        .max(2)
        .optional(),
    })
    .optional(),
});
const timingPoint = z.strictObject({
  term: term.nullable(),
  proven: z.boolean(),
  expanded: count,
  placement: z.record(name, term),
});
const timingResult = z.strictObject({
  ...timingRequest.shape,
  current: timingPoint,
  later: timingPoint,
  changed: list,
  delay: z.int().nullable(),
});
const terms = z.array(term);
const riskResult = z.array(
  z.strictObject({
    course: name,
    term,
    destinationTerm: term.optional(),
    chain: list,
    conditionalChain: z.boolean().optional(),
    affected: list,
    candidateTerms: terms,
    validatedTerms: terms,
    unexploredTerms: terms,
    ruledOutTerms: terms,
    latestCandidate: term.nullable(),
    latestWitness: term.nullable(),
    event: eventKind,
    outcome: z.enum([
      "witness_on_time",
      "witness_later",
      "proved_no_in_horizon",
      "incomplete",
      "not_applicable",
    ]),
    provenDelayTerms: count.nullable(),
    lastTerm: term.nullable(),
    reason: z
      .string()
      .regex(/^[a-z_]+$/)
      .optional(),
    key: z.string().regex(/^-?\d+--?\d+-\d+$/),
  }),
);
const portfolioResult = z.strictObject({
  trials: z
    .array(
      z.strictObject({
        code: name,
        from: term,
        term,
        campus: z.enum(referenceCampuses),
        status: z.enum(["found", "incomplete", "locked"]),
      }),
    )
    .max(3)
    .optional(),
  options: z
    .array(
      z.strictObject({
        scenarioId: name,
        preview,
        objectives: z.array(z.enum(["regional", "timing", "work"])).max(3),
        declaredChanges: list,
        metrics: z.strictObject({
          visits: count,
          lastWindows: count.nullable(),
          peak: z.number().nonnegative(),
          unknown: count,
          workdays: count.max(5).nullable(),
          missing: count.optional(),
          approvals: count.optional(),
          deviation: z.number().nonnegative().optional(),
        }),
      }),
    )
    .max(3),
  limited: z.boolean(),
  reason: z.enum(["distinct", "same", "incomplete"]),
});
const response = z.discriminatedUnion("ok", [
  z.strictObject({
    ...identity.shape,
    ok: z.literal(true),
    result: z.unknown(),
  }),
  z.strictObject({
    ...identity.shape,
    ok: z.literal(false),
    error: z.enum(["invalid", "timeout", "worker"]),
  }),
]);

function validSolve(value: unknown, key: string, publication: string) {
  const plan = solveResult.safeParse(value).data;
  if (!plan || plan.key !== key || plan.publication !== publication)
    return false;
  if (!plan.witness)
    return plan.picks.length === 0 && plan.report.proof !== "witness";
  return (
    plan.witness.publication === publication &&
    plan.witness.assignment === assignmentKey(plan.picks)
  );
}

export function readStudyReply(job: StudyJob, data: unknown) {
  const msg = response.safeParse(data).data;
  if (
    !msg ||
    msg.jobId !== job.jobId ||
    msg.type !== job.type ||
    msg.publication !== job.publication ||
    msg.key !== job.key ||
    job.input.catalog.publication !== job.publication ||
    studyJobKey(job) !== job.key
  )
    return;
  if (!msg.ok) return msg;
  switch (job.type) {
    case "solve": {
      if (!validSolve(msg.result, job.key, job.publication)) return;
      break;
    }
    case "compare": {
      const portfolio = portfolioResult.safeParse(msg.result).data;
      if (!portfolio) return;
      const { options, reason } = portfolio;
      if (
        (reason === "same" && options.length !== 1) ||
        (reason === "distinct" && options.length < 2)
      )
        return;
      const base = studySnapshot(job.input);
      const ids = new Set<string>();
      for (const option of options) {
        if (
          ids.has(option.scenarioId) ||
          new Set(option.objectives).size !== option.objectives.length ||
          (option.metrics.lastWindows === null &&
            option.objectives.includes("timing")) ||
          (option.metrics.workdays === null &&
            option.objectives.includes("work")) ||
          !option.preview.witness ||
          option.preview.blockedByExisting ||
          !validSolve(option.preview, base, job.publication) ||
          option.scenarioId !== scenarioId(option.preview)
        )
          return;
        ids.add(option.scenarioId);
      }
      break;
    }
    case "timing": {
      const result = timingResult.safeParse(msg.result).data;
      if (
        !result ||
        result.code !== job.timing.code ||
        result.at !== job.timing.at
      )
        return;
      break;
    }
    case "risk": {
      const rows = riskResult.safeParse(msg.result).data;
      if (!rows) return;
      const event = job.request?.event;
      if (event) {
        const selected = job.preview.picks.find((p) => p.code === event.code);
        if (
          rows.length !== 1 ||
          rows[0].event !== event.kind ||
          rows[0].course !== event.code ||
          rows[0].term !== (selected?.term ?? event.term) ||
          rows[0].destinationTerm !==
            (event.kind === "forceTerm" ? event.term : undefined)
        )
          return;
      } else if (
        rows.length > 3 ||
        rows.some(
          (r) => r.event !== "missed" || r.destinationTerm !== undefined,
        )
      )
        return;
      break;
    }
  }
  return msg;
}
