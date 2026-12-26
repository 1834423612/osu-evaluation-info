import { authorizeAdminRequest, assertAdminOrigin } from "@/lib/auth/admin";
import { getDatabasePool } from "@/lib/db";
import { reviewBatch } from "@/lib/history/review";
import {
  listHistoryReview,
  applyHistoryReview,
} from "@/lib/history/review-store";
import { readJson, userJson, userRoute } from "@/lib/user-data/http";
import { checkBudget } from "@/lib/user-data/rate-limit";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return userRoute(async () => {
    const access = await authorizeAdminRequest(request);
    if (!access.development)
      await checkBudget(access.actor, "history-review", 60, 30);
    return userJson(await listHistoryReview(getDatabasePool()));
  });
}

export async function POST(request: Request) {
  return userRoute(async () => {
    const access = await authorizeAdminRequest(request);
    assertAdminOrigin(request, access);
    if (!access.development)
      await checkBudget(access.actor, "history-decide", 60, 30);
    const batch = await readJson(request, reviewBatch, 16384);
    await applyHistoryReview(getDatabasePool(), access.actor, batch);
    return userJson({ ok: true });
  });
}
