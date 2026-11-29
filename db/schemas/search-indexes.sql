-- Additive indexes for the public profile/course search. Run outside a transaction.
-- Deploy the set-based LIBRARY_SEARCH_SQL first. The review GIN indexes can make
-- the previous per-profile correlated query choose a much slower global scan.
-- pg_trgm supports our existing ILIKE semantics; matching does not depend on new operators.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX CONCURRENTLY IF NOT EXISTS rmp_profile_search_trgm_idx ON osu_rmp.professor USING gin ((coalesce(first_name,'')||' '||coalesce(last_name,'')||' '||coalesce(department,'')) gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS rmp_profile_courses_trgm_idx ON osu_rmp.professor USING gin ((regexp_replace(course_codes::text,'[^[:alnum:].]','','g')) gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS rmp_review_label_trgm_idx ON osu_rmp.review USING gin ((coalesce(class_name,'')) gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS rmp_review_course_trgm_idx ON osu_rmp.review USING gin ((osu_rmp.course_key(class_name)) gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS rmp_matched_course_trgm_idx ON osu_rmp.course_identity_match USING gin (course_key gin_trgm_ops) WHERE state='accepted';
CREATE INDEX CONCURRENTLY IF NOT EXISTS rmp_review_group_page_idx ON osu_rmp.review (professor_id,osu_rmp.review_course_token(class_name),legacy_id DESC);
