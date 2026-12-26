import snapshot from "./exploration-snapshot.json" with { type: "json" };
export const explorationDirectory = snapshot;

type Field = { code: string; kind: "listed" | "related"; source: string };

// These are browsing suggestions, never admission rules. A broad field can
// relate to a specialization, a combined/online degree, a renamed program
// or an ATI pathway without OSU listing that exact plan in its directory.
// Keep reviewed BDP codes separate from published links. Unknown codes never
// inherit associations from a similar title, degree suffix or college name.
const related = {
  EXPLORING: "PSPASC-BA PSPASC-BS ASSOC-AA ASOCONL-AA",
  "AID-PRE":
    "AGRCOMM-AS COMP-BM XMDDSN-BSD INDDSN-BSD INTDSN-BSD JAZZSTD-BM PERFORM-BM",
  "BCC-PRE":
    "ANCHIST-BA CLASHIS-BA COMLDR-AS FORANTH-BS HDFSONL-BS IMME-BS MEDIEVA-BA NESA-BA SWKONL-BS",
  "EDUPUB-PRE":
    "AGRCOMM-AS ASE-AS COMLDR-AS COMM-BA PDIVS-BS ECHDVED-AA HUMDFS-BS HDFSONL-BS SWKONL-BS PHYSEDU-BS TECHEDT-BS VSIMEDU-BS FRLNGED-BS",
  "HLTHPR-PRE":
    "ANIMSC-AS ANIMSC-BSN ATHTRNG-BS BIOMSCI-BS DNHBDCP-BS HWIH-BS HDFSONL-BS MEDDIET-BS MLTMLS-BS ACCLNUR-BS LPNNURS-BS RADDCP-BS SWKONL-BS VISSCI-BS",
  "MIEXPL-PRE":
    "ACCT-BSMAC AGRIBUS-AS AGRCOMM-AS AGSYSMT-AS ANMPMGT-AA HMR-BSMLHR BUSMGT-AA COMLDR-AS CNSTMGT-AA CONSYSM-AS DYPMGT-AA GHNRMGT-AA HRSPMGT-AA INTSTD-BA INTSTD-BS LVBSRSW-AA SPECMAJ-BS TUFGMGT-AA",
  "SCITEC-PRE":
    "AGSYSMT-AS ASE-AS AGRONOM-AS ANMPMGT-AA ANIMSC-AS ANIMSC-BSN BIOMSCI-BS COMM-BA CNSTMGT-AA CONSYSM-AS CRPSOIL-AA DYPMGT-AA ENVNATR-AS FORANTH-BS GHNRMGT-AA HRSPMGT-AA HORTSCI-AS INTSTD-BA INTSTD-BS IMME-BS LANDHRT-AA LVBSRSW-AA PLHLTHM-BS PWRHYDR-AA SUSTAGR-BS SUSTPLT-BS TUFGMGT-AA",
};

const byProgram = new Map<string, Field[]>();
function add(program: string, match: Field) {
  const matches = byProgram.get(program) ?? [];
  if (matches.some((m) => m.code === match.code)) return;
  matches.push(match);
  byProgram.set(program, matches);
}
for (const field of snapshot.fields) {
  for (const id of field.listed)
    add(id, { code: field.code, kind: "listed", source: field.url });
  for (const id of field.criteria)
    add(id, {
      code: field.code,
      kind: "listed",
      source: snapshot.urls.criteria,
    });
}
// Admissions also lists a handful of examples outside the EXP directories.
for (const [code, label, id] of [
  ["HLTHPR-PRE", "Spanish", "SPANISH-BA"],
  ["AID-PRE", "studio art", "ART-BFA"],
]) {
  const track = snapshot.tracks.find((t) => t.code === code);
  if (track?.examples.includes(label))
    add(id, { code, kind: "listed", source: track.url });
}
for (const [code, ids] of Object.entries(related)) {
  const source =
    snapshot.fields.find((f) => f.code === code)?.url ??
    snapshot.urls.undecided;
  for (const id of ids.split(" ")) add(id, { code, kind: "related", source });
}

export const fieldSources = Array.from(
  new Set(
    Array.from(byProgram.values()).flatMap((matches) =>
      matches.map((m) => m.source),
    ),
  ),
);

export function explorationFields(code: string): Field[] {
  return (byProgram.get(code.trim().toUpperCase()) ?? []).map((field) => ({
    ...field,
  }));
}
export function explorationMatch(
  code: string,
  trackCode: string,
): Field["kind"] | undefined {
  return byProgram
    .get(code.trim().toUpperCase())
    ?.find((f) => f.code === trackCode.trim().toUpperCase())?.kind;
}
