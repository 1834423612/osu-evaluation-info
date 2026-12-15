import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { referenceEdition } from "../../src/lib/planning/reference-model.ts";
import {
  applicableSample,
  sequenceHints,
} from "../../src/lib/planning/public-samples.ts";
import {
  loadSample,
  loadExampleIndex,
} from "../../src/lib/planning/reference-samples.ts";

const semester = {
  id: "a".repeat(24),
  title: "Example",
  type: "four_year_example",
  year: null,
  version: null,
  publication: "published_example",
  review: "layout_extracted",
  programIds: [918],
  usage: ["verify_before_advice"],
  candidate: true,
  semesters: 1,
  periods: 1,
  verifiedVersion: null,
};
const quarter = {
  ...semester,
  type: "four_year_quarters",
  publication: "archived_quarter_example",
  usage: ["exclude_quarter"],
  candidate: false,
  semesters: 0,
};
const tree = {
  edition: referenceEdition,
  program: { id: 918 },
  version: { id: 30392 },
};
function ref(code) {
  return {
    code,
    printed: code,
    status: "as_printed_number_only",
    relation: "example_placement",
    versionId: null,
    route: null,
  };
}

test("an old proposal, quarter calendar or stale course code cannot supply semester timing", () => {
  for (const changes of [
    { publication: "revision_proposal_example" },
    { geSystem: "GEL" },
    { geSystem: "GEC" },
    { geSystem: "mixed_legacy" },
    { title: "Proposed new curriculum" },
    { version: "2011 CAA conversion" },
    { review: "proposal_excluded" },
    { type: "four_year_quarters" },
    { version: "2011 conversion file · preceding quarter curriculum" },
    { semesters: 0 },
    { usage: ["exclude_quarter"] },
  ]) {
    assert.equal(
      applicableSample({ ...semester, ...changes }, tree),
      false,
      JSON.stringify(changes),
    );
  }
  const hints = sequenceHints(
    {
      edition: referenceEdition,
      programId: 918,
      sample: semester,
      periods: [
        {
          year: 1,
          season: "Autumn",
          items: [
            {
              courses: [
                ref("ACADAFF 1201"),
                ref("BUSMGT 2321"),
                ref("MATH 1151"),
              ],
            },
          ],
        },
      ],
    },
    tree,
  );
  assert.deepEqual([...hints.keys()], ["MATH 1151"]);
});

test("the example index preserves the GE system and excludes legacy schedules from published candidates", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE SCHEMA osu_planning_reference_20261212;
    SET search_path=osu_planning_reference_20261212,pg_catalog;
    CREATE TABLE source_document AS SELECT 'example'::text document_id, 'https://osu.edu/'::text source_url, now() checked_at;
    CREATE TABLE study_plan AS SELECT n::text plan_id, 'example'::text document_id,
      'Sample'::text plan_title,NULL::text specialization,NULL::text campus,
      NULL::text academic_year,NULL::text plan_version,'four_year_example'::text plan_type,
      'published_example'::text publication_status,'layout_extracted'::text review_state,
      8 semester_count,8 period_count,NULL::int verified_audit_version,
      CASE n WHEN 1 THEN 'GEL' WHEN 2 THEN 'GEN' END ge_system
      FROM generate_series(1,733) n;
    CREATE VIEW plan_program AS SELECT plan_id,918 program_id FROM study_plan;
    CREATE VIEW advisory_schedule AS SELECT plan_id,'verify_before_advice'::text usage_class FROM study_plan;
  `);
  const { samples } = await loadExampleIndex(db);
  const old = samples.find((s) => s.id === "1");
  assert.equal(old.candidate, false);
  assert.equal(old.geSystem, "GEL");
  assert.equal(samples.find((s) => s.id === "2").candidate, true);
  assert.equal(samples.find((s) => s.id === "3").candidate, true);
});

test("quarter and subject changes retain evidence separately from placements and only show exact active catalog numbers", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE SCHEMA osu_planning_reference_20261212;
    SET search_path = osu_planning_reference_20261212,pg_catalog;
    CREATE TABLE study_period AS SELECT '${semester.id}'::text plan_id,1 term_order,
      'Autumn'::text label,1 year_index,'Autumn'::text season,'{"calendar":"quarter"}'::jsonb metadata;
    CREATE TABLE plan_item AS SELECT plan_id,term_order,n::int item_order,wording,'course'::text item_type,'p16'::text locator
      FROM study_period CROSS JOIN unnest(ARRAY['ACCTMIS 211','CSE 670','Math 130/150*','GEC/ENGLISH 110.01','STAT 133','BUSMGT 330',
      'H&CS 250 Intro to PGM','BUS MGT 430 (Minor)','BUSMGT 499','ECON 5XX','CSE 390X','MATH 1151','ACCTMIS 211.XX']) WITH ORDINALITY a(wording,n);
    CREATE TABLE resolved_plan_courses(plan_id text,program_id bigint,term_order int,item_order int,
      source_code text,catalog_lookup_key text,number_status text,relationship text,version_id int,route_key text);
    CREATE TABLE conversion_reference AS SELECT jsonb_build_object('subject',sub,'number',num) quarter_reference,
      semester_code,relationship,pdf_page,''::text condition_note FROM (VALUES
        ('AcctMIS','211','ACCTMIS 2200','listed',3),
        ('CSE','670','CSE 3241','listed',102),('CSE','670','CSE 5241','qualified',103),
        ('Math','130','MATH 1130','qualified',266),('Math','150','MATH 1148','qualified',266),
        ('English','110.01','ENGLISH 1110.01','qualified',151),('English','110','ENGLISH 1110','listed',151),
        ('Stat','133','STAT 1430','listed',380),('BusMgt','330','BUSMGT 2320','listed',64),
        ('HCS','250','HCS 2250','listed',202),('BusMgt','430','BUSMGT 3130','listed',64),
        ('BusAdm','499','BUSMHR 2292','listed',65),('CSE','390','CSE 3900','listed',102)
      ) v(sub,num,semester_code,relationship,pdf_page);
    CREATE SCHEMA osu_catalog;
    CREATE TABLE osu_catalog.snapshot_versions AS SELECT 'ready'::text run_id,now() published_at;
    CREATE TABLE osu_catalog.sync_runs AS SELECT 'ready'::text id,now() completed_at,'complete'::text status,
      100 expected_sections,100 fetched_hits,'["1272"]'::jsonb terms;
    CREATE TABLE osu_catalog.course_snapshots AS SELECT split_part(code,' ',1) subject, split_part(code,' ',2) catalog_number,
      code course_id,'1272'::text term_code,'COL'::text campus_code,
      CASE WHEN code='CSE 5241' THEN 'old' ELSE 'ready' END last_seen_run,
      jsonb_build_object('academicCareer','Undergraduate','effectiveStatus',CASE WHEN code='MATH 1148' THEN 'I' ELSE 'A' END) data
      FROM unnest(ARRAY['ACCTMIS 2200','CSE 3241','CSE 5241','MATH 1130','MATH 1148','ENGLISH 1110.01',
      'STAT 1430.01','BUSOBA 2320','BUSOBA 2321','BUSOBA 3130','HCS 2250','GENED 1201','GENED 4001']) code;
  `);
  const read = async (sample) =>
    (await loadSample(db, sample, 918)).periods[0].items;
  const items = await read(quarter);
  assert.ok(items.every((i) => !i.courses.length));
  assert.equal(items[0].label, "ACCTMIS 211");
  assert.equal(items[0].locator, "p16");
  assert.equal(items[0].numbers?.[0].matches[0].catalog, "ACCTMIS 2200");
  assert.deepEqual(
    items[1].numbers[0].matches.map((m) => [
      m.semester,
      m.catalog,
      m.page,
      m.conditional,
    ]),
    [
      ["CSE 3241", "CSE 3241", 102, false],
      ["CSE 5241", null, 103, true],
    ],
  );
  assert.deepEqual(
    items[2].numbers.map((n) => [n.printed, n.matches[0].catalog]),
    [
      ["MATH 130", "MATH 1130"],
      ["MATH 150", null],
    ],
  );
  assert.deepEqual(
    items[3].numbers[0].matches.map((m) => m.catalog),
    ["ENGLISH 1110.01"],
  );
  assert.equal(items[4].numbers[0].matches[0].catalog, null);
  assert.equal(items[5].numbers[0].matches[0].catalog, "BUSOBA 2320");
  assert.equal(items[6].numbers?.[0].matches[0].catalog, "HCS 2250");
  assert.equal(items[7].numbers?.[0].matches[0].catalog, "BUSOBA 3130");
  assert.ok(items.slice(8).every((i) => !i.numbers?.length));
  await db.exec(`
    UPDATE study_period SET metadata='{"calendar":"semester"}';
    UPDATE plan_item SET wording=CASE item_order WHEN 1 THEN 'AcadAff 1201' WHEN 2 THEN 'ACADAFF 4001'
      WHEN 3 THEN 'BUSMGT 2321' WHEN 4 THEN 'ACADAFF 1201.01' ELSE wording END;
    INSERT INTO resolved_plan_courses SELECT plan_id,918,term_order,item_order,upper(wording),NULL,
      'not_in_observed_terms','example_placement',NULL,NULL FROM plan_item WHERE item_order <= 4;
  `);
  const modern = await read(semester);
  assert.deepEqual(
    modern.slice(0, 3).map((i) => i.numbers[0].matches[0].catalog),
    ["GENED 1201", "GENED 4001", "BUSOBA 2321"],
  );
  assert.ok(modern.every((i) => i.courses.every((c) => c.code === null)));
  assert.ok(modern.slice(3).every((i) => !i.numbers?.length));
  await db.exec(`
    INSERT INTO osu_catalog.course_snapshots SELECT subject,catalog_number,'ambiguous',term_code,campus_code,last_seen_run,data
    FROM osu_catalog.course_snapshots WHERE subject='GENED' AND catalog_number='1201';
  `);
  assert.equal((await read(semester))[0].numbers[0].matches[0].catalog, null);
  await db.exec("UPDATE osu_catalog.sync_runs SET fetched_hits=99");
  assert.ok(
    (await read(semester)).every(
      (i) => !i.numbers?.some((n) => n.matches.some((m) => m.catalog)),
    ),
  );
  await db.exec("DROP SCHEMA osu_catalog CASCADE");
  assert.equal((await read(semester))[0].label, "AcadAff 1201");
  await db.exec("UPDATE study_period SET term_order=2");
  assert.deepEqual(await read(quarter), []);
});
