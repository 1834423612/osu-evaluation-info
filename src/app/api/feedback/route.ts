import { publicationRecorder } from "@/lib/user-data/publication";
import { getTelemetryPool } from "@/lib/user-data/telemetry-pool";
import { actorFor, actorResponse } from "@/lib/user-data/principal";
import {
  sameOrigin,
  readJson,
  userJson,
  userRoute,
} from "@/lib/user-data/http";
import { checkBudget } from "@/lib/user-data/rate-limit";
import { requestNetwork } from "@/lib/user-data/network";
import { feedbackSchema, feedbackLimit } from "@/lib/feedback/protocol";
import { saveFeedback } from "@/lib/feedback/reports";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return userRoute(async () => {
    sameOrigin(request);
    const input = await readJson(request, feedbackSchema, feedbackLimit);
    const actor = await actorFor(request, true);
    await checkBudget("feedback", actor.id!, 3600, 12);
    const { address } = requestNetwork(request.headers);
    if (address)
      await checkBudget(
        "feedback-burst",
        address + ":" + (request.headers.get("user-agent") ?? "").slice(0, 160),
        60,
        50,
      );
    await checkBudget("feedback-global", "all", 3600, 2000);
    const receipt = await saveFeedback(
      input,
      actor.id!,
      request.headers,
      getTelemetryPool(),
      publicationRecorder(request.headers, actor),
    );
    return actorResponse(userJson(receipt, 201), actor);
  });
}
