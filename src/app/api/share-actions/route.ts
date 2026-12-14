import { publicationRecorder } from "@/lib/user-data/publication";
import { actorFor, actorResponse } from "@/lib/user-data/principal";
import {
  shareIntentSchema,
  recordShareIntent,
} from "@/lib/user-data/share-intent";
import {
  sameOrigin,
  readJson,
  userJson,
  userRoute,
} from "@/lib/user-data/http";

export const runtime = "nodejs";
export async function POST(request: Request) {
  return userRoute(async () => {
    sameOrigin(request);
    const data = await readJson(request, shareIntentSchema, 1024);
    const actor = await actorFor(request, true);
    const result = await recordShareIntent(
      actor,
      data,
      publicationRecorder(request.headers, actor),
    );
    return actorResponse(userJson(result), actor);
  });
}
