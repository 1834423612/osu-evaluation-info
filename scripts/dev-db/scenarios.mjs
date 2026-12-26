// Jordan's alternative starts at enrollment. The synthetic curriculum uses
// the precalculus sequence, while the archive has a business-calculus path.
export function mansfieldScenario(archive) {
  return {
    id: "mansfield",
    title: "Mansfield · AU26 → SP27",
    semesters: [
      {
        term: "Autumn2026",
        code: "1268",
        completed: true,
        labels: [
          "EXP 1100.01",
          "GENED 1201",
          archive ? "MATH 1131" : "MATH 1150",
          "ENGLISH 1110.01",
          "ECON 2001.01",
          "ART 2100",
        ],
      },
      {
        term: "Spring2027",
        code: "1272",
        completed: false,
        labels: ["ECON 2002.01", "CIVICLL 2120"],
      },
    ],
  };
}

// The no-dump planning browser suite uses the seeded public tree with an
// anonymous local plan. It exercises a missing catalog and both search limits.
export const studyReviewScenario = {
  code: "DEV-INFO",
  program: 990001,
  version: 991001,
};

// Keep exact route names. A new endpoint needs a scenario, even when its
// parent already has data. Mutations run against the same seeded entities.
export const scenarios = [
  {
    seed: "accounts",
    routes:
      "account/access account/development/remote account/development account/devices account/institution account/password account/status admin/users auth/[...all] user-data/session",
    minimum: {
      "osu_identity_dev.user": 4,
      "osu_identity_dev.account_role": 1,
      "osu_identity_dev.institutional_email": 3,
      "osu_identity_dev.public_profile": 2,
    },
  },
  {
    seed: "catalog",
    routes:
      "catalog/availability catalog/changes catalog/course catalog/facets catalog catalog/search catalog/search/suggestions catalog/subjects course-conversions planning/export-titles syllabus/assets syllabus/revisions syllabus",
    minimum: {
      "osu_catalog.snapshot_versions": 6,
      "osu_catalog.search_artifacts": 4,
      "osu_catalog.course_snapshot_rows": 100,
      "osu_catalog.course_changes": 4,
      "osu_catalog.dev_availability": 100,
      "osu_syllabus.entries": 100,
      "osu_syllabus.document_versions": 150,
    },
  },
  {
    seed: "ratings",
    routes:
      "admin/rmp/assistance/access/[id]/publish admin/rmp/assistance/access/[id] admin/rmp/assistance/access/[id]/sources admin/rmp/assistance/access admin/rmp/assistance/job/[jobId] admin/rmp/assistance/job/[jobId]/sources admin/rmp/assistance admin/rmp/batch admin/rmp evaluations instructors/photo people/evidence people/lookup rmp/course/leads rmp/course/reviews rmp/course rmp/professors/[id] rmp/professors/names rmp/professors rmp/summaries translate/glossary translate translate/usage",
    minimum: {
      "osu_eval.evaluation": 200,
      "osu_directory.person_cache": 4,
      "osu_rmp.professor": 6,
      "osu_rmp.review": 72,
      "osu_rmp_dev.course_decision_audit": 2,
      "osu_translation.usage_daily": 4,
    },
  },
  {
    seed: "student",
    routes:
      "admin/analytics/contexts admin/analytics admin/diagnostics/detail admin/diagnostics calendar/academic calendar/feed.ics calendar/feed calendar/import calendar/links calendar/public diagnostics/cache diagnostics/context diagnostics/report page-links/[id] page-links planning/backup planning/curricula planning/education planning/reference planning/knowledge planning/shares/read planning/shares planning/templates popular share-actions shares/[id]/events shares/[id] shares/read shares/resolve shares ssle/roster sync telemetry transfers/[id] transfers/request transfers",
    minimum: {
      "osu_identity_dev.calendar_link": 6,
      "osu_identity_dev.sync_item": 60,
      "osu_identity_dev.planning_backup": 3,
      "osu_identity_dev.planning_share": 3,
      "osu_identity_dev.shared_collection": 6,
      "osu_identity_dev.transfer": 3,
      "osu_identity_dev.page_link": 6,
      "osu_planning_dev.ssle_roster_publication": 3,
      "osu_planning_dev.academic_calendar": 6,
      "osu_planning_reference_20261212.program": 2,
      "osu_planning_reference_20261212.version_coverage": 3,
      "osu_planning_reference_20261212.study_plan": 2,
      "osu_planning_reference_20261212.course_offering": 20,
      "osu_planning_reference_20261212.education_group": 3,
      "osu_analytics_dev.visitor_context": 3,
      "osu_diagnostics_dev.diagnostic_report": 3,
    },
  },
  {
    seed: "pathways",
    routes: "pathways pathways/options",
    minimum: {
      "osu_planning_dev.pathway_current": 1,
      "osu_planning_dev.pathway_program": 30,
      "osu_planning_dev.pathway_course": 635,
      "osu_planning_dev.pathway_substitution": 1,
    },
  },
  {
    seed: "lists",
    routes: "lists",
    minimum: {
      "osu_identity_dev.course_list": 40,
      "osu_identity_dev.list_revision": 55,
      "osu_identity_dev.list_trash": 3,
      "osu_identity_dev.list_entry": 116,
      "osu_identity_dev.list_follow": 27,
    },
  },
  {
    seed: "history",
    routes: "catalog/history admin/history",
    minimum: { "osu_history_dev.publication": 1 },
  },
  {
    seed: "discussions",
    routes: "community admin/community feedback admin/feedback",
    minimum: {
      "osu_community_dev.community_comment": 38,
      "osu_community_dev.community_vote": 299,
      "osu_community_dev.community_moderation": 1,
      "osu_diagnostics_dev.diagnostic_feedback": 7,
    },
  },
];
export const statelessRoutes = ["build-info", "debug/session"];
export async function verifyScenario(db, minimum) {
  for (const [relation, count] of Object.entries(minimum)) {
    if (!/^[a-z_][a-z_0-9]*\.[a-z_][a-z_0-9]*$/.test(relation))
      throw Error("Invalid fixture table");
    const [schema, table] = relation.split(".");
    const result = await db.query(
      'SELECT count(*) AS n FROM "' + schema + '"."' + table + '"',
    );
    if (Number(result.rows[0].n) < count)
      throw Error("Not enough sample rows in " + relation);
  }
}
