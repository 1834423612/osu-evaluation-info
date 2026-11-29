import { z } from "zod";
import { authorizeAdminRequest } from "@/lib/auth/admin";
import { getDiagnosticReport } from "@/lib/diagnostics/reports";
import { userJson, userRoute } from "@/lib/user-data/http";
import { checkBudget } from "@/lib/user-data/rate-limit";
export const runtime = "nodejs";
export async function GET(request: Request) {
  return userRoute(async () => {
    await authorizeAdminRequest(request);
    const id = z.uuid().parse(new URL(request.url).searchParams.get("id"));
    await checkBudget("admin-diagnostics-detail", "read", 60, 60);
    return userJson(await getDiagnosticReport(id));
  });
}
