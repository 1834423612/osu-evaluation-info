import type { HistorySource } from "./offerings.ts";

// An external citation must be a recognized report for its own source.
// Internal catalog and evaluation navigation belongs to the existing drawer.
export function safeHistoryUrl(
  kind: HistorySource["kind"],
  url: string | null,
): string | null {
  if (!url || url.length > 512 || /\s/.test(url)) return null;
  switch (kind) {
    case "grade":
      return /^https:\/\/foia\.grades\.llc\/schools\/osu\/requests\/[a-f0-9]{8}$/.test(
        url,
      )
        ? url
        : null;
    case "eari":
      return /^https:\/\/eari\.osu\.edu\/enrollment\/queries\/PSEnroll4\.asp\?DPT=[A-Z0-9_-]+&YrQtr=\d{5}&strm=1\d{2}[248]$/.test(
        url,
      )
        ? url
        : null;
    case "schedule":
      return /^https:\/\/solutions\.org\.ohio-state\.edu\/(MNS|MRN|NWK)\/_Flat\/\1(?:Full\d{4}|\d{5})\.html$/.test(
        url,
      ) ||
        /^https:\/\/lima\.osu\.edu\/(?:media\/\d+|sites\/default\/files\/documents\/\d{4}\/\d{2}\/(?:[A-Za-z0-9_.()-]|%20)+\.pdf)$/.test(
          url,
        )
        ? url
        : null;
    case "bulletin":
      return /^https:\/\/kb\.osu\.edu\/server\/api\/core\/bitstreams\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\/content$/.test(
        url,
      ) ||
        /^https:\/\/registrar\.osu\.edu\/media\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+\.pdf$/.test(
          url,
        )
        ? url
        : null;
    default:
      return null;
  }
}
