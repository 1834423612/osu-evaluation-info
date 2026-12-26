WITH bounds AS (SELECT min(strm) lo,max(strm) hi FROM incoming_section),
inputs AS (
 SELECT strm,class_number,campus,subject,catalog,'package' provider,
  NULL::text course_id,NULL::text offering,NULL::text career FROM incoming_section
 UNION ALL
 SELECT strm,class_number,campus,subject,catalog,'catalog',course_id,offering,career
 FROM __HISTORY__.published_sections,bounds WHERE strm BETWEEN lo AND hi
 UNION ALL
 SELECT strm,class_number,campus,subject,catalog,'eval',NULL,NULL,NULL
 FROM __HISTORY__.active_evaluations,bounds WHERE strm BETWEEN lo AND hi
), grouped AS (
 SELECT strm,class_number,
  coalesce(min(campus) FILTER(WHERE provider='package'),min(campus)) campus,
  count(DISTINCT (campus,subject,catalog)) variants,
  count(DISTINCT (course_id,offering,career)) FILTER(WHERE provider='catalog') identities,
  bool_or(provider='catalog') in_catalog,bool_or(provider='eval') in_eval,
  bool_or(provider='package') in_package
 FROM inputs GROUP BY 1,2
)
SELECT *,CASE WHEN variants>1 OR identities>1 THEN 'identity_conflict'
 WHEN NOT in_package THEN 'existing_only' WHEN in_catalog THEN 'reuse_catalog'
 WHEN in_eval THEN 'reuse_eval' ELSE 'new_history' END decision,
 CASE WHEN variants>1 THEN 'campus_or_code' WHEN identities>1 THEN 'course_offering_or_career' END reason
FROM grouped
