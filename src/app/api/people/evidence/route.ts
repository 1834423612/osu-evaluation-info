import { queryDatabase } from "@/lib/db";
import { directoryAccountFromTerm } from "@/lib/people/directory";

const pageSize = 12;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const account = directoryAccountFromTerm(params.get("account") ?? "");
  const offset = params.get("offset") ?? "0";
  if (!account || !/^\d{1,6}$/.test(offset)) {
    return Response.json(
      { error: "Invalid account or offset." },
      { status: 400 },
    );
  }
  try {
    const { rows } = await queryDatabase(
      `WITH facts AS (
          SELECT e.*,
                 CASE WHEN term ~ '^1[0-9]{2}[248]$' THEN term
                      WHEN term ~ '^(SP|SU|AU) [0-9]{2}$' THEN '1' || right(term, 2) ||
                        CASE left(term, 2) WHEN 'SP' THEN '2' WHEN 'SU' THEN '4' ELSE '8' END
                 END AS term_code
            FROM osu_directory.person_evidence e WHERE name_dot_number = $1
        ), records AS (
          SELECT display_name, source_kind, title, organization, campus_code, course_key,
                 term_code, CASE WHEN term_code IS NULL THEN term END AS raw_term, observed_on,
                 source_url, archive_url, max(verified_on) AS verified_on, min(evidence_key) AS evidence_key
            FROM facts
           GROUP BY display_name, source_kind, title, organization, campus_code, course_key, term_code,
                    CASE WHEN term_code IS NULL THEN term END, observed_on, source_url, archive_url
        )
        SELECT display_name AS name, source_kind AS kind, title, organization, campus_code AS campus, course_key AS course,
               CASE WHEN term_code IS NULL THEN raw_term ELSE
                   CASE right(term_code, 1) WHEN '2' THEN 'Spring' WHEN '4' THEN 'Summer' ELSE 'Autumn' END
                   || ' 20' || substr(term_code, 2, 2) END AS term,
               observed_on::text AS observed, source_url AS url, archive_url AS archive, verified_on::text AS verified
          FROM records
         ORDER BY CASE source_kind WHEN 'department_directory' THEN 0 WHEN 'archived_directory' THEN 1
                    WHEN 'academic_document' THEN 2 ELSE 3 END,
                  observed_on DESC NULLS LAST, term_code DESC NULLS LAST, evidence_key
        LIMIT $2 OFFSET $3`,
      [account, pageSize + 1, Number(offset)],
    );
    return Response.json(
      {
        entries: rows.slice(0, pageSize),
        nextOffset: rows.length > pageSize ? Number(offset) + pageSize : null,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=900",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "Directory sources are temporarily unavailable." },
      { status: 503 },
    );
  }
}
