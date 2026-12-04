import { inferRoles } from "../../src/lib/people/directory.ts";
import { verifiedOfficialProfileSource } from "../../src/lib/people/profile-source.ts";

export function reviewedCacheEntries(rows, today = new Date()) {
  const now = today.getTime();
  const maximumAge = 30 * 24 * 60 * 60 * 1000;
  const grouped = new Map();
  for (const row of rows) {
    const observed = Date.parse(row.observed_on ?? "");
    if (
      row.source_kind !== "department_directory" ||
      !row.title ||
      !Number.isFinite(observed) ||
      now < observed ||
      now - observed >= maximumAge ||
      !verifiedOfficialProfileSource(row.source_url, row.name_dot_number)
    )
      continue;
    const group = grouped.get(row.name_dot_number) ?? [];
    group.push(row);
    grouped.set(row.name_dot_number, group);
  }
  return [...grouped.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([account, facts]) => {
      facts.sort(
        (a, b) =>
          b.observed_on.localeCompare(a.observed_on) ||
          a.source_url.localeCompare(b.source_url) ||
          a.title.localeCompare(b.title),
      );
      const latest = facts[0];
      const unique = new Map();
      for (const fact of facts.filter(
        (f) => f.observed_on === latest.observed_on,
      )) {
        const appointment = {
          title: fact.title,
          organization: fact.organization,
        };
        unique.set(JSON.stringify(appointment), appointment);
      }
      const appointments = [...unique.values()].slice(0, 8);
      return {
        name_dot_number: account,
        display_name: latest.display_name,
        verified_at: latest.observed_on,
        source_url: latest.source_url,
        appointments,
        roles: inferRoles(appointments, [], false),
      };
    });
}

const eligible = `(c.name_dot_number IS NULL OR c.cache_version < 3 OR
  (jsonb_array_length(c.appointments) = 0 AND c.verified_at <= now()) OR
  (c.verified_at < s.verified_at AND (c.verified_at < now() - interval '30 days' OR c.source='department-profile')) OR
  (c.source='department-profile' AND c.verified_at = s.verified_at AND
   (c.display_name,c.roles,c.appointments,c.source_url) IS DISTINCT FROM (s.display_name,s.roles,s.appointments,s.source_url)))`;

export async function syncReviewedCache(client, records, apply) {
  const accounts = [
    ...new Set(
      records
        .filter((r) => r.source_kind === "department_directory")
        .map((r) => r.name_dot_number),
    ),
  ];
  if (!accounts.length) return 0;
  // Include observations from earlier files so importing one department cannot remove a joint appointment.
  const { rows } = await client.query(
    `SELECT name_dot_number, display_name, source_kind, source_url, title, organization, observed_on::text
       FROM osu_directory.person_evidence
      WHERE name_dot_number=ANY($1::text[]) AND source_kind='department_directory'
        AND observed_on >= CURRENT_DATE - 30 AND title IS NOT NULL`,
    [accounts],
  );
  const candidates = reviewedCacheEntries([...rows, ...records]);
  if (!candidates.length) return 0;
  const source =
    "jsonb_populate_recordset(NULL::osu_directory.person_cache,$1::jsonb)";
  const data = [JSON.stringify(candidates)];
  if (!apply) {
    const result = await client.query(
      `SELECT count(*)::int AS total FROM ${source} s LEFT JOIN osu_directory.person_cache c USING(name_dot_number) WHERE ${eligible}`,
      data,
    );
    return result.rows[0].total;
  }
  const result = await client.query(
    `INSERT INTO osu_directory.person_cache AS c
    (name_dot_number,display_name,roles,appointments,source,source_url,cache_version,verified_at)
    SELECT name_dot_number,display_name,roles,appointments,'department-profile',source_url,3,verified_at FROM ${source}
    ON CONFLICT(name_dot_number) DO UPDATE SET display_name=EXCLUDED.display_name,roles=EXCLUDED.roles,
      appointments=EXCLUDED.appointments,source=EXCLUDED.source,source_url=EXCLUDED.source_url,
      cache_version=3,verified_at=EXCLUDED.verified_at,updated_at=now()
    WHERE ${eligible.replaceAll(/\bs\./g, "EXCLUDED.")}`,
    data,
  );
  return result.rowCount;
}
