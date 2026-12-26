import { resultSlot, studyPlanStamp, studyStamp } from "./study-session.ts";
import { studySnapshot, type StudyInput } from "./reference-solver.ts";
import { replayDraftMove, type StudyJob } from "./study-draft-move.ts";
import type { StudyPortfolio } from "./study-portfolio.ts";

type Result = StudyJob & { portfolio?: StudyPortfolio };
type StoragePort = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Always check fresh evidence. Only a digest of the working board and
// settings may leave this function. The source document stays on the board.
export function resultKey(input: StudyInput, settings: unknown) {
  return studyStamp([
    "study-result-v1",
    process.env.NEXT_PUBLIC_BUILD_SHA,
    { ...input, plan: studyPlanStamp(input.plan) },
    // The settings schema reconstructs object properties in declaration
    // order. Preserve array order but ignore that serialization detail.
    JSON.stringify(settings, (_, value) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((k) => [k, value[k]]),
          )
        : value,
    ),
  ]);
}

// One replaceable result per account, plan and degree in this tab. A miss
// evicts its predecessor even if the next solve fails or is cancelled.
export function resultCache(
  scope: string,
  tree: StudyInput["tree"],
  boardStamp: string,
  storage?: StoragePort,
) {
  const slot = resultSlot(scope, boardStamp, tree);
  const port = () => storage ?? sessionStorage;
  const drop = () => {
    try {
      port().removeItem(slot);
    } catch {
      /* Storage can be disabled. */
    }
  };
  const limit = 1_500_000;
  return {
    drop,
    write(key: string, job: Result) {
      try {
        const { preview, move, originalPrerequisites, portfolio } = job;
        const result = { key, preview, move, originalPrerequisites, portfolio };
        const raw = JSON.stringify({ result, stamp: studyStamp(result) });
        if (raw.length > limit) return drop();
        port().setItem(slot, raw);
      } catch {
        drop();
      }
    },
    read(key: string, base: StudyInput, original = base.plan): Result | null {
      try {
        const raw = port().getItem(slot);
        if (!raw) return null;
        if (raw.length <= limit) {
          const { result, stamp } = JSON.parse(raw);
          if (result.key === key && studyStamp(result) === stamp) {
            const { preview, move, originalPrerequisites, portfolio } = result;
            const input = replayDraftMove(base, move, original);
            if (
              preview.publication === input.catalog.publication &&
              preview.key === studySnapshot(input) &&
              [
                preview.picks,
                preview.terms,
                preview.matches,
                preview.matched,
                preview.gaps,
                preview.checks,
              ].every(Array.isArray)
            )
              return { input, preview, move, originalPrerequisites, portfolio };
          }
        }
      } catch {
        /* Corrupt, unavailable, or a draft can no longer be replayed. */
      }
      drop();
      return null;
    },
  };
}
