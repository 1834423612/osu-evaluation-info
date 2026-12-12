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
    },
  },
  {
    seed: "catalog",
    routes:
      "catalog/availability catalog/changes catalog/course catalog/facets catalog catalog/search catalog/search/suggestions catalog/subjects course-conversions syllabus/assets syllabus/revisions syllabus",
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
      "admin/analytics/contexts admin/analytics admin/diagnostics/detail admin/diagnostics calendar/academic calendar/feed.ics calendar/feed calendar/import calendar/links calendar/public diagnostics/cache diagnostics/context diagnostics/report page-links/[id] page-links planning/backup planning/curricula planning/shares/read planning/shares planning/templates popular shares/[id]/events shares/[id] shares/read shares/resolve shares ssle/roster sync telemetry transfers/[id] transfers/request transfers",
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
      "osu_analytics_dev.visitor_context": 3,
      "osu_diagnostics_dev.diagnostic_report": 3,
    },
  },
  {
    seed: "lists",
    routes: "lists",
    minimum: {
      "osu_identity_dev.course_list": 29,
      "osu_identity_dev.list_revision": 35,
      "osu_identity_dev.list_entry": 90,
      "osu_identity_dev.list_follow": 24,
    },
  },
  {
    seed: "discussions",
    routes: "community admin/community feedback admin/feedback",
    minimum: {
      "osu_community_dev.community_comment": 36,
      "osu_community_dev.community_vote": 280,
      "osu_community_dev.community_moderation": 1,
      "osu_diagnostics_dev.diagnostic_feedback": 6,
    },
  },
];
export const statelessRoutes = ["build-info", "debug/session"];
export async function verifyScenario(db, minimum) {
  for (const [relation, count] of Object.entries(minimum)) {
    if (!/^[a-z_]+\.[a-z_]+$/.test(relation))
      throw Error("Invalid fixture table");
    const [schema, table] = relation.split(".");
    const result = await db.query(
      'SELECT count(*) AS n FROM "' + schema + '"."' + table + '"',
    );
    if (Number(result.rows[0].n) < count)
      throw Error("Not enough sample rows in " + relation);
  }
}
