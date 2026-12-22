// Offline compiler, isolated development seed and test oracle only. The site
// reads an explicitly published database release, never this checkout.
import details from "../../data/planning/pathway-details.json" with { type: "json" };
import compact from "../../data/planning/pathway-index.json" with { type: "json" };
import transfers from "../../data/planning/pathway-transfers.json" with { type: "json" };
export { pathwayThemes } from "../../src/lib/lists/pathway-index.ts";
export {
  materialize,
  toPlanShare,
} from "../../src/lib/lists/pathway-schedule.ts";

export const pathwayIndex = compact.map(
  ({ required, variants, ...summary }) => ({
    ...summary,
    variants: variants.map(({ added, ...v }) => ({
      ...v,
      courses: [...required, ...added],
    })),
  }),
);
export const pathwaySource = {
  ...details,
  // gallery-publish accepts only verified Columbus UGRD observations.
  meta: { ...details.meta, campus: "COL", campusName: "Columbus" },
  index: pathwayIndex,
  transfers,
};
export function readPathway(code) {
  const summary = pathwayIndex.find((p) => p.code === code);
  if (!summary) throw Error("Unknown major");
  const pick = (rows) =>
    Object.fromEntries(
      summary.courses
        .filter((k) => Object.hasOwn(rows, k))
        .map((k) => [k, rows[k]]),
    );
  return {
    ...details.programs[code],
    meta: pathwaySource.meta,
    catalog: pick(details.catalog),
    transfers: {
      sources: transfers.sources,
      guides: pick(transfers.guides),
      sections: pick(transfers.sections),
    },
  };
}
