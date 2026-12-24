import {
  knowledgeHints,
  knowledgeScope,
  type KnowledgeHint,
} from "./knowledge.ts";
import type { RecommendationOptions } from "./recommendation.ts";
import type { SimulationChoice, simulateSchedule } from "./simulation.ts";

export type KnowledgeReader = (
  url: string,
  signal: AbortSignal,
) => Promise<unknown>;
type Evidence = {
  status: "review" | "ready";
  release?: string;
  items: KnowledgeHint[];
};
type Option = ReturnType<typeof simulateSchedule>["alternatives"][number];
export function classLabels(choices: SimulationChoice[]) {
  return choices.map(
    (choice) =>
      choice.key + " " + choice.sections.map((s) => s.classNumber).join("/"),
  );
}

/** Scope is derived exclusively from the public edition. Never submit a
 * private course list, student track, progress or locally chosen workload. */
export async function readTermKnowledge(
  options: RecommendationOptions,
  read: KnowledgeReader | undefined,
  signal: AbortSignal,
): Promise<Evidence | undefined> {
  if (!options.preferVerifiedWorkload) return;
  const fallback: Evidence = { status: "review", items: [] };
  if (!read || !options.source?.catalog.publication) return fallback;
  const { tree, catalog } = options.source;
  const parsed = knowledgeScope.safeParse({
    program: tree.program.code,
    version: String(tree.version.id),
    track: "all",
    population: "all",
    career: tree.program.career,
    campus: catalog.campus,
    requirementTerm: tree.version.label,
  });
  if (!parsed.success) return fallback;
  const scope = parsed.data;
  const term = options.targetTerm
    .replace("Spring", "SP")
    .replace("Summer", "SU")
    .replace("Autumn", "AU");
  const query = new URLSearchParams({ ...scope, term });
  const local = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
  for (let retry = 0; retry < 2; retry++) {
    let release = "",
      complete = false;
    const items: KnowledgeHint[] = [];
    try {
      for (let page = 1; page <= 8; page++) {
        local.throwIfAborted();
        query.set("page", String(page));
        const raw = await read("/api/planning/knowledge?" + query, local);
        local.throwIfAborted();
        if (
          !raw ||
          typeof raw !== "object" ||
          !("knowledgeRelease" in raw) ||
          typeof raw.knowledgeRelease !== "string" ||
          !/^[a-f0-9]{64}$/.test(raw.knowledgeRelease)
        )
          break;
        release ||= raw.knowledgeRelease;
        const data = knowledgeHints(raw, {
          referenceEdition: tree.edition,
          catalogPublication: options.source.catalog.publication,
          knowledgeRelease: release,
          scope,
          term,
        });
        if (!data.length) break;
        items.push(...data);
        if (!("hasMore" in raw && raw.hasMore)) {
          complete = true;
          break;
        }
      }
      if (complete) return { status: "ready", items, release };
    } catch {
      signal.throwIfAborted();
      return fallback;
    }
  }
  return fallback;
}

/** Only already feasible, open, fully timed alternatives enter this stage.
 * Compare the same course bundle and normalize within each matching class
 * pool. Unknown or contradictory hours have neutral cost and no coverage. */
export function byWorkload(choices: Option[], evidence: Evidence | undefined) {
  const first = choices[0];
  if (!evidence) return { option: first };
  const codes = new Set(first.choices.map((c) => c.key));
  const conflicts = evidence.items.filter(
    (row) => row.kind === "conflict" && codes.has(row.course),
  );
  const hours = evidence.items.filter((row) => row.kind === "workload");
  const score = (option: Option) => {
    const used: typeof hours = [];
    let sum = 0,
      total = 0;
    for (const choice of option.choices) {
      const rows = hours.filter((row) => row.course === choice.key);
      for (const section of choice.sections) {
        total++;
        const same = rows.filter(
          (row) => row.classNumber === section.classNumber,
        );
        const facts = new Set(same.map((row) => row.weeklyHours));
        if (
          facts.size !== 1 ||
          conflicts.some((row) => row.course === choice.key)
        ) {
          sum += 0.5;
          continue;
        }
        used.push(same[0]);
        const values = rows.map((row) => row.weeklyHours);
        const min = Math.min(...values),
          max = Math.max(...values);
        sum += max === min ? 0.5 : (same[0].weeklyHours - min) / (max - min);
      }
    }
    return { option, cost: sum / Math.max(1, total), used, total };
  };
  const original = score(first);
  const best = choices.map(score).sort((a, b) => a.cost - b.cost)[0];
  return {
    option: best.option,
    knowledge: {
      status: evidence.status,
      release: evidence.release,
      before: classLabels(first.choices),
      sources: [...new Set([...original.used, ...best.used])],
      conflicts,
      coverage: { known: best.used.length, total: best.total },
    },
  };
}
