import { officialPlanResponse } from "@/lib/catalog/official-endpoints";
import { isDevSandbox } from "@/lib/development/sandbox";
export const runtime = "nodejs";

// Discovery only: live counts travel directly from OSU to each user's browser.
export async function GET(request: Request) {
  if (isDevSandbox()) {
    const { sandboxAvailability } =
      await import("@/lib/development/availability");
    return sandboxAvailability(new URL(request.url).searchParams);
  }
  return officialPlanResponse("availability");
}
