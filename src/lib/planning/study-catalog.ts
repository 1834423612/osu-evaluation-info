import {
  refCodeParts,
  referenceCampuses,
  referenceCareerKey,
  referenceCareers,
  referenceEdition,
  referenceUrl,
  type Campus,
  type CampusWorkload,
  type CatalogRule,
  type ProgramCatalog,
  type RefTree,
  type Requisite,
  type TermOffering,
} from "./reference-model.ts";

function requireCatalog(valid: unknown): asserts valid {
  if (!valid) throw Error("catalog");
}

function validId(id: number) {
  return Number.isInteger(id) && id >= 1 && id <= 999999999;
}

function timestamp(value: string | null) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function validExpression(node: Requisite, depth = 0): boolean {
  if (
    !node ||
    depth > 16 ||
    typeof node.op !== "string" ||
    !/^[a-z_]{1,50}$/.test(node.op)
  )
    return false;
  if (node.op === "course")
    return typeof node.code === "string" && !!refCodeParts(node.code);
  if (node.op === "all" || node.op === "any")
    return (
      Array.isArray(node.args) &&
      node.args.length > 0 &&
      node.args.length <= 160 &&
      node.args.every((child) => validExpression(child, depth + 1))
    );
  return (
    (node.grade === undefined || typeof node.grade === "string") &&
    (node.arg === undefined || validExpression(node.arg, depth + 1))
  );
}

function validRule(rule: CatalogRule) {
  return (
    typeof rule.kind === "string" &&
    typeof rule.text === "string" &&
    typeof rule.parse === "string" &&
    Array.isArray(rule.mentions) &&
    rule.mentions.every((m) => typeof m === "string") &&
    (rule.expression === null || validExpression(rule.expression))
  );
}

function units(n: number | null) {
  return n !== null && Number.isFinite(n) && n >= 0 && n <= 99;
}

function validHours(row: TermOffering) {
  const { status, credits, min, max } = row;
  if (status === "fixed")
    return units(credits) && credits === min && credits === max;
  if (credits !== null) return false;
  if (status === "variable")
    return (
      min !== null && max !== null && units(min) && units(max) && min < max
    );
  return (
    ["unknown", "ambiguous", "inactive"].includes(status) &&
    (min === null || units(min)) &&
    (max === null || units(max))
  );
}

/** Match the public offering identity, never just its printed course code.
 * Distinct offerings of an ambiguous course must remain distinct. */
function rowKey(row: TermOffering) {
  return JSON.stringify([row.term, row.courseId, row.offering]);
}

function validateRows(
  rows: TermOffering[],
  campus: Campus,
  terms: string[],
  career: string,
) {
  requireCatalog(Array.isArray(rows));
  const seen = new Set<string>();
  for (const row of rows) {
    requireCatalog(
      row.campus === campus &&
        terms.includes(row.term) &&
        row.career === career &&
        typeof row.code === "string" &&
        refCodeParts(row.code) &&
        typeof row.courseId === "string" &&
        row.courseId &&
        typeof row.offering === "string" &&
        row.offering &&
        typeof row.title === "string" &&
        timestamp(row.fetchedAt) &&
        validHours(row) &&
        Array.isArray(row.tags) &&
        row.tags.every(
          (t) => typeof t === "string" && /^(?:CIV|[FTH][1-8]|S[12])$/.test(t),
        ) &&
        typeof row.verifiedRules === "boolean" &&
        Array.isArray(row.rules) &&
        (row.verifiedRules ? row.rules.every(validRule) : !row.rules.length),
    );
    const key = rowKey(row);
    requireCatalog(!seen.has(key));
    seen.add(key);
  }
}

function signature(row: TermOffering) {
  return JSON.stringify([
    row.code,
    row.title,
    row.status,
    row.credits,
    row.min,
    row.max,
    row.fetchedAt,
    row.tags,
    row.verifiedRules,
    row.rules,
  ]);
}

/** The program endpoint is a projection of explicit options from the same
 * publication. Check it in both directions before replacing it with the
 * complete terms. A campus with no offerings in either view stays empty. */
function merge(
  header: ProgramCatalog,
  terms: CampusWorkload[],
  options: Set<string>,
) {
  const expected = new Map(
    header.offerings.map((r) => [rowKey(r), signature(r)]),
  );
  const offerings = terms.flatMap((t) => t.offerings);
  for (const row of offerings) {
    if (!options.has(row.code)) continue;
    const key = rowKey(row);
    requireCatalog(expected.get(key) === signature(row));
    expected.delete(key);
  }
  requireCatalog(!expected.size);
  return { ...header, offerings };
}

async function read<T>(
  query: Record<string, string | number>,
  signal: AbortSignal,
  transport: typeof fetch,
): Promise<T> {
  signal.throwIfAborted();
  const response = await transport(referenceUrl(query), {
    method: "GET",
    mode: "same-origin",
    credentials: "omit",
    referrer: "",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
    signal,
  });
  if (response.status !== 200 || response.redirected) throw Error("catalog");
  const data = await response.json();
  signal.throwIfAborted();
  return data;
}

async function batches<T, U>(items: T[], load: (item: T) => Promise<U>) {
  const results: U[] = [];
  for (let i = 0; i < items.length; i += 3)
    results.push(...(await Promise.all(items.slice(i, i + 3).map(load))));
  return results;
}

/** Fetch public data afresh for each study or recheck. No plan identifiers,
 * selected courses or other student context belong in these requests. */
export async function loadStudyCatalog(
  tree: RefTree,
  home: Campus,
  compare: Campus[],
  signal: AbortSignal,
  transport: typeof fetch = fetch,
): Promise<{ catalog: ProgramCatalog; catalogs: ProgramCatalog[] }> {
  signal.throwIfAborted();
  const { program, version } = tree;
  const career = referenceCareerKey(program);
  const campuses = [...new Set([home, ...compare])];
  requireCatalog(
    career &&
      tree.edition === referenceEdition &&
      validId(program.id) &&
      validId(version.id) &&
      version.treeId &&
      program.versions.some(
        (v) => v.id === version.id && v.treeId === version.treeId,
      ) &&
      campuses.every((c) => referenceCampuses.includes(c)),
  );
  const options = new Set(tree.nodes.flatMap((n) => n.options));
  const stop = new AbortController();
  const request = AbortSignal.any([signal, stop.signal]);
  try {
    const headers = await batches(campuses, async (campus) => {
      const header = await read<ProgramCatalog>(
        { view: "catalog", program: program.id, version: version.id, campus },
        request,
        transport,
      );
      requireCatalog(
        header.edition === tree.edition &&
          header.programId === program.id &&
          header.versionId === version.id &&
          header.campus === campus &&
          header.status === "published" &&
          typeof header.publication === "string" &&
          header.publication.trim() &&
          timestamp(header.publishedAt) &&
          Array.isArray(header.terms) &&
          header.terms.length > 0 &&
          header.terms.every(
            (t) => typeof t === "string" && /^1\d{2}[248]$/.test(t),
          ) &&
          new Set(header.terms).size === header.terms.length,
      );
      header.terms.sort();
      validateRows(
        header.offerings,
        campus,
        header.terms,
        referenceCareers[career],
      );
      return header;
    });
    const first = headers[0];
    requireCatalog(
      headers.every(
        (h) =>
          h.publication === first.publication &&
          h.publishedAt === first.publishedAt &&
          h.terms.join() === first.terms.join(),
      ),
    );
    const workloads = await batches(
      headers.flatMap(({ campus, terms }) =>
        terms.map((term) => ({ campus, term })),
      ),
      async ({ campus, term }) => {
        const data = await read<CampusWorkload>(
          { view: "workload", campus, term, career },
          request,
          transport,
        );
        requireCatalog(
          data.edition === tree.edition &&
            data.publication === first.publication &&
            data.campus === campus &&
            data.term === term &&
            data.career === career,
        );
        validateRows(data.offerings, campus, [term], referenceCareers[career]);
        return data;
      },
    );
    signal.throwIfAborted();
    const [catalog, ...catalogs] = headers.map((header) =>
      merge(
        header,
        workloads.filter((w) => w.campus === header.campus),
        options,
      ),
    );
    return { catalog, catalogs };
  } catch {
    stop.abort();
    signal.throwIfAborted();
    throw Error("catalog");
  }
}

/** Read the exact public reference. The caller supplies public identifiers;
 * personal course selections, grades and scenario defaults stay on-device. */
export async function studyTree(
  ref: NonNullable<import("./model.ts").Plan["programs"][number]["reference"]>,
  signal: AbortSignal,
  transport: typeof fetch = fetch,
) {
  requireCatalog(
    ref.edition === referenceEdition &&
      validId(ref.programId) &&
      validId(ref.versionId),
  );
  const tree = await read<RefTree>(
    { view: "tree", program: ref.programId, version: ref.versionId },
    signal,
    transport,
  );
  requireCatalog(
    tree.edition === ref.edition &&
      tree.program.id === ref.programId &&
      !tree.program.hold &&
      tree.version.id === ref.versionId &&
      tree.version.treeId === ref.treeId &&
      tree.version.label === ref.label &&
      tree.version.state === ref.state &&
      !["hold", "metadata_only"].includes(tree.version.state) &&
      tree.nodes?.length &&
      tree.nodes.length + tree.omitted === tree.version.nodeCount,
  );
  return tree;
}
