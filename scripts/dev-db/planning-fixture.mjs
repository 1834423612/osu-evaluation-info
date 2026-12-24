import { validateSandbox } from "./environment.mjs";

// Intentionally small relational fixture. Exercise the same projections, exact
// identity joins and solver as a restored reference, never a mock API response.
export async function seedDemoReference(db) {
  validateSandbox(process.env);
  if (process.env.WAHO_DEV_REFERENCE_MODE === "archive") return;
  if (process.env.WAHO_DEV_REFERENCE_MODE !== "synthetic")
    throw Error("Missing sandbox mode");
  await db.query("BEGIN");
  try {
    await db.query(`
CREATE SCHEMA osu_planning_reference_20261212;
SET LOCAL search_path = osu_planning_reference_20261212,pg_catalog;
CREATE TABLE edition AS SELECT 'waho-dev-synthetic'::text id, now() assembled_at;
CREATE TABLE program_type AS SELECT 1 type_id, 'major'::text name,'开发样例 · 主修'::text category_zh;
CREATE TABLE program AS
  SELECT *,title AS full_name,'DEV · Sample college'::text school,'BS'::text degree,'UGRD'::text career,
    1 type_id, null::text page_url,false is_archived
  FROM (VALUES (990001,'DEV-INFO','DEV · Information Systems'),(990002,'DEV-CSE','DEV · Computer Science')) p(program_id,code,title);
CREATE TABLE program_campus AS SELECT program_id,campus_code FROM program
 CROSS JOIN unnest(ARRAY['COL','LMA','MNS','MRN','NWK','WST']) campus(campus_code);
CREATE TABLE schedule_availability AS SELECT program_id,false program_hold,1 linked_examples,1 four_year_examples FROM program;
CREATE TABLE admission_evidence(program_id int,event_kind text,effective_label text,source_label text,applies_to text,decision_date date,source_url text,event_id int);
CREATE TABLE audit_tree AS SELECT *,version_id::text||'.'||left(md5(version_id::text),20) tree_id
  FROM (VALUES (990001,991001,'AU2026'),(990001,991000,'AU2025'),(990002,992001,'AU2026')) t(program_id,version_id,label);
CREATE TABLE paths AS
SELECT tree_id,version_id,'0.'||lpad(n::text,6,'0') AS path,n,choices
FROM audit_tree CROSS JOIN LATERAL unnest(
 CASE version_id
 WHEN 991001 THEN ARRAY['ENGLISH 1110.01','ACCTMIS 2200','ECON 2001.01','BUSOBA 2320','CSE 1223','CSE 2221','CSE 2231','MATH 1150','MATH 1151','STAT 3470|MATH 1152']
 WHEN 991000 THEN ARRAY['ENGLISH 1110.01','ACCTMIS 2200','ECON 2001.01','MATH 1150','MATH 1151','STAT 3470','PSYCH 1100']
 ELSE ARRAY['ENGLISH 1110.01','CSE 1223','CSE 2221','CSE 2231','CSE 2321','CSE 2421','MATH 1150','MATH 1151','MATH 1152|MATH 1172','STAT 3470'] END
) WITH ORDINALITY AS v(choices,n);
CREATE TABLE requirement AS
SELECT tree_id,path,'0'::text parent_path,n::int display_order,replace(choices,'|',' / ') AS title,
  'requirement'::text node_kind,false is_check,false is_concentration,false scope_review,n::int audit_priority,false is_hidden FROM paths
UNION ALL SELECT tree_id,'0',null,0,'DEV · Core and electives · '||label,'requirement',false,false,false,0,false FROM audit_tree;
CREATE TABLE version_coverage AS
SELECT t.*,label term_hint,make_date(right(label,4)::int,8,1) published_at,now() observed_at,
 count(*)::int node_count,count(*)::int rule_count,'tree_observed'::text reference_state,0 manual_count,0 variable_count
FROM audit_tree t JOIN requirement USING(tree_id) GROUP BY t.tree_id,t.program_id,t.version_id,t.label;
CREATE TABLE constraint_rule AS
SELECT tree_id,path,1 rule_no,CASE WHEN path='0' THEN 'anyxof' WHEN title LIKE '% / %' THEN 'xfromcourseset' ELSE 'course' END kind,
 CASE WHEN path='0' THEN 'choices' ELSE 'membership' END family,
 CASE WHEN path='0' THEN 'all' ELSE 'at_least' END comparison,
 CASE WHEN path='0' THEN 'children' ELSE 'courses' END measurement,
 CASE WHEN path='0' THEN node_count-1 ELSE 1 END threshold,
 null::text min_grade,'DEV · sample requirement'::text wording,'observed'::text review_status,
 false AS manual_pool,false AS variable_condition,false AS is_hidden
FROM requirement JOIN version_coverage USING(tree_id);
CREATE TABLE rule_course AS
SELECT tree_id,path,1 rule_no,'explicit_option'::text role,false excluded,'catalog_exact'::text link_status,code catalog_code,code locator
FROM paths CROSS JOIN LATERAL unnest(string_to_array(choices,'|')) code;

CREATE TABLE demo_courses AS SELECT DISTINCT s.term_code,s.campus_code,s.course_id,s.offering_number,s.data,
 s.subject||' '||s.catalog_number code,s.title,s.data->>'description' description,s.data->>'academicCareer' career,
 s.data->>'effectiveStatus' status, concat_ws(':',s.term_code,s.campus_code,s.course_id,s.offering_number) definition_id
FROM osu_catalog.term_archives a JOIN osu_catalog.course_snapshots s ON s.last_seen_run=a.run_id AND s.term_code=a.term_code
WHERE a.term_code IN ('1268','1272');
CREATE VIEW course_offering AS SELECT term_code,campus_code,course_id,offering_number,'exact_match'::text verification,definition_id FROM demo_courses;
CREATE VIEW course_definition AS SELECT code,title,description,career,status,definition_id FROM demo_courses;
CREATE TABLE course_clause AS
 SELECT definition_id,1 ordinal,'prerequisite'::text category,'Prereq: '||prior literal,'exact_expression'::text parse_status,
  jsonb_build_object('op','course','code',prior) expression
 FROM demo_courses CROSS JOIN LATERAL substring(description from 'Prereq: ([A-Z]+ [0-9]+)') prior WHERE prior IS NOT NULL;
CREATE VIEW course_mention AS SELECT definition_id,ordinal clause_no,expression->>'code' mentioned_code FROM course_clause;

CREATE TABLE source_document AS SELECT 'DEV'::text document_id,null::text source_url,now() checked_at;
CREATE TABLE study_plan AS
SELECT left(md5(p.code),24) plan_id,title||' · DEV · 4 years' plan_title,'DEV'::text document_id,
 null::text specialization,'COL'::text campus,'2026-27'::text academic_year,label plan_version,'four_year_example'::text plan_type,
 'published_example'::text publication_status,'dev_example'::text review_state,8 semester_count,8 period_count,
 version_id verified_audit_version,program_id
FROM program p JOIN audit_tree USING(program_id) WHERE label='AU2026';
CREATE VIEW plan_program AS SELECT plan_id,program_id FROM study_plan;
CREATE VIEW advisory_schedule AS SELECT plan_id,'verify_before_advice'::text usage_class FROM study_plan;
CREATE TABLE study_period AS
SELECT plan_id,n term_order,'DEV · Year '||((n+1)/2)||CASE WHEN n%2=1 THEN ' · Autumn' ELSE ' · Spring' END label,
 (n+1)/2 year_index,CASE WHEN n%2=1 THEN 'Autumn' ELSE 'Spring' END season
 FROM study_plan CROSS JOIN generate_series(1,8) n;
CREATE TABLE plan_item AS SELECT plan_id,program_id,verified_audit_version AS version_id,
 least(n,8)::int term_order,greatest(n-7,1)::int item_order,split_part(choices,'|',1) wording,
 'course'::text item_type,'DEV · sample sequence'::text locator
FROM study_plan s JOIN paths p ON p.version_id=s.verified_audit_version;
CREATE VIEW resolved_plan_courses AS SELECT *,wording source_code,wording catalog_lookup_key,
 'confirmed'::text number_status,'example_placement'::text relationship,null::text route_key FROM plan_item;

CREATE TABLE demo_tags AS SELECT DISTINCT code,a->>'name' attribute,a->>'value' attribute_value,a->>'description' attribute_label
 FROM demo_courses CROSS JOIN LATERAL jsonb_array_elements(data->'courseAttributes') a WHERE a->>'name'='GE2';
-- Keep the six printed DEV foundation categories separate from the planner's
-- course-level tags, which are scoped to each live term and campus.
CREATE VIEW catalog_attribute AS SELECT DISTINCT attribute,attribute_value,attribute_label FROM demo_tags WHERE attribute_value ~ '^F[1-6]$';
CREATE TABLE education_group AS
 SELECT 'DEV'::text document_id,scope source_scope,'AU2026'::text printed_edition,'DEV · '||scope audience,attribute_value category
 FROM catalog_attribute CROSS JOIN unnest(ARRAY['BA','BS','PPA']) scope;
CREATE VIEW education_evidence AS SELECT g.*,t.code,row_number() OVER(ORDER BY g.source_scope,t.code) AS position,1 ordinal,
 'option'::text role,null::text partner_code,null::text partner_relation,'{}'::text[] review_flags,
 '1268'::text first_course_term,null::text last_course_term,'DEV · sample list'::text locator,
 null::text qualifier,t.code printed_line,false grants_automatic_credit
 FROM education_group g JOIN demo_tags t ON t.attribute_value=g.category;
CREATE TABLE education_rule AS SELECT 'DEV'::text document_id,'GEN.foundations'::text policy_id,'UG'::text scope,
 'foundations'::text topic,'DEV · Foundations · synthetic exercise'::text label,
 'DEV'::text locator,'AU2026'::text published_for,'{"all_categories":["F1","F2","F3","F4","F5","F6"]}'::jsonb logic;
CREATE TABLE policy_evidence(document_id text,topic text,label text,locator text,scope text,value jsonb);
`);
    await db.query("COMMIT");
    console.log(
      "[dev] Synthetic DEV-INFO and DEV-CSE · sample programs, GE, courses and schedules only",
    );
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}
