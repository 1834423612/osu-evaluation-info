import { bindingSources } from "@/lib/rmp/assistance-access";
import {
  readWithAccess,
  type AccessContext,
} from "@/lib/rmp/assistance-access-http";
import { accessSourceInput } from "@/lib/rmp/assistance-sources";
export const runtime = "nodejs";
export async function GET(request: Request, context: AccessContext) {
  return readWithAccess(request, context, (query, grant) => {
    const params = new URL(request.url).searchParams;
    return bindingSources(
      query,
      grant,
      accessSourceInput.parse(Object.fromEntries(params)),
    );
  });
}
