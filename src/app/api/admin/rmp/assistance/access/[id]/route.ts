import { bindingPage } from "@/lib/rmp/assistance-access";
import {
  readWithAccess,
  type AccessContext,
} from "@/lib/rmp/assistance-access-http";
export const runtime = "nodejs";
export async function GET(request: Request, context: AccessContext) {
  return readWithAccess(request, context, (query, grant) =>
    bindingPage(
      query,
      grant,
      Object.fromEntries(new URL(request.url).searchParams),
    ),
  );
}
