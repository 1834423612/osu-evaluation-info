import type { Evidence } from "./review.ts";

// These are section-specific attestations, not a catalog alias table. Keep
// the originating document, the OSU decision and the term check together.
// The printed code can be stale on either side of a disagreement.
type Attestation = {
  campus: string;
  stale: "schedule" | "evaluation";
  url: string;
  sha: string;
  from: string;
  to: string;
  proof: string;
  corroboration: string;
};
const changes = new Map<string, Attestation>([
  [
    "1238/37114",
    {
      campus: "MNS",
      stale: "schedule",
      url: "https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20234.html",
      sha: "a12a0e353eb4873d546fa8edca14ca420faa0730f0e8d446d7c6e91e74f0649c",
      from: "ENGLISH 2271",
      to: "ENGLISH 3271",
      proof:
        "https://oaa.osu.edu/sites/default/files/links_files/CAAM20170322.pdf#page=5",
      corroboration:
        "https://solutions.org.ohio-state.edu/MNS/_CLARK/x1238150482.html",
    },
  ],
  [
    "1242/4980",
    {
      campus: "COL",
      stale: "evaluation",
      url: "https://foia.grades.llc/schools/osu/requests/c995479e",
      sha: "3634a5d57d1e2a3ab9b5d10cc9b34366b9fd542e3391f5773ec6d461ddf4f24a",
      from: "BUSOBA 7332",
      to: "BUSOBA 7332.01",
      proof: "https://registrar.osu.edu/media/vjxc3zud/dec2023.pdf#page=1",
      corroboration:
        "https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=BUSOBA&YrQtr=20252&strm=1252",
    },
  ],
  [
    "1258/11452",
    {
      campus: "COL",
      stale: "evaluation",
      url: "https://foia.grades.llc/schools/osu/requests/71e861cb",
      sha: "9f57659f1b5589ea83e310193c93c49ddea28cadfc1bc38a0df98af280b97d71",
      from: "EDUTL 8610",
      to: "TLCTE 8610",
      proof:
        "https://registrar.osu.edu/media/kf2dght0/08-2025-august-circulating-form.pdf#page=2",
      corroboration:
        "https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=TLCTE&YrQtr=20254&strm=1258",
    },
  ],
]);

export function attestedChange(row: Evidence) {
  const record = changes.get(row.key);
  if (
    !record ||
    row.key !== row.term + "/" + row.class_number ||
    !row.disputed ||
    row.campus !== record.campus ||
    row.claims.length !== 1
  )
    return;
  const [claim] = row.claims;
  if (claim.kind !== "evaluation" || claim.campus !== record.campus) return;
  const { from, to, proof, corroboration, stale, url, sha } = record;
  const history = row.subject + " " + row.catalog;
  const evaluation = claim.subject + " " + claim.catalog;
  if (stale === "schedule") {
    if (
      row.grade_url !== null ||
      row.schedule_url !== url ||
      row.schedule_sha !== sha ||
      history !== from ||
      evaluation !== to
    )
      return;
  } else if (
    row.schedule_url !== null ||
    row.grade_url !== url ||
    row.grade_sha !== sha ||
    history !== to ||
    evaluation !== from
  )
    return;
  return { from, to, proof, corroboration };
}
