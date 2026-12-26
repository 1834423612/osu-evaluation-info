import type { meetingMetrics } from "./meeting-calendar";
import type { Option, SectionContext } from "./section-search";

type Metrics = ReturnType<typeof meetingMetrics>;
const axes = ["campus", "gaps", "late", "early"] as const;
export type LayoutGoal = (typeof axes)[number];
type Candidate = {
  options: Option[];
  metrics: Metrics;
  score: number[];
  costs: Record<LayoutGoal, number>;
  id: string;
};

function compare(a: Candidate, b: Candidate, start = 0, end = a.score.length) {
  for (let i = start; i < end; i++)
    if (a.score[i] !== b.score[i]) return a.score[i] - b.score[i];
  return end === a.score.length ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : 0;
}

/** Keep the best overall schedules and representatives of different daily
 * routines. The DFS mutates its path, so copy it only for retained candidates.
 * At most 24 ranked and four representatives are retained during search. */
export function scheduleRanking(
  keys: string[],
  ctx: SectionContext,
  compact: boolean,
) {
  const stableOrder = keys
    .map((_, i) => i)
    .sort((a, b) => (keys[a] < keys[b] ? -1 : 1));
  const smart = ctx.seatPolicy === "smart";
  const useQueues = smart || ctx.seatPolicy === "waitlist";
  const top: Candidate[] = [];
  const representatives = new Map<LayoutGoal, Candidate>();
  const highlights = new Map<Candidate, LayoutGoal>();
  let fewestQueues = Infinity,
    found = 0;
  function add(options: Option[], metrics: Metrics) {
    let changes = 0,
      risk = 0,
      queues = 0,
      longest = 0,
      total = 0,
      first = 1440,
      last = 0;
    for (const option of options) {
      changes += option.changes;
      risk += option.risk;
      queues += option.queues;
      longest = Math.max(longest, option.longestQueue);
      total += option.queueTotal;
      first = Math.min(first, option.first);
      last = Math.max(last, option.last);
    }
    if (smart && queues > fewestQueues) return fewestQueues;
    if (smart && queues < fewestQueues) {
      fewestQueues = queues;
      top.length = 0;
      representatives.clear();
      found = 0;
    }
    const costs = {
      campus: metrics.campusDays,
      gaps: metrics.gaps,
      late: -first,
      early: last,
    };
    const primary =
      ctx.priority === "changes"
        ? changes
        : !ctx.priority || ctx.priority === "balanced"
          ? 0
          : costs[ctx.priority];
    // No time preference can buy a longer queue. Count each required
    // component, then compare the longest line and total people waiting.
    const baseline = [
      ...(useQueues ? [queues, longest, total] : []),
      Number(metrics.daily.some((day) => day.estimated)),
      Number(metrics.travelUnknown),
      risk,
    ];
    const score = [
      ...baseline,
      primary,
      ...(compact ? [metrics.campusDays, metrics.gaps] : []),
      changes,
    ];
    const id = JSON.stringify(stableOrder.map((i) => options[i].identity));
    const candidate = { options, metrics, score, id, costs };
    found++;
    let keep = false;
    if (smart)
      for (const goal of axes) {
        const current = representatives.get(goal);
        if (
          !current ||
          (compare(candidate, current, 0, baseline.length) ||
            costs[goal] - current.costs[goal] ||
            compare(candidate, current)) < 0
        ) {
          representatives.set(goal, candidate);
          keep = true;
        }
      }
    if (top.length < 24 || compare(candidate, top[23]) < 0) {
      const index = top.findIndex((other) => compare(candidate, other) < 0);
      top.splice(index < 0 ? top.length : index, 0, candidate);
      if (top.length > 24) top.pop();
      keep = true;
    }
    if (keep) candidate.options = options.slice();
    return queues;
  }
  function finish() {
    const best = top[0];
    for (const [goal, candidate] of representatives) {
      if (
        candidate.costs[goal] >= best.costs[goal] ||
        highlights.has(candidate)
      )
        continue;
      highlights.set(candidate, goal);
    }
    const picks = new Set(highlights.keys());
    for (const candidate of top) {
      if (picks.size >= 24) break;
      picks.add(candidate);
    }
    const ranked = [...picks].sort((a, b) => compare(a, b));
    return { ranked, highlights, found };
  }
  return { add, finish };
}
