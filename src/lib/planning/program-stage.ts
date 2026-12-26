import { directRole } from "./audit-groups.ts";
import { businessCodes } from "./business-programs.ts";
import { isBachelorProgram, planningHorizon } from "./degree-policy.ts";
import type { Plan } from "./model.ts";
import type { RefProgram } from "./reference-model.ts";
import exploration from "./exploration-snapshot.json" with { type: "json" };

type Identity = {
  code?: string | null;
  title?: string | null;
  category?: string | null;
};
// Public BDP 20261212-r02. Campus, title and suffix alone never identify a degree.
// Keys identify the origin. Values are browsing shortcuts, not equivalencies.
const routes: Record<string, string> = {
  "ACTSCI-PR": "ACTSCI-BS",
  "AIRTRAN-PR": "AIRTRAN-BA",
  "ARCH-PRE": "ARCH-BS",
  "AEDPRE-PRE": "ARTEDU-BAE",
  "AVIAT-PRE": "AVIATIO-BS",
  "PREBSBA-PR": [...businessCodes].join(" "),
  "CHMENG-PRE": "CHEMENG-BS",
  "CRPLAN-PR": "CRPLAN-BS",
  "CIVE-PRE": "CIVENG-BS",
  "COMM-PRE": "COMM-BA",
  "CISPRE-PRE": "CPTRINF-BA CPTRINF-BS",
  "DATA-PRE": "DATA-BS",
  "ECHLDED-PR": "",
  "ECE-PRE": "ECENG-BS",
  "EPHY-PRE": "ENGPHYS-BS",
  "BIOENG-PRE": "",
  "ANLYCP-PRE": "",
  "ROBSPC-PRE": "",
  "SUSTAI-PRE": "",
  "ENVENG-PRE": "ENVENG-BS",
  "EXERSCI-PR": "EXERSCI-BS",
  "XMDDSN-PRE": "XMDDSN-BSD",
  "FABE-PRE": "FABENG-BS",
  "HRS-PRE": "HIMS-BS HSPROG-BS MEDDIET-BS MEDLBS-BS RADSCI-BS RESPTHR-BS",
  "INDDSN-PRE": "INDDSN-BSD",
  "ISE-PRE": "INDENG-BS",
  "INTDSN-PRE": "INTDSN-BSD",
  "JOURNL-PRE": "JOURNAL-BA",
  "LAHR-PRE": "LARCH-BS",
  "MATS-PRE": "MATSENG-BS",
  "MCHLDED-PR": "MCHLDED-BS",
  "MVNGIMG-PR": "MVNGIMG-BA",
  "MUEDPR-BME": "MUSEDU-BME",
  "NEURO-PRE": "NEURO-BS",
  "AAE-PRE": "AEROENG-BS",
  "BIOMED-PRE": "BIOMEDE-BS",
  "CSE-PRE": "CSENG-BS",
  "DHY-PRE": "DENTHYG-BS",
  "ENTMLGY-PR": "ENTMLGY-BS",
  "HLTINF-PRE": "HIMS-BS",
  "HLTSCI-PRE": "HSPROG-BS",
  "MECE-PRE": "MECHENG-BS",
  "MEDLBS-PRE": "MEDLBS-BS",
  "NUR-PRE": "NURSING-BS",
  "PGMPR-PRE": "PGM-BS",
  "RADSCI-PRE": "RADSCI-BS",
  "RESTHR-PRE": "RESPTHR-BS",
  "SWKONL-PRE": "SWKONL-BS",
  "PGM-PRE": "PGM-BS",
  "PBHLTH-PRE": "PUBHLTH-BS PUBHLTE-BS",
  "SWK-PRE": "SOCWORK-BS",
  "SPRTIND-PR": "SPRTIND-BS",
  "VSLDSN-PRE": "VSLDSN-BSD",
  "WELE-PRE": "WELDENG-BS",
};
const undecided = new Set(["ENGREEXP", "ATI-UNDEC", "BSBAEX-UND"]);
// BDP abbreviates and sometimes uses older track names. Keep numbers and
// other words intact so that course titles cannot become admissions evidence.
function trackTitle(name: string) {
  return name
    .toLowerCase()
    .replaceAll("&", " and ")
    .replaceAll(",", " ")
    .replace(/\s+/g, " ")
    .trim();
}
const trackNames = new Map<string, string>();
for (const [code, name] of [
  ["SCITEC-PRE", "Science&Technology Exploration"],
  ["EXPLORING", "Exploration"],
  ["EXPLORING", "Exploring"],
  ["EXPLORING", "University Exploration"],
  ["AID-PRE", "Arts, Innovation & Design Expl"],
  ["AID-PRE", "Arts, Innovation & Design Exploration"],
  ["BCC-PRE", "Behavior, Culture&Context Exp"],
  ["EDUPUB-PRE", "Education & Public Service Exp"],
  ["HLTHPR-PRE", "Health Professions Exploration"],
  ["MIEXPL-PRE", "Management&Industry Exploring"],
])
  trackNames.set(trackTitle(name), code);
for (const { code, name } of exploration.tracks) {
  const heading = code === "EXPLORING" ? name : name + " Exploration";
  trackNames.set(trackTitle(heading), code);
  trackNames.set(trackTitle("University Exploration - " + heading), code);
}
function identity(p: Identity) {
  const code = p.code?.trim().toUpperCase();
  if (code) return code;
  const title = p.title?.trim() ?? "";
  const printed =
    /^[A-Za-z][A-Za-z&.,() /-]{0,79} - UGRD - (?:Pre Major|Undecided) - ([A-Z0-9-]+)$/i.exec(
      title,
    );
  if (printed) {
    const key = printed[1].toUpperCase();
    return Object.hasOwn(routes, key) ||
      undecided.has(key) ||
      exploration.tracks.some((t) => t.code === key)
      ? key
      : "";
  }
  return trackNames.get(trackTitle(title).replace(/[–—]/g, "-")) ?? "";
}
export function programStage(p: Identity) {
  const code = identity(p);
  if (exploration.tracks.some((t) => t.code === code)) return "exploration";
  if (undecided.has(code) || p.category === "undecided") return "undecided";
  if (Object.hasOwn(routes, code) || p.category === "pre_major") return "pre";
  return "other";
}
function official(plan: Plan) {
  const ids = new Set(
    plan.documents
      .filter(
        (d) =>
          ["standard-audit", "expanded-audit", "compact-audit"].includes(
            d.source,
          ) && d.auditMode === "official",
      )
      .map((d) => d.id),
  );
  return plan.programs.filter(
    (p) =>
      !p.reference &&
      ids.has(p.documentId) &&
      !plan.hiddenPrograms?.includes(identity(p)) &&
      directRole(plan, p) === "declared",
  );
}
export function hasOfficialProgram(plan: Plan, code: string) {
  return !!code && official(plan).some((p) => identity(p) === code);
}
export function hasCurrentProgram(plan: Plan) {
  return official(plan).some((p) => !!identity(p));
}
export function transitionOrigin(plan: Plan) {
  const codes = new Set<string>();
  for (const p of official(plan)) {
    const code = identity(p);
    // A second declared bachelor's degree makes the current route ambiguous.
    // Check the stage first because a pre-major may itself end in -BME.
    if (programStage({ code }) !== "other") codes.add(code);
    else if (/^(?:IS|CIS|[A-Z0-9&]+-B[A-Z]{1,8})$/.test(code)) return;
  }
  if (codes.size !== 1) return;
  const code = [...codes][0];
  return { code, stage: programStage({ code }) };
}

export type ExplorationStart = "firstYear" | "honorsOrAthlete" | "change";
export function explorationTerms(start: string, route: ExplorationStart) {
  if (!/^1\d{2}[248]$/.test(start)) return [];
  const count = exploration.timeline[route];
  try {
    return planningHorizon(
      start.endsWith("4") ? start.slice(0, 3) + "8" : start,
      count,
      false,
    );
  } catch {
    return [];
  }
}
export function degreeDestinations(programs: RefProgram[], origin: string) {
  const allowed =
    origin === "BSBAEX-UND"
      ? businessCodes
      : Object.hasOwn(routes, origin)
        ? new Set(routes[origin].split(" "))
        : null;
  return programs.filter(
    (p) =>
      isBachelorProgram(p) &&
      (!allowed || allowed.has(p.code)) &&
      !p.hold &&
      p.versions.some((v) => v.treeId && v.state !== "hold"),
  );
}
