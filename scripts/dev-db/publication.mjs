import { publicationRecorder } from "../../src/lib/user-data/publication.ts";
import { userDataTable as table } from "../../src/lib/user-data/namespace.ts";
import { validateSandbox } from "./environment.mjs";

// Local-only inputs to the normal parser and cipher. The global addresses are
// public DNS anycasts, never student IPs. Documentation subnets are rejected by
// the browser observation parser. This module makes no external requests.
export function fixtureRecorder(accountId, index = 0, guestId) {
  validateSandbox(process.env);
  const v4 = "1.1.1.1";
  const v6 = "2606:4700:4700::1111";
  const mode = index % 4;
  const browser = {
    collectedAt: new Date().toISOString(),
    ipv4:
      mode === 1
        ? null
        : {
            provider: "geojs",
            address: v4,
            geo: {
              city: "Sample City",
              country: "Example",
              country_code: "ZZ",
              latitude: "0",
              longitude: "0",
              organization_name: "Demo network",
            },
          },
    ipv6:
      mode === 2
        ? null
        : {
            provider: "ipapi",
            address: v6,
            geo: {
              location: {
                city: "Sample City",
                country: "Example",
                country_code: "ZZ",
                latitude: 0,
                longitude: 0,
              },
              asn: { asn: 64512, org: "Example" },
            },
          },
  };
  const headers = new Headers({
    "user-agent":
      "WahO-Synthetic/1.0 (" + (mode % 2 ? "Mobile" : "Desktop") + ")",
    "x-dev-ingress": mode === 0 ? v4 : mode === 1 ? v6 : "192.0.2.17",
  });
  if (mode !== 3)
    headers.set(
      "X-Waho-Geo",
      "js." + Buffer.from(JSON.stringify(browser)).toString("base64"),
    );
  // An isolated parser configuration, never passed to a client or dev process.
  return publicationRecorder(
    headers,
    accountId ? { accountId } : { id: guestId ?? "sample-guest-" + index },
    {
      NODE_ENV: "test",
      PUBLICATION_AUDIT_SECRET: process.env.PUBLICATION_AUDIT_SECRET,
      NEXT_PUBLIC_PUBLICATION_GEO: "1",
      USER_DATA_TRUSTED_PROXY_HEADER: "x-dev-ingress",
    },
  );
}

export async function seedPublications(db) {
  validateSandbox(process.env);
  const samples = await db.query(`
    SELECT account_id, 'community.comment' action, id::text target, kind||':'||target_id related
      FROM ${table("community_comment")}
    UNION ALL
    SELECT owner_id, CASE WHEN parent_id IS NULL THEN 'list.create' ELSE 'list.fork' END, id::text, parent_id::text
      FROM ${table("course_list")} WHERE owner_id IS NOT NULL
    UNION ALL
    SELECT owner_id, 'list.system-share', id::text, NULL
      FROM ${table("course_list")} WHERE owner_id IS NOT NULL AND visibility='public'
    UNION ALL
    SELECT owner_id, 'list.delete', list_id::text, NULL
      FROM ${table("list_trash")}
    UNION ALL
    SELECT owner_id, 'calendar.update', id::text, NULL
      FROM ${table("calendar_link")} WHERE revoked_at IS NULL AND expires_at IS NULL
    UNION ALL
    SELECT NULL, 'diagnostic.submit', id::text, NULL FROM ${table("diagnostic_report")}
    ORDER BY 2,3`);
  await db.query("BEGIN");
  try {
    for (const [i, row] of samples.rows.entries()) {
      await fixtureRecorder(row.account_id, i)(
        db,
        row.action,
        row.target,
        row.related,
      );
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}
