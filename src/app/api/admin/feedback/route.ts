import { auditedWrite, publicationRecorder } from "@/lib/user-data/publication";
import { getTelemetryPool } from "@/lib/user-data/telemetry-pool";
import { z } from "zod";
import { authorizeAdminRequest, assertAdminOrigin } from "@/lib/auth/admin";
import { readJson, userJson, userRoute } from "@/lib/user-data/http";
import { checkBudget } from "@/lib/user-data/rate-limit";
import { statusChange } from "@/lib/feedback/protocol";
import {
  feedbackDetail,
  listFeedback,
  updateFeedback,
} from "@/lib/feedback/reports";
export const runtime = "nodejs";
export async function GET(request: Request) {
  return userRoute(async () => {
    const access = await authorizeAdminRequest(request);
    await checkBudget("feedback-admin-read", access.actor, 60, 90);
    const params = new URL(request.url).searchParams;
    return userJson(
      params.has("id")
        ? await feedbackDetail(z.uuid().parse(params.get("id")))
        : await listFeedback(params.get("before"), params.get("status")),
    );
  });
}
export async function PATCH(request: Request) {
  return userRoute(async () => {
    const access = await authorizeAdminRequest(request);
    assertAdminOrigin(request, access);
    await checkBudget("feedback-admin-update", access.actor, 60, 60);
    const input = await readJson(request, statusChange, 1024);
    return userJson(
      await auditedWrite(
        publicationRecorder(request.headers, {
          accountId: access.userId,
          id: access.actor,
        }),
        "feedback.review",
        input.id,
        (db) => updateFeedback(input, db),
        getTelemetryPool(),
      ),
    );
  });
}
