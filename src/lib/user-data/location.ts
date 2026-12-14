import type { PublicNetwork } from "../telemetry/network.ts";

// Only save an optional browser observation beside the same address. A missing
// place is expected when analytics is off, the browser is offline, or routes differ.
export function browserPlace(ingress: string | null, reported?: PublicNetwork) {
  if (!reported || (ingress && reported.ip !== ingress)) return null;
  if (!reported.country && !reported.region && !reported.city) return null;
  return {
    country: reported.country ?? "",
    region: reported.region ?? "",
    city: reported.city ?? "",
    source: "browser-reported:" + reported.source,
  };
}
