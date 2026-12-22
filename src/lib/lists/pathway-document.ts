import {
  selectionKey,
  type Pathway,
  type Variant,
  type PathwayTerm,
} from "./pathway-schedule.ts";
import { transferGuide, transferOptions } from "./pathway-transfer.ts";

// Same format for single-plan downloads and the offline collection. The audit
// always describes the published version, even after the reader changes a GE.
export function pathwayDocument(
  data: Pathway,
  variant: Variant,
  terms: PathwayTerm[],
  title: string,
) {
  const items = terms.flatMap((t) => t.items);
  const selected = items.filter((i) => !i.reserved);
  const {
    code,
    id,
    version,
    versionLabel,
    meta,
    minimum,
    titleZh,
    track,
    trackZh,
    sources,
    sample,
    assumptions,
    assumptionsZh,
    edges,
    treeId,
  } = data;
  const transfer = variant.transfer;
  return {
    format: "waho-pathway-1",
    campus: data.target?.campus ?? meta.campus,
    target: data.target,
    authorPlan: data.authorPlan,
    title,
    code,
    id,
    version,
    versionLabel,
    treeId,
    meta,
    program: data.title,
    programZh: titleZh,
    track,
    trackZh,
    minimum,
    loadHours: terms.reduce((n, t) => n + t.load, 0),
    reviewRequired: true,
    sources,
    sample,
    assumptions,
    assumptionsZh,
    edges,
    referenceVariant: variant,
    selection: Object.fromEntries(
      selected
        .filter((i) => i.original !== i.code)
        .map((i) => [
          i.original,
          selectionKey(
            selected
              .filter((j) => j.original === i.original)
              .map((j) => j.code),
          ),
        ]),
    ),
    replacementEvidence: Object.fromEntries(
      selected.flatMap((i) => {
        const pool = data.substitutions?.results[i.original];
        if (!i.replacement || !pool) return [];
        const key = selectionKey(
          selected.filter((j) => j.original === i.original).map((j) => j.code),
        );
        const choice = pool.options.find((o) => selectionKey(o.codes) === key);
        return [
          [
            i.original,
            {
              sources: pool.sources,
              choice,
              ...(choice &&
                choice.codes.length > 1 && {
                  requiredCredits: pool.requiredCredits,
                  extraCredits: Math.max(
                    0,
                    choice.credits - pool.requiredCredits,
                  ),
                }),
            },
          ],
        ];
      }),
    ),
    manualTransferReview: transfer
      ? {
          sources: data.transfers.sources,
          choices: transferOptions(
            data.transfers,
            transfer.target,
            transfer.term,
          ),
        }
      : undefined,
    transferLookup: {
      source: data.transfers.sources.equivalencies,
      requiresApproval: true,
      guides: Object.fromEntries(
        selected.flatMap(({ code }) => {
          const guide = transferGuide(data.transfers, code);
          return guide.length ? [[code, guide]] : [];
        }),
      ),
    },
    courseEvidence: Object.fromEntries(
      selected.map(({ code, original }) => {
        const { metrics, peer } =
          data.substitutions?.results[original]?.catalog[code] ??
          data.catalog[code];
        return [code, { metrics, peer }];
      }),
    ),
    terms,
  };
}
