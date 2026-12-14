import { publicationRecorder } from "@/lib/user-data/publication";
import type { PoolClient } from "pg";
import { accountSession } from "@/lib/auth/server";
import {
  requireInstitutionalIdentity,
  institutionalStatus,
} from "@/lib/auth/institution";
import { getDatabasePool } from "@/lib/db";
import { mutationSchema, threadInput, type Topic } from "@/lib/community/model";
import {
  canReadCommunityTarget,
  discussionTerms,
} from "@/lib/community/resolve-target";
import {
  postComment,
  removeComment,
  setVote,
  thread,
} from "@/lib/community/store";
import {
  voterFor,
  spendBudget,
  type CommunityQuery,
} from "@/lib/community/voter";
import {
  readJson,
  sameOrigin,
  userJson,
  userRoute,
  UserDataError,
} from "@/lib/user-data/http";

export const runtime = "nodejs";

// Lock visibility while reading or writing a public list. Keep the votes and
// rate-limit changes atomic, including guest-to-account ballot replacement.
async function withPublicTarget(
  target: Topic,
  accountId: string | null,
  action: (query: CommunityQuery, client: PoolClient) => Promise<Response>,
) {
  const client = await getDatabasePool().connect();
  try {
    await client.query("BEGIN");
    if (!(await canReadCommunityTarget(target, accountId, client)))
      throw new UserDataError("not_found", 404);
    const response = await action(
      (sql, params) => client.query(sql, params),
      client,
    );
    await client.query("COMMIT");
    return response;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function GET(request: Request) {
  return userRoute(async () => {
    const { kind, id, details, cursor } = threadInput.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const target = { kind, id };
    const session = await accountSession(request.headers);
    const accountId = session?.user.emailVerified ? session.user.id : null;
    return withPublicTarget(target, accountId, async (query, client) => {
      const actor = voterFor(request.headers, target, accountId);
      const result = await thread(
        query,
        target,
        actor,
        !!details,
        cursor ?? null,
      );
      if (!details) return userJson(result);
      const access = !session
        ? "guest"
        : session.user.emailVerified &&
            (await institutionalStatus(session.user, client)).verified
          ? "publish"
          : "verify";
      const terms =
        access === "publish" && !cursor
          ? await discussionTerms(target, client)
          : undefined;
      return userJson({ ...result, access, terms });
    });
  });
}

export async function POST(request: Request) {
  return userRoute(async () => {
    sameOrigin(request);
    if (
      request.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() !== "application/json"
    )
      throw new UserDataError("content_type", 415);
    const input = await readJson(request, mutationSchema, 16384);
    const session = await accountSession(request.headers);
    const accountId = session?.user.emailVerified ? session.user.id : null;
    if (input.action !== "vote" && !accountId)
      throw new UserDataError("unauthorized", 401);
    // A tab can hold an unsent draft across a cookie/session change. The
    // header is a precondition only. Attribution always comes from the session.
    const expected = request.headers.get("X-Waho-Account");
    if (
      (input.action !== "vote" || expected !== null) &&
      accountId !== expected
    )
      throw new UserDataError("account_changed", 401);
    return withPublicTarget(input.target, accountId, async (query, client) => {
      const actor = voterFor(
        request.headers,
        input.target,
        accountId,
        input.action === "vote",
      );
      await spendBudget(
        query,
        request.headers,
        actor,
        input.target,
        input.action === "vote" ? input.device : null,
        input.action,
      );
      let votes;
      const audit = publicationRecorder(request.headers, {
        accountId: session?.user.id,
        id: actor.browserKey,
      });
      const target = input.target.kind + ":" + input.target.id;
      if (input.action === "vote") {
        votes = await setVote(query, input.target, actor, input, () =>
          audit(
            client,
            input.value === 1
              ? "community.up"
              : input.value === -1
                ? "community.down"
                : "community.undo",
            input.commentId ?? target,
            input.commentId ? target : null,
          ),
        );
      } else if (input.action === "comment") {
        await requireInstitutionalIdentity(session!.user, client);
        if (
          input.termCode &&
          !(await discussionTerms(input.target, client)).includes(
            input.termCode,
          )
        )
          throw new UserDataError("invalid_term", 400);
        const id = await postComment(query, accountId!, input);
        if (id) await audit(client, "community.comment", id, target);
      } else {
        await removeComment(query, accountId!, input.target, input.commentId);
        await audit(client, "community.remove", input.commentId, target);
      }
      const response = userJson(
        votes ? { votes } : { ok: true },
        input.action === "comment" ? 201 : 200,
      );
      if (actor.cookie) response.headers.append("Set-Cookie", actor.cookie);
      return response;
    });
  });
}
