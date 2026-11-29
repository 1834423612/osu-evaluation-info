import { accountSession, getAuth } from "@/lib/auth/server";
import { z } from "zod";
import { readAccountDevices, accountDeviceToken } from "@/lib/auth/devices";
import {
  userJson,
  userRoute,
  UserDataError,
  sameOrigin,
  readJson,
} from "@/lib/user-data/http";
export const runtime = "nodejs";
export async function GET(request: Request) {
  return userRoute(async () => {
    const session = await accountSession(request.headers);
    if (!session) throw new UserDataError("unauthorized", 401);
    return userJson({ devices: await readAccountDevices(session.user.id) });
  });
}
export async function POST(request: Request) {
  return userRoute(async () => {
    sameOrigin(request);
    const account = await accountSession(request.headers);
    if (!account) throw new UserDataError("unauthorized", 401);
    const { id } = await readJson(
      request,
      z.object({ id: z.string().min(1).max(128) }),
      2048,
    );
    const token = await accountDeviceToken(account.user.id, id);
    if (!token) throw new UserDataError("not_found", 404);
    // Keep the authentication library's sensitive-action checks; the bearer
    // token stays server-side while read-only device access lasts the session.
    const response = await getAuth()!.api.revokeSession({
      headers: request.headers,
      body: { token },
      asResponse: true,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  });
}
