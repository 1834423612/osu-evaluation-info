export function planningSchema(env: NodeJS.ProcessEnv = process.env) {
  const value =
    env.PLANNING_SCHEMA ||
    (env.NODE_ENV === "production" ? "osu_planning" : "osu_planning_dev");
  if (!/^osu_planning(?:_[a-z0-9_]+)?$/.test(value))
    throw Error("Invalid planning schema");
  return value;
}
export function planningTable(
  table:
    | "academic_source"
    | "academic_source_scope"
    | "source_attempt"
    | "evidence_span"
    | "academic_claim"
    | "claim_evidence"
    | "claim_review"
    | "syllabus_feature"
    | "knowledge_release"
    | "knowledge_member"
    | "knowledge_active"
    | "knowledge_activation"
    | "source_document"
    | "curriculum_version"
    | "source_asset"
    | "source_extraction"
    | "directory_snapshot"
    | "template_seed"
    | "catalog_release"
    | "pathway_release"
    | "pathway_program"
    | "pathway_course"
    | "pathway_substitution"
    | "pathway_current"
    | "academic_calendar"
    | "ssle_roster_current"
    | "ssle_roster_snapshot"
    | "ssle_roster_row",
) {
  return `"${planningSchema()}"."${table}"`;
}
