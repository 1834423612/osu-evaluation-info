import { auditedWrite, publicationRecorder } from "@/lib/user-data/publication";
import { z } from "zod";
import { accountSession } from "@/lib/auth/server";
import { requireInstitutionalIdentity } from "@/lib/auth/institution";
import {
  calendarLinks,
  publishCalendar,
  calendarLinkInput,
} from "@/lib/calendar/sharing";
import {
  assertPublicationScope,
  sameOrigin,
  readJson,
  userJson,
  userRoute,
  UserDataError,
} from "@/lib/user-data/http";
import { userDataTable } from "@/lib/user-data/namespace";
export const runtime = "nodejs";
async function user(request: Request) {
  const session = await accountSession(request.headers);
  if (!session?.user.emailVerified)
    throw new UserDataError("unauthorized", 401);
  assertPublicationScope(request.headers, session.user.id);
  return session.user;
}
export async function GET(request: Request) {
  return userRoute(async () =>
    userJson({
      links: await calendarLinks(
        (await user(request)).id,
        new URL(request.url).searchParams.get("scope") === "timetable"
          ? "timetable"
          : "calendar",
      ),
    }),
  );
}
export async function POST(request: Request) {
  return userRoute(async () => {
    sameOrigin(request);
    const account = await user(request);
    await requireInstitutionalIdentity(account);
    const input = await readJson(request, calendarLinkInput);
    return userJson(
      await publishCalendar(
        account.id,
        input,
        publicationRecorder(request.headers, { accountId: account.id }),
      ),
    );
  });
}
export async function DELETE(request: Request) {
  return userRoute(async () => {
    sameOrigin(request);
    const account = await user(request),
      input = await readJson(request, z.object({ id: z.uuid() }));
    await auditedWrite(
      publicationRecorder(request.headers, { accountId: account.id }),
      "calendar.revoke",
      (updated: boolean) => (updated ? input.id : null),
      async (db) => {
        const changed = await db.query(
          `UPDATE ${userDataTable("calendar_link")} SET revoked_at=now() WHERE id=$1 AND owner_id=$2 AND revoked_at IS NULL RETURNING id`,
          [input.id, account.id],
        );
        return changed.rows.length > 0;
      },
    );
    return userJson({ ok: true });
  });
}
