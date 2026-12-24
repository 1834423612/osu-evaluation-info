import { getDatabasePool } from "@/lib/db";
import { readKnowledge, searchKnowledge } from "@/lib/planning/knowledge-http";
import { planningSchema } from "@/lib/planning/namespace";

export const runtime = "nodejs";
export function GET(request: Request) {
  return readKnowledge(request, async (filters) => {
    if (
      process.env.PLANNING_KNOWLEDGE_READ !== "1" ||
      planningSchema() !== "osu_planning_dev"
    )
      return null;
    return searchKnowledge(getDatabasePool(), filters);
  });
}
