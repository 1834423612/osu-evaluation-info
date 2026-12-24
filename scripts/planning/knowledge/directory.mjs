import { referenceCampuses } from "../../../src/lib/planning/reference-model.ts";
import { readFile } from "node:fs/promises";
import { publicUrl } from "../../../src/lib/planning/curriculum.ts";
import { hash } from "./release.mjs";

const read = async (file) =>
  JSON.parse(
    await readFile(
      new URL("../../../data/planning/" + file + ".json", import.meta.url),
      "utf8",
    ),
  );
const categories = [
  "requirements",
  "sample-plan",
  "admission",
  "FAQ",
  "transfer",
  "exceptions",
  "syllabus",
];

/** A directory hit is an unverified lead. Only explicit manual links can describe program/version scope. */
export async function coverage({ sourceId, college } = {}) {
  const [registry, directory, sample, inspected, seeds] = await Promise.all(
    [
      "academic-sources",
      "directory",
      "sample-directory",
      "sample-sources",
      "sources",
    ].map(read),
  );
  const byId = new Map(
    [...directory.documents, ...sample.documents].map((doc) => [doc.id, doc]),
  );
  const programs = new Map(
    [...directory.programs, ...sample.programs].map((p) => [p.id, p]),
  );
  const sources = new Map();
  const invalid = [];
  function record(url, fields) {
    if (!publicUrl.safeParse(url).success) {
      invalid.push(hash(url));
      return;
    }
    const canonical = new URL(url).href;
    const existing = sources.get(canonical) ?? {
      key: hash(canonical).slice(0, 24),
      canonical,
      entry: url,
      policy: registry.policy,
      role: registry.ownerRole,
      adapter: "inventory",
      reviewDays: 30,
      programs: [],
      owner: null,
      lastSuccess: null,
      career: "UGRD",
      version: null,
      track: null,
      status: "undiscovered",
      aliases: [],
      documentIds: [],
      applicableYears: [],
    };
    const {
      programs = [],
      aliases = [],
      documentIds = [],
      applicableYears = [],
      ...properties
    } = fields;
    for (const [key, values] of Object.entries({
      programs,
      aliases,
      documentIds,
      applicableYears,
    }))
      existing[key] = [...new Set([...existing[key], ...values])];
    if (
      properties.lastSuccess &&
      existing.lastSuccess &&
      properties.lastSuccess < existing.lastSuccess
    )
      delete properties.lastSuccess;
    Object.assign(existing, properties);
    sources.set(canonical, existing);
  }
  for (const seed of seeds.sources) record(seed.url, { aliases: [seed.id] });
  for (const doc of byId.values())
    record(doc.url, {
      documentIds: [doc.id],
      programs: doc.programIds,
      kind: doc.documentKind,
      lastSuccess: doc.fetchedAt,
      applicableYears: doc.academicYears,
      status: doc.extractionStatus === "unsupported" ? "unparsed" : "pending",
    });
  for (const entry of inspected.sources)
    record(entry.url, {
      aliases: [entry.id],
      owner: entry.college,
      adapter: entry.adapter,
      kind: "sample-plan",
    });
  for (const row of directory.pending)
    record(row.url, {
      status:
        [401, 403].includes(row.httpStatus) || row.reason === "PermissionError"
          ? "restricted"
          : "unavailable",
    });
  for (const item of registry.sources) {
    const doc = byId.get(item.document);
    if (!doc) throw Error("Missing registered document");
    const department = registry.departments.find((d) => d.owner === item.owner);
    record(doc.url, {
      aliases: [item.key],
      owner: item.owner,
      kind: item.kind,
      reviewDays: item.reviewDays,
      programs: department.programs,
    });
  }
  const campusCodes = registry.campuses.map((entry) => entry.code);
  if (
    campusCodes.length !== referenceCampuses.length ||
    !referenceCampuses.every((code, i) => code === campusCodes[i])
  )
    throw Error("Review campus inventory before rebuilding");
  record(registry.authorityIndex, {
    kind: "directory",
    owner: "Office of Academic Affairs",
    status: "pending",
    aliases: ["academic-affairs"],
  });
  for (const entry of registry.campuses)
    record(publicUrl.parse(entry.url), {
      kind: "campus-index",
      owner: entry.name,
      status: entry.state,
      campuses: [entry.code],
      aliases: ["campus-" + entry.code.toLowerCase()],
    });
  for (const entry of registry.officialColleges)
    record(publicUrl.parse(entry.url), {
      kind: "college-index",
      owner: entry.name,
      status: entry.state,
      aliases: ["college-" + new URL(entry.url).hostname.split(".")[0]],
    });
  const ledger = [];
  for (const row of sources.values()) {
    const owners = [
      ...new Set(
        row.programs.map((p) => programs.get(p)?.college).filter(Boolean),
      ),
    ];
    row.owner ??= owners.length === 1 ? owners[0] : null;
    const dept = registry.departments.find((d) => d.owner === row.owner);
    row.parent = dept?.parent ?? null;
    // Owning a URL or being in the same college supplies no academic applicability.
    row.campuses ??= [];
    row.campusVerified = false;
    row.nextCheck = row.lastSuccess
      ? new Date(
          Date.parse(row.lastSuccess) + row.reviewDays * 86400000,
        ).toISOString()
      : null;
    if (sourceId && sourceId !== row.key && !row.aliases.includes(sourceId))
      continue;
    if (college && row.owner !== college && !owners.includes(college)) continue;
    ledger.push(row);
  }
  if (!ledger.length) throw Error("No public index matches");
  const matrix = [];
  for (const program of directory.programs) {
    if (college && program.college !== college) continue;
    const link = registry.programLinks.find((p) => p.program === program.id);
    const matched = ledger.filter((row) =>
      row.programs.some((p) => p === program.id || link?.samples?.includes(p)),
    );
    if (sourceId && !matched.length) continue;
    const leads = Object.fromEntries(
      categories.map((kind) => {
        const rows = matched.filter((r) => r.kind === kind);
        const state = ["pending", "unparsed", "restricted", "unavailable"].find(
          (state) => rows.some((row) => row.status === state),
        );
        return [
          kind,
          { state: state ?? "undiscovered", leads: rows.length, approved: 0 },
        ];
      }),
    );
    for (const campus of campusCodes)
      matrix.push({
        owner: program.college,
        program: program.id,
        name: program.name,
        career: "UGRD",
        bdp: link?.bdp ?? null,
        version: link?.version ?? null,
        versionState: link?.state ?? "unmapped",
        track: null,
        campus,
        campusVerified: false,
        campusStatus: "unverified",
        leads,
      });
  }
  matrix.sort(
    (a, b) => campusCodes.indexOf(a.campus) - campusCodes.indexOf(b.campus),
  );
  const collegeMatrix = campusCodes.flatMap((campus) =>
    registry.officialColleges
      .filter((item) => !college || item.name === college)
      .map((item) => ({
        campus,
        owner: item.name,
        campusVerified: false,
        academicPolicy: "unverified",
        approved: 0,
      })),
  );
  const selected = ledger.map((row) => row.key);
  if (new Set(selected).size !== selected.length)
    throw Error("Duplicate source identity");
  return {
    indexDigest: hash(registry),
    authorityIndex: registry.authorityIndex,
    campuses: registry.campuses,
    officialColleges: registry.officialColleges,
    collegeMatrix,
    campusSummary: campusCodes.map((campus) => ({
      campus,
      programsToReview: matrix.filter((row) => row.campus === campus).length,
      collegesToReview: collegeMatrix.filter((row) => row.campus === campus)
        .length,
      verified: 0,
    })),
    collegeCount: new Set(matrix.map((row) => row.owner)).size,
    programCount: new Set(matrix.map((row) => row.program)).size,
    unmapped: matrix
      .filter((row) => !row.bdp && row.campus === "COL")
      .map((row) => row.program),
    unconfirmed: registry.programLinks
      .filter((row) => row.state !== "confirmed")
      .map((row) => row.version),
    orphan: ledger.filter((row) => !row.programs.length).map((row) => row.key),
    restricted: ledger
      .filter((row) => row.status === "restricted")
      .map((row) => row.key),
    invalid,
    approved: 0,
    missing: [
      "graduate",
      "professional",
      "campus exceptions",
      "verified audit links",
    ],
    ledger,
    matrix,
  };
}
