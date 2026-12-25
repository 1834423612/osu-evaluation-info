import { runSimulation } from "@/lib/planning/simulation-client";
import { availabilityStore } from "@/lib/catalog/availability-store";
import { fetchCatalogMetadata } from "@/lib/catalog/browser-transport";
import { createPlanningCatalog } from "@/lib/planning/course-catalog";

export function studySectionServices(signal: AbortSignal) {
  return {
    signal,
    reader: createPlanningCatalog((url, init) =>
      fetchCatalogMetadata(url, {
        ...init,
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      }),
    ),
    availability: availabilityStore,
    simulate: runSimulation,
  };
}
