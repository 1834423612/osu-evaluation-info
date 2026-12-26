import { studyFeatures } from "./study-features.ts";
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
  type HistoryPage,
  type HistoryRow,
  type ReferenceCareer,
  type StudyHistory,
  type ProgramCatalog,
  type RefTree,
  type Requisite,
  type TermOffering,
} from "./reference-model.ts";
import { planningHorizon } from "./degree-policy.ts";
import { validHistoryPage } from "./reference-http.ts";
import type { StudyInput } from "./reference-profile.ts";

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

const historyDrift = Symbol("history version changed");
async function historyBatch(
  headers: ProgramCatalog[],
  career: ReferenceCareer,
  signal: AbortSignal,
  transport: typeof fetch,
): Promise<StudyHistory> {
  const stop = new AbortController();
  const request = AbortSignal.any([signal, stop.signal]);
  let version = "";
  let sourceTerms = "";
  const latest = Math.max(...headers[0].terms.map(Number));
  try {
    const pages = await batches(
      headers,
      async ({ campus, publication, publishedAt, offerings }) => {
        const codes = new Set(
          offerings.filter((o) => o.campus === campus).map((o) => o.code),
        );
        const records: HistoryPage[] = [];
        const seen = new Set<string>();
        let prior: HistoryRow | undefined;
        let coverage = "";
        let page: number | null = 0;
        while (page !== null) {
          const data: HistoryPage = await read<HistoryPage>(
            { view: "history", campus, career, page },
            request,
            transport,
          );
          if (
            data.publication !== publication ||
            data.asOf !== publishedAt ||
            (version && data.version !== version)
          )
            throw historyDrift;
          requireCatalog(
            validHistoryPage(data, campus, career, page, seen, prior) &&
              data.terms.every(
                ({ term }) =>
                  Number(term) > latest - 30 && Number(term) <= latest,
              ),
          );
          // All campuses share a run vector. Completeness may vary by campus
          // and career, but must not vary between pages of the same scope.
          const vector = JSON.stringify(
            data.terms.map((t) => [t.term, t.publishedAt]),
          );
          const complete = JSON.stringify(data.terms.map((t) => t.complete));
          if (
            (sourceTerms && sourceTerms !== vector) ||
            (coverage && coverage !== complete)
          )
            throw historyDrift;
          version = data.version;
          sourceTerms = vector;
          coverage = complete;
          // Validate and advance using the full public page, even when none
          // of its rows are relevant. Keep coverage gaps but spare the Worker
          // unrelated course identities. No course code enters the request.
          records.push({
            ...data,
            entries: data.entries.filter((e) => codes.has(e.code)),
          });
          prior = data.entries.at(-1);
          page = data.nextPage;
        }
        return records;
      },
    );
    request.throwIfAborted();
    return { state: "ready", version, pages: pages.flat() };
  } catch (error) {
    // Discard sibling requests before a version retry starts.
    stop.abort();
    throw error;
  }
}

/** Optional evidence for unpublished terms. This channel never modifies a
 * published term, shares the student's plan, or resumes an incomplete batch. */
export async function loadStudyHistory(
  input: StudyInput,
  signal: AbortSignal,
  transport: typeof fetch = fetch,
  features = studyFeatures,
): Promise<StudyHistory | undefined> {
  signal.throwIfAborted();
  if (!features.historyEvidence) return;
  const { options, catalog, tree } = input;
  if (!options.forecast) return;
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 8000);
  try {
    const end = planningHorizon(
      options.start,
      options.count,
      options.summer,
    ).at(-1)!;
    const terms = [...catalog.terms].sort();
    if (terms.length && end <= terms.at(-1)!) return;
    const headers = [catalog, ...(input.catalogs ?? [])];
    const career = referenceCareerKey(tree.program);
    requireCatalog(
      career &&
        tree.edition === referenceEdition &&
        terms.length &&
        terms.every((t) => /^1\d{2}[248]$/.test(t)) &&
        new Set(terms).size === terms.length &&
        new Set(headers.map((h) => h.campus)).size === headers.length &&
        headers.every(
          (h) =>
            referenceCampuses.includes(h.campus) &&
            h.status === "published" &&
            h.edition === tree.edition &&
            h.programId === tree.program.id &&
            h.versionId === tree.version.id &&
            h.publication &&
            h.publication === catalog.publication &&
            timestamp(h.publishedAt) &&
            h.publishedAt === catalog.publishedAt &&
            [...h.terms].sort().join() === terms.join(),
        ),
    );
    const request = AbortSignal.any([signal, timeout.signal]);
    try {
      return await historyBatch(headers, career, request, transport);
    } catch (error) {
      if (error !== historyDrift) throw error;
      request.throwIfAborted();
      return await historyBatch(headers, career, request, transport);
    }
  } catch {
    signal.throwIfAborted();
    return { state: "unavailable", version: "", pages: [] };
  } finally {
    clearTimeout(timer);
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
