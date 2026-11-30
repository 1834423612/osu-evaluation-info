import { isVerifiedSectionAvailability } from "./section-availability.ts";
import type { CatalogSection } from "./types";

export type SeatTone =
  "full" | "closed" | "waitlist" | "low" | "available" | "open" | "unknown";

export function sectionSeatSummary(section: CatalogSection): {
  tone: SeatTone;
  remaining: number | null;
  capacity: number | null;
} {
  const data = section.availability;
  if (!isVerifiedSectionAvailability(data)) {
    return { tone: "unknown", remaining: null, capacity: null };
  }
  const capacity = data.enrollmentCapacity;
  const remaining =
    data.availableSeats ??
    (capacity !== null && data.enrollmentTotal !== null
      ? Math.max(0, capacity - data.enrollmentTotal)
      : null);
  let tone: SeatTone = "unknown";
  if (/wait/i.test(data.enrollmentStatus)) tone = "waitlist";
  else if (remaining === 0 || /full/i.test(data.enrollmentStatus))
    tone = "full";
  else if (data.isOpen === false || /closed/i.test(data.enrollmentStatus))
    tone = "closed";
  else if (remaining !== null) {
    if (remaining <= 2 || (capacity !== null && remaining <= capacity * 0.1))
      tone = "low";
    else tone = capacity !== null && capacity > 0 ? "available" : "open";
  } else if (data.isOpen === true || /open/i.test(data.enrollmentStatus))
    tone = "open";
  return { tone, remaining, capacity };
}
