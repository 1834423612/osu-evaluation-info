import { readFile } from "node:fs/promises";
import { rmpAdminSQL } from "../../src/lib/rmp/admin-namespace.ts";
import { currentRmpAdminRows } from "../../src/lib/rmp/admin-batch.ts";
import { buildPublicAssistanceGroup } from "../../src/lib/rmp/assistance-evidence.ts";
import {
  createAssistanceJob,
  submitAssistanceProposal,
} from "../../src/lib/rmp/assistance-store.ts";
import { lookupOfficialCourseMetadata } from "../../src/lib/rmp/official-courses.ts";
import { DEFAULT_ACADEMIC_GLOSSARY } from "../../src/lib/translation/glossary.ts";
import { validateSandbox, sampleId } from "./environment.mjs";

const localAdmin = { NODE_ENV: "development", RMP_ADMIN_SCHEMA: "osu_rmp_dev" };

// Only the isolated database initializer supplies this client. Read the seeded
// meetings directly so a section's enrollment, instructor and reviews agree.
export async function seed(db) {
  validateSandbox(process.env);
  for (const schema of [
    "evaluations",
    "ssle-release",
    "people-directory",
    "people-directory-evidence",
    "rmp",
    "rmp-collector",
    "rmp-app",
    "rmp-library",
    "rmp-course-matching",
    "rmp-identity-research",
    "rmp-admin",
    "rmp-assistance",
    "translation",
    "translation-state",
    "translation-glossary",
  ]) {
    const sql = await readFile(
      new URL(`../../db/schemas/${schema}.sql`, import.meta.url),
      "utf8",
    );
    await db.query(rmpAdminSQL(sql, localAdmin));
  }
  await seedEvaluations(db);
  await seedDirectory(db);
  await seedRmp(db);
  await seedReviewQueue(db);
  await seedTranslation(db);
}

async function seedEvaluations(db) {
  // Mirror one autumn offering in older terms to cover both the SEI and
  // SSLE instruments without inventing evaluations for the upcoming term.
  await db.query(`
    INSERT INTO osu_eval.term(label,season,calendar_year,sort_key,osu_term_code) VALUES
      ('AU 24','AU',2024,20243,'1248'),('SP 25','SP',2025,20251,'1252'),
      ('AU 25','AU',2025,20253,'1258'),('SP 26','SP',2026,20261,'1262'),
      ('SU 26','SU',2026,20262,'1264'),('AU 26','AU',2026,20263,'1268');
    CREATE TEMP TABLE demo_teaching AS
    WITH latest AS (
      SELECT DISTINCT ON (s.term_code,s.class_number) s.term_code,s.class_number,s.subject,s.catalog_number,
        upper(s.campus_code) AS campus,c.title,s.data,c.data->>'subjectDesc' department,c.data->>'academicGroup' college
      FROM osu_catalog.section_snapshots s
      JOIN osu_catalog.course_snapshots c USING(last_seen_run,term_code,course_id,campus_code,offering_number)
      ORDER BY s.term_code,s.class_number,s.fetched_at DESC
    )
    SELECT DISTINCT t.id AS term_id,t.sort_key,l.class_number,l.campus,l.subject,l.catalog_number,l.title,
      lower(split_part(teacher->>'email','@',1)) AS username,
      teacher->>'displayName' AS display_name,
      l.department,l.college,l.data->>'instructionMode' AS delivery
    FROM latest l
    JOIN osu_eval.term t ON l.term_code=CASE WHEN t.calendar_year<2026 THEN '1268' ELSE t.osu_term_code END
    CROSS JOIN LATERAL jsonb_array_elements(l.data->'meetings') AS meeting
    CROSS JOIN LATERAL jsonb_array_elements(meeting->'instructors') AS teacher
    WHERE split_part(teacher->>'email','@',1) ~ '^[a-z][a-z0-9_-]*[.][0-9]+$'
      AND teacher->>'displayName' IS NOT NULL;

    INSERT INTO osu_eval.source_dataset(source_code,name,provider)
      VALUES ('course_demo','Development instructor evaluations','Synthetic data');
    INSERT INTO osu_eval.ingest_run(source_dataset_id,file_name,file_sha256,status,rows_read,rows_loaded,completed_at)
      SELECT id,'demo.jsonl',encode(sha256('demo'::bytea),'hex'),'completed',
        (SELECT count(*) FROM demo_teaching),(SELECT count(*) FROM demo_teaching),now()
      FROM osu_eval.source_dataset;
    INSERT INTO osu_eval.subject(code,display_name)
      SELECT DISTINCT subject,department FROM demo_teaching ORDER BY subject;
    INSERT INTO osu_eval.course(subject_id,catalog,catalog_raw,course_key)
      SELECT DISTINCT s.id,catalog_number,catalog_number,subject||'|'||catalog_number
      FROM demo_teaching JOIN osu_eval.subject s ON s.code=subject ORDER BY s.id,catalog_number;
    INSERT INTO osu_eval.instructor(name_dot_number,current_first_name,current_last_name,current_name_sort_key,
        first_seen_run_id,last_seen_run_id)
      SELECT DISTINCT ON (username) username,split_part(display_name,' ',1),
        substr(display_name,strpos(display_name,' ')+1),sort_key,r.id,r.id
      FROM demo_teaching CROSS JOIN osu_eval.ingest_run r ORDER BY username,sort_key DESC;
    INSERT INTO osu_eval.instructor_name_observation
      SELECT DISTINCT i.id,term_id,current_first_name,current_last_name,first_seen_run_id,last_seen_run_id
      FROM demo_teaching d JOIN osu_eval.instructor i ON i.name_dot_number=d.username;
    INSERT INTO osu_eval.section(term_id,class_number,course_id,class_title,college,department,delivery_mode,
        campus_code,class_size_category,first_seen_run_id,last_seen_run_id)
      SELECT DISTINCT d.term_id,d.class_number,c.id,d.title,
        d.college,d.department,d.delivery,
        d.campus, CASE WHEN d.campus='MNS' THEN 'S' WHEN d.subject='PSYCH' THEN 'L' ELSE 'M' END,r.id,r.id
      FROM demo_teaching d JOIN osu_eval.course c ON c.course_key=d.subject||'|'||d.catalog_number
      CROSS JOIN osu_eval.ingest_run r ORDER BY d.term_id,d.class_number;
    INSERT INTO osu_eval.evaluation(section_id,instructor_id,instrument,metric_kind,n_responses,rating,
        standard_deviation,invited_count,response_ratio,source_row_hash,first_seen_run_id,last_seen_run_id)
      SELECT s.id,i.id,CASE WHEN d.sort_key<20253 THEN 'SEI' ELSE 'SSLE' END,
        CASE WHEN d.sort_key<20253 THEN 'sei_overall_item_10' ELSE 'ssle_mean_all_items' END,
        n, 3.2+((s.id+i.id*3)%18)/10.0,0.42+(s.id%10)/20.0,invited,round(n*100.0/invited,2),
        encode(sha256(convert_to(concat_ws(':',d.sort_key,d.class_number,d.username),'UTF8')),'hex'),
        i.first_seen_run_id,i.last_seen_run_id
      FROM demo_teaching d JOIN osu_eval.section s USING(term_id,class_number)
      JOIN osu_eval.instructor i ON i.name_dot_number=d.username
      CROSS JOIN LATERAL (SELECT CASE s.class_size_category WHEN 'L' THEN 120 WHEN 'M' THEN 42 ELSE 18 END invited) a
      CROSS JOIN LATERAL (SELECT (invited*(39+(s.id*11)%53)/100)::integer n) b;
    INSERT INTO osu_eval.evaluation_source_state(evaluation_id,source_dataset_id,first_seen_run_id,last_seen_run_id,last_row_hash)
      SELECT e.id,r.source_dataset_id,e.first_seen_run_id,e.last_seen_run_id,e.source_row_hash
      FROM osu_eval.evaluation e JOIN osu_eval.ingest_run r ON e.first_seen_run_id=r.id;
    REFRESH MATERIALIZED VIEW osu_eval.mv_instructor_summary;
    REFRESH MATERIALIZED VIEW osu_eval.mv_instructor_course_summary;
    DROP TABLE demo_teaching;
  `);
}

async function seedDirectory(db) {
  await db.query(`
    INSERT INTO osu_directory.person_cache(name_dot_number,display_name,roles,appointments,source,cache_version,verified_at)
      SELECT DISTINCT ON (name_dot_number) name_dot_number,current_first_name||' '||current_last_name,
        CASE WHEN name_dot_number='stonebranch.104' THEN '["lecturer"]' ELSE '["professor","faculty"]' END::jsonb,
        jsonb_build_array(jsonb_build_object('title',CASE WHEN name_dot_number='stonebranch.104' THEN 'Lecturer'
          ELSE 'Associate Professor' END,'organization',department)), 'osu-search',3,now()
      FROM osu_eval.v_evaluation_detail ORDER BY name_dot_number,term_sort_key DESC,class_number;
    INSERT INTO osu_directory.person_evidence(evidence_key,name_dot_number,display_name,source_kind,
        source_ref,observed_on,term,title,organization,campus_code,course_key,verified_on)
      SELECT e.source_row_hash,d.name_dot_number,d.current_first_name||' '||d.current_last_name,
        'official_teaching','demo:'||d.term||':'||d.class_number,
        make_date(t.calendar_year,CASE t.season WHEN 'AU' THEN 10 WHEN 'SU' THEN 7 ELSE 3 END,15),
        d.term,d.class_title,d.department,d.campus_code,d.subject||d.catalog,CURRENT_DATE
      FROM osu_eval.v_evaluation_detail d JOIN osu_eval.evaluation e ON d.evaluation_id=e.id
      JOIN osu_eval.term t ON d.term=t.label;
  `);
}

// Keep these primary IDs stable for favorites and the community fixture.
// Mansfield has its own profile for the same instructor, plus a Columbus
// profile without a verified directory match for course-history comparisons.
const profiles = [
  [
    123,
    "Alex",
    "Riverstone",
    "riverstone.101",
    "Mathematics",
    "COL",
    "MATH 1151",
    "MATH 1152",
    "The derivative workshops helped me understand why the chain rule works. Bring a graphing notebook.",
  ],
  [
    124,
    "Jamie",
    "Oakvale",
    "oakvale.102",
    "Computer Science",
    "COL",
    "CSE 2221",
    "CSE 2231",
    "Writing unit tests before the component labs made debugging much easier. Start the projects early.",
  ],
  [
    125,
    "Morgan",
    "Brookfield",
    "brookfield.103",
    "Psychology",
    "COL",
    "PSYCH 1100",
    "PSYCH 2300",
    "We explored memory through short experiments. Check the participation deadlines every week.",
  ],
  [
    126,
    "Taylor",
    "Stonebranch",
    "stonebranch.104",
    "Mathematics",
    "COL",
    "MATH 1151",
    "CSE 2221",
    "Lots of examples in recitation, but the midterm needed more practice than the homework.",
  ],
  [
    127,
    "Morgan",
    "Brookfield",
    "brookfield.103",
    "Psychology",
    "MNS",
    "PSYCH 1100",
    "PSYCH 2300",
    "The smaller Mansfield section made it easy to ask questions after class. The research journal was useful.",
  ],
  [
    128,
    "Jordan",
    "Cloudbridge",
    null,
    "Mathematics",
    "COL",
    "MATH 1151",
    "MATH 1172",
    "The practice sets were a good guide to the final. Reading the notes before lecture helped.",
  ],
  [
    129,
    "Jamie",
    "Oakvale",
    "oakvale.102",
    "Business Analytics",
    "MNS",
    "BUSOBA 2320",
    "STAT 3470",
    "The weekly data lab in Mansfield taught us to explain regression results to a client.",
  ],
];

async function seedRmp(db) {
  const run = (
    await db.query(`
    INSERT INTO osu_rmp.collection_run(status,metadata,completed_at)
    VALUES ('completed','{"synthetic":true}',now()) RETURNING id
  `)
  ).rows[0].id;
  await db.query(`
    INSERT INTO osu_rmp.school(legacy_id,graphql_id,campus_code,name,city,state) VALUES
      (1,'demo:col','COL','Ohio State University · Columbus','Columbus','OH'),
      (2,'demo:mns','MNS','Ohio State University · Mansfield','Mansfield','OH');
    INSERT INTO osu_rmp.instructor_identity(name_dot_number,display_name,osu_email,official_instructor_id,departments)
      SELECT name_dot_number,current_first_name||' '||current_last_name,
        name_dot_number||'@osu.edu',instructor_id,jsonb_agg(DISTINCT department)
      FROM osu_eval.v_evaluation_detail GROUP BY name_dot_number,current_first_name,current_last_name,instructor_id;
    INSERT INTO osu_rmp.instructor_course(name_dot_number,source,source_record_key,campus_code,course_key,subject,catalog_number,latest_term)
      SELECT name_dot_number,'official_evaluation',evaluation_id::text,campus_code,subject||catalog,subject,catalog,term
      FROM osu_eval.v_evaluation_detail;
  `);
  for (const [
    id,
    first,
    last,
    user,
    department,
    campus,
    course,
    related,
    comment,
  ] of profiles) {
    await db.query(
      `INSERT INTO osu_rmp.professor
      (legacy_id,graphql_id,first_name,last_name,department,course_codes,last_seen_run_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        id,
        `demo:${id}`,
        first,
        last,
        department,
        JSON.stringify([course, related]),
        run,
      ],
    );
    await db.query(
      `INSERT INTO osu_rmp.professor_school(professor_id,school_id,first_seen_run_id,last_seen_run_id)
      SELECT $1,legacy_id,$2,$2 FROM osu_rmp.school WHERE campus_code=$3`,
      [id, run, campus],
    );
    if (user) {
      await db.query(
        `INSERT INTO osu_rmp.professor_identity_map(professor_id,name_dot_number,state,method,score,evidence)
        VALUES($1,$2,'accepted','evidence-v1',97,$3)`,
        [id, user, JSON.stringify({ campus_codes: [campus], synthetic: true })],
      );
    }
    const [subject, number] = course.split(" ");
    const reviews = [
      [course, comment, 5, 3, "A", "Gives good feedback", 9],
      [
        course,
        "Detailed weekly study guides and fair quizzes. The discussion sessions were optional but worth attending.",
        4,
        2,
        "A-",
        "Clear grading criteria",
        46,
      ],
      [
        course,
        "Bring questions to office hours. The work is manageable if you spread it across the week.",
        4,
        4,
        "B+",
        "Accessible outside class",
        179,
      ],
      [
        course,
        "The pace picked up after the first exam. It was hard to catch up after missing a lecture.",
        2,
        5,
        "C",
        "Lots of homework",
        398,
      ],
      [
        course,
        "The practice exam format matched the final. Feedback on late submissions took a while.",
        3,
        4,
        "B",
        "Test heavy",
        846,
      ],
      [
        related,
        "The group project was a highlight. Split the tasks early so everyone has time to review.",
        5,
        3,
        "A",
        "Group projects",
        933,
      ],
      [
        number,
        "I studied with a classmate before each midterm. The semester was demanding but rewarding.",
        4,
        3,
        "B+",
        "Get ready to read",
        268,
      ],
      [
        subject + " seminar",
        "I liked the general overview, although I wish we had more time for questions.",
        3,
        2,
        null,
        "Lecture heavy",
        1190,
      ],
    ];
    for (const [
      index,
      [label, body, rating, difficulty, grade, tag, age],
    ] of reviews.entries()) {
      const reviewId = id * 100 + index + 1;
      const quality =
        index > 0 && id % 2 === 0 ? Math.max(1, rating - 1) : rating;
      await db.query(
        `INSERT INTO osu_rmp.review(legacy_id,graphql_id,professor_id,date_text,class_name,comment,
        helpful_rating,clarity_rating,difficulty_rating,rating_tags,attendance_mandatory,would_take_again,
        grade,textbook_use,is_for_online_class,is_for_credit,thumbs_up_total,thumbs_down_total,teacher_note,last_seen_run_id)
        VALUES ($1,$2,$3,to_char(current_date-$4::int,'YYYY-MM-DD'),$5,$6,$7,$7,$8,$9,$10,$11,$12,$13,$14,true,$15,$16,
        CASE WHEN $17 THEN jsonb_build_object('comment','Thank you for the feedback. The practice sets now include worked examples.',
            'createdAt',to_char(current_date-$4::int+1,'YYYY-MM-DD')) END,$18)`,
        [
          reviewId,
          `demo:review:${reviewId}`,
          id,
          age,
          label,
          body,
          quality,
          difficulty,
          JSON.stringify([tag]),
          index % 2 ? "Y" : "N",
          quality >= 4,
          grade,
          index === 3 ? "Yes" : "No",
          index === 4,
          12 - index,
          index % 3,
          index === 1,
          run,
        ],
      );
    }
  }
  // Give every additional catalog offering its own linked review, including
  // decimal courses. Keep the original review IDs reserved for deep links.
  await db.query(`
    WITH teaching AS (
      SELECT DISTINCT i.professor_id,d.subject||' '||d.catalog AS course,d.class_title,p.last_seen_run_id
      FROM osu_eval.v_evaluation_detail d JOIN osu_rmp.professor_identity_map i USING(name_dot_number)
      JOIN osu_rmp.professor_school ps USING(professor_id)
      JOIN osu_rmp.school s ON s.legacy_id=ps.school_id AND d.campus_code=s.campus_code
      JOIN osu_rmp.professor p ON p.legacy_id=i.professor_id
      WHERE NOT EXISTS (SELECT 1 FROM osu_rmp.review r
        WHERE r.professor_id=i.professor_id AND r.class_name=d.subject||' '||d.catalog)
    ), additional AS (
      SELECT *,row_number() OVER(ORDER BY professor_id,course,class_title) AS n FROM teaching
    )
    INSERT INTO osu_rmp.review(legacy_id,graphql_id,professor_id,date_text,class_name,comment,helpful_rating,
        clarity_rating,difficulty_rating,rating_tags,would_take_again,is_for_credit,thumbs_up_total,last_seen_run_id)
      SELECT 20000+n,'demo:supplement:'||n,professor_id,to_char(current_date-90-(n*19%720)::int,'YYYY-MM-DD'),course,
        CASE n%3 WHEN 0 THEN 'Our study group for '||class_title||' met twice a week. The weekly exercises were worth the time.'
          WHEN 1 THEN 'I took '||class_title||' with a full schedule. Budget an extra afternoon for each assignment.'
          ELSE 'The sample exams for '||class_title||' were harder than the actual tests. I found the review sessions helpful.' END,
        2+(n%4),2+(n%4),1+(n%5),'["Clear grading criteria"]',n%4>=2,true,n%9,last_seen_run_id
      FROM additional;
    UPDATE osu_rmp.professor p SET avg_rating=a.quality,avg_difficulty=a.difficulty,
      num_ratings=a.total,would_take_again_percent=a.take_again,course_codes=a.courses,
      rating_tags=(SELECT jsonb_agg(jsonb_build_object('tagName',tag,'tagCount',frequency) ORDER BY frequency DESC,tag)
        FROM (SELECT rating_tags->>0 AS tag,count(*) AS frequency FROM osu_rmp.review rv
              WHERE rv.professor_id=p.legacy_id AND rv.active GROUP BY 1) tags),
      ratings_distribution=a.histogram
    FROM (SELECT professor_id,avg(helpful_rating) quality,avg(difficulty_rating) difficulty,
        count(*) total,avg(would_take_again::int)*100 take_again,
        jsonb_agg(DISTINCT class_name ORDER BY class_name) FILTER (WHERE osu_rmp.course_key(class_name) IS NOT NULL) courses,
        jsonb_build_object('r1',count(*) FILTER(WHERE helpful_rating=1),'r2',count(*) FILTER(WHERE helpful_rating=2),
          'r3',count(*) FILTER(WHERE helpful_rating=3),'r4',count(*) FILTER(WHERE helpful_rating=4),
          'r5',count(*) FILTER(WHERE helpful_rating=5)) histogram
      FROM osu_rmp.review WHERE active GROUP BY professor_id) a WHERE a.professor_id=p.legacy_id;
    INSERT INTO osu_rmp.course_identity_match(professor_id,campus_code,raw_course_token,course_key,state,reason,candidates,evidence)
      SELECT DISTINCT r.professor_id,s.campus_code,osu_rmp.review_course_token(class_name),r.course_key,
        CASE WHEN r.course_key IS NOT NULL THEN 'accepted' WHEN class_name='2221' THEN 'ambiguous' ELSE 'unresolved' END,
        CASE WHEN r.course_key IS NOT NULL THEN 'exact' WHEN class_name='2221' THEN 'ambiguous_subject'
           WHEN class_name ~ '^[0-9]+$' THEN 'missing_subject' ELSE 'invalid_course' END,
        CASE WHEN class_name='2221' THEN '["CSE2221","ECE2221"]'::jsonb WHEN r.course_key IS NOT NULL THEN jsonb_build_array(r.course_key)
           ELSE '[]'::jsonb END,'{"synthetic":true}'::jsonb
      FROM osu_rmp.review_query r JOIN osu_rmp.professor_school ps USING(professor_id)
      JOIN osu_rmp.school s ON ps.school_id=s.legacy_id;
    INSERT INTO osu_rmp_dev.course_decision(professor_id,campus_code,raw_course_token,action,course_key,reason,decided_by)
      VALUES (123,'COL','1151','bind','MATH1151','Course number matches this instructor’s calculus section.','demo:admin'),
        (125,'COL','PSYCHSEMINAR','reject',NULL,'This general event has no official course number.','demo:admin');
  `);
}

// Generate evidence with the real snapshot fingerprints, so the operator can
// exercise approval, rejection and stale decisions. No live grant is issued.
async function seedReviewQueue(db) {
  const query = db.query.bind(db);
  const rows = await currentRmpAdminRows(
    query,
    [
      { professorId: "124", campus: "COL", token: "2221" },
      { professorId: "125", campus: "COL", token: "1100" },
    ],
    localAdmin,
  );
  const groups = [];
  for (const row of rows) {
    const reviews = (
      await db.query(
        `SELECT legacy_id::text id,class_name course,comment,date_text AS date
       FROM osu_rmp.review WHERE professor_id=$1 AND class_name=$2 AND active`,
        [row.professorId, row.token],
      )
    ).rows;
    const teaching = (
      await db.query(
        `SELECT DISTINCT ON (course_key) source,course_key,latest_term,campus_code
       FROM osu_rmp.instructor_course
       WHERE name_dot_number=$1 AND campus_code=$2 AND active
       ORDER BY course_key,last_seen_at DESC`,
        [row.username, row.campus],
      )
    ).rows;
    const candidates = await lookupOfficialCourseMetadata(
      query,
      teaching.map((t) => ({ campus: row.campus, key: t.course_key })),
    );
    groups.push(
      buildPublicAssistanceGroup(row, { reviews, teaching }, candidates),
    );
  }
  const job = await createAssistanceJob(
    query,
    { groups, remote: false, minutes: 240 },
    { actor: "demo:admin", userId: sampleId("alex") },
    localAdmin,
  );
  await submitAssistanceProposal(
    query,
    job.id,
    {
      schemaVersion: 1,
      jobId: job.id,
      snapshotFingerprint: job.snapshotFingerprint,
      sourceLabel: "Local course mapping exercise",
      items: groups.map((group) => ({
        professorId: group.professorId,
        campus: group.campus,
        token: group.token,
        recordFingerprint: group.recordFingerprint,
        expectedVersion: group.decisionVersion,
        action: "bind",
        courseKey: group.token === "2221" ? "CSE2221" : "PSYCH1100",
        confidence: 0.83,
        evidenceUrls: [],
        reason:
          "The instructor taught this course number on the same campus. Verify the subject before approving.",
      })),
    },
    "human-import",
    localAdmin,
  );
}

async function seedTranslation(db) {
  await db.query(
    `UPDATE osu_translation.academic_glossary SET entries=$1, revision=1 WHERE id='university'`,
    [JSON.stringify(DEFAULT_ACADEMIC_GLOSSARY.entries)],
  );
  await db.query(`
    INSERT INTO osu_translation.usage_daily
      (day,provider,source,target,outcome,requests,input_characters,total_duration_ms,max_duration_ms)
      VALUES (CURRENT_DATE,'gtx','browser_reported','zh-CN','success',8,1800,2100,590),
        (CURRENT_DATE,'gateway','application','en','cache',2,410,41,25),
        (CURRENT_DATE-1,'ollama','server','zh-CN','timeout',1,320,5000,5000),
        (CURRENT_DATE-2,'bilibili-9b','server','zh-CN','success',11,2100,7100,1270);
    INSERT INTO osu_translation.daily_usage
      SELECT day,provider,target,outcome,requests,input_characters,total_duration_ms,max_duration_ms
      FROM osu_translation.usage_daily;
  `);
}
