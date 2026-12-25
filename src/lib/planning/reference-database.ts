import { historyReader } from "./reference-history.ts";
import type { Pool } from "pg";
import type { ReferenceCareer } from "./reference-model.ts";
import {
  loadReferenceOfferings,
  loadCampusWorkload,
  publicationKey,
} from "./reference-offerings.ts";
import {
  loadExampleIndex,
  loadSample,
  safeSource,
  syntheticEdition,
} from "./reference-samples.ts";
import {
  referenceEdition,
  refCodeParts,
  type Campus,
  type RefNode,
  type RefProgram,
  type ReferenceIndex,
  type RefTree,
} from "./reference-model.ts";

// Deliberately fixed, deployed edition. No schema name comes from the caller.
// The dev server connects to an isolated database with this same generic schema.
const schema = "osu_planning_reference_20261212";
const ttl = 15 * 60_000;
export function referenceReader(db: Pool) {
  const cache = new Map<
    string,
    { expiry: number; promise: Promise<unknown> }
  >();
  function read<T>(
    key: string,
    fn: () => Promise<T>,
    lifetime = ttl,
  ): Promise<T> {
    const hit = cache.get(key);
    if (hit && hit.expiry > Date.now()) return hit.promise as Promise<T>;
    if (cache.size >= 36) cache.delete(cache.keys().next().value!);
    const promise = fn().catch((e) => {
      if (cache.get(key)?.promise === promise) cache.delete(key);
      throw e;
    });
    cache.set(key, { expiry: Date.now() + lifetime, promise });
    return promise;
  }
  const index = () => read("index", () => loadIndex(db));
  const examples = () => read("examples", () => loadExampleIndex(db));
  const tree = (programId: number, versionId: number) =>
    read(`tree:${programId}:${versionId}`, async () => {
      const program = (await index()).programs.find((p) => p.id === programId);
      if (!program) throw Error("not_found");
      return loadTree(db, program, versionId);
    });
  const sample = (id: string, programId?: number) =>
    read(`sample:${id}:${programId ?? ""}`, async () => {
      const item = (await examples()).samples.find((s) => s.id === id);
      if (
        !item ||
        (programId !== undefined && !item.programIds.includes(programId))
      )
        throw Error("not_found");
      if (programId === undefined && item.programIds.length > 1)
        throw Error("choose_program");
      return loadSample(db, item, programId ?? item.programIds[0] ?? null);
    });
  const offerings = async (
    programId: number,
    versionId: number,
    campus: Campus,
  ) => {
    const source = await tree(programId, versionId);
    const key = await publicationKey(db);
    return read(
      `catalog:${programId}:${versionId}:${campus}:${key}`,
      () => loadReferenceOfferings(db, source, campus),
      60_000,
    );
  };
  const workload = async (
    campus: Campus,
    term: string,
    career: ReferenceCareer,
  ) => {
    const key = await publicationKey(db);
    return read(
      `workload:${term}:${campus}:${career}:${key}`,
      () => loadCampusWorkload(db, campus, term, career),
      60_000,
    );
  };
  return {
    index,
    tree,
    examples,
    sample,
    offerings,
    workload,
    history: historyReader(db),
  };
}

async function loadIndex(db: Pool): Promise<ReferenceIndex> {
  const synthetic = await syntheticEdition(db);
  const { rows } = await db.query<RefProgram & { asOf: string }>(
    `
  WITH campuses AS (
    SELECT program_id,array_agg(DISTINCT campus_code ORDER BY campus_code) FILTER(WHERE campus_code IS NOT NULL) AS campuses
    FROM ${schema}.program_campus GROUP BY program_id
  ), versions AS (
    SELECT program_id,jsonb_agg(jsonb_build_object(
      'id',version_id,'label',label,'termHint',term_hint,'treeId',tree_id,'publishedAt',published_at,
      'observedAt',observed_at,'nodeCount',coalesce(node_count,0),'ruleCount',coalesce(rule_count,0),
      'state',reference_state,'manualCount',coalesce(manual_count,0),'variableCount',coalesce(variable_count,0))
      ORDER BY tree_id IS NOT NULL DESC,published_at DESC NULLS LAST,version_id DESC) AS versions
    FROM ${schema}.version_coverage GROUP BY program_id
  )
  SELECT p.program_id::int id,p.code,p.title,p.full_name "fullName",p.school college,p.degree,p.career,
      pt.name category,pt.category_zh "categoryZh",p.page_url url,coalesce(c.campuses,'{}') AS campuses,
      v.versions,a.program_hold AS hold,a.linked_examples::int examples,a.four_year_examples::int "fourYear",
      e.assembled_at::text "asOf"
  FROM ${schema}.program p JOIN ${schema}.program_type pt USING(type_id)
    JOIN versions v USING(program_id) JOIN ${schema}.schedule_availability a USING(program_id)
    LEFT JOIN campuses c USING(program_id) CROSS JOIN ${schema}.edition e
  WHERE e.id=$1 AND NOT p.is_archived ORDER BY p.title,p.code,p.program_id`,
    [synthetic ? "waho-dev-synthetic" : "osu-ref-20261212"],
  );
  if (
    rows.length !== (synthetic ? 2 : 784) ||
    rows.reduce((n, row) => n + row.versions.length, 0) !==
      (synthetic ? 3 : 2111)
  )
    throw Error("incomplete_reference");
  return {
    asOf: new Date(rows[0].asOf).toISOString(),
    edition: referenceEdition,
    programs: rows.map(({ asOf, ...rest }) => {
      void asOf;
      return {
        ...rest,
        college: rest.college ?? "",
        title: rest.title || rest.fullName,
        url: synthetic
          ? "/api/planning/reference?view=index"
          : "https://degreeplanner.osu.edu/app/program/info?id=" + rest.id,
      };
    }),
  };
}

type CourseEvidence = {
  code: string;
  role: string;
  excluded: boolean;
  link: string;
  rule: number;
};
type RawNode = Omit<RefNode, "options" | "unresolved" | "excluded"> & {
  hidden: boolean;
  courses: CourseEvidence[];
};
// Keep additional checks, restrictions and conditional wording. Never turn a
// hidden set, an exception to a cap or a negative reference into a selectable course.
export function projectNodes(raw: RawNode[], held: boolean): RefNode[] {
  const nodes = new Map<string, RefNode>(),
    hidden = new Set<string>();
  for (const row of raw) {
    if (row.parent && !hidden.has(row.parent) && !nodes.has(row.parent))
      throw Error("invalid_parent");
    if (row.hidden || (row.parent && hidden.has(row.parent))) {
      hidden.add(row.path);
      continue;
    }
    const parent = row.parent ? nodes.get(row.parent) : undefined;
    const check = row.check || !!parent?.check;
    const review =
      held ||
      row.review ||
      !!parent?.review ||
      row.rules.some(
        (r) =>
          r.variable ||
          r.manual ||
          ["other_programs", "test_milestone", "enrollment_context"].includes(
            r.family,
          ),
      );
    const excluded = new Set(
      row.courses
        .filter((c) => c.excluded || c.role === "exclusion")
        .map((c) => c.code),
    );
    const options = new Set<string>(),
      unresolved = new Set<string>();
    const rules = new Map(row.rules.map((r) => [r.no, r]));
    for (const c of row.courses) {
      if (
        check ||
        c.excluded ||
        !c.code ||
        !["leaf", "explicit_option"].includes(c.role)
      )
        continue;
      const rule = rules.get(c.rule);
      if (
        !rule ||
        rule.family !== "membership" ||
        (rule.comparison &&
          !["at_least", "exactly", "count_all_matching"].includes(
            rule.comparison,
          ))
      )
        continue;
      if (
        review ||
        rule.review !== "observed" ||
        c.link !== "catalog_exact" ||
        !refCodeParts(c.code) ||
        excluded.has(c.code)
      )
        unresolved.add(c.code);
      else options.add(c.code);
    }
    nodes.set(row.path, {
      path: row.path,
      parent: row.parent,
      order: row.order,
      kind: row.kind,
      title: row.title || row.kind,
      check,
      concentration: row.concentration,
      review,
      priority: row.priority,
      rules: row.rules,
      options: [...options],
      unresolved: [...unresolved],
      excluded: [...excluded].filter(Boolean),
    });
  }
  return [...nodes.values()];
}
async function loadTree(
  db: Pool,
  program: RefProgram,
  versionId: number,
): Promise<RefTree> {
  const versions = program.versions.filter((v) => v.id === versionId);
  if (!versions.length) throw Error("not_found");
  if (versions.length !== 1) throw Error("unresolved_version");
  const version = versions[0];
  const base: RefTree = {
    edition: referenceEdition,
    program,
    version,
    nodes: [],
    omitted: 0,
    notices: [],
    examples: [],
  };
  const notices = await db.query<RefTree["notices"][number]>(
    `
    SELECT event_kind kind,coalesce(effective_label,source_label,'') label,applies_to "appliesTo",decision_date::text date,source_url url
    FROM ${schema}.admission_evidence WHERE program_id=$1 ORDER BY decision_date DESC NULLS LAST,event_id`,
    [program.id],
  );
  base.notices = notices.rows.map((n) => ({ ...n, url: safeSource(n.url) }));
  if (!version.treeId || version.state === "metadata_only") return base;
  const { rows } = await db.query<RawNode>(
    `
    WITH rules AS (
      SELECT path, bool_or(kind='alwayshide') hide,
        jsonb_agg(jsonb_build_object('no',rule_no,'kind',kind,'family',family,'comparison',comparison,
          'metric',measurement,'threshold',threshold,'grade',min_grade,'wording',coalesce(wording,''),
          'review',review_status,'manual',coalesce(manual_pool,false),'variable',coalesce(variable_condition,false))
          ORDER BY rule_no) FILTER(WHERE is_hidden IS NOT TRUE AND family<>'display') details
      FROM ${schema}.constraint_rule WHERE tree_id=$1 GROUP BY path
    ), courses AS (
      SELECT path,jsonb_agg(jsonb_build_object('code',catalog_code,'role',role,'excluded',excluded,'link',link_status,'rule',rule_no)
         ORDER BY rule_no,locator) refs FROM ${schema}.rule_course
      WHERE tree_id=$1 AND (role IN ('leaf','explicit_option','exclusion','conditional_exclusion') OR excluded) GROUP BY path
    )
    SELECT n.path,n.parent_path parent,n.display_order "order",n.title,n.node_kind kind,n.is_check IS TRUE "check",
      n.is_concentration IS TRUE AS concentration,n.scope_review IS TRUE review,n.audit_priority::float8 priority,
      (n.is_hidden IS TRUE OR (r.hide IS TRUE AND n.is_check IS NOT TRUE)) hidden,coalesce(r.details,'[]') rules,coalesce(c.refs,'[]') courses
    FROM ${schema}.requirement n JOIN ${schema}.audit_tree t USING(tree_id)
      LEFT JOIN rules r USING(path) LEFT JOIN courses c USING(path)
    WHERE n.tree_id=$1 AND t.program_id=$2 AND t.version_id=$3 ORDER BY n.path COLLATE "C"`,
    [version.treeId, program.id, version.id],
  );
  if (!rows.length || rows.length !== version.nodeCount || rows[0].path !== "0")
    throw Error("incomplete_tree");
  const nodes = projectNodes(rows, program.hold || version.state === "hold");
  if (version.manualCount) {
    const examples = await db.query<RefTree["examples"][number]>(
      `
      SELECT n.path,e.code,e.title,e.description_zh description,e.reference_url url
      FROM ${schema}.course_example e JOIN ${schema}.requirement n ON n.source_node_id=e.node_id AND n.tree_id=$1
      WHERE e.program_id=$2 AND e.version_id=$3 AND e.eligible_for_inference IS FALSE
      ORDER BY n.path,e.example_order`,
      [version.treeId, program.id, version.id],
    );
    base.examples = examples.rows.map((e) => ({
      ...e,
      url: safeSource(e.url),
    }));
  }
  return { ...base, nodes, omitted: rows.length - nodes.length };
}
