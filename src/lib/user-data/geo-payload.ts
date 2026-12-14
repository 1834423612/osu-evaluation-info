import { z } from "zod";

// Browser reports are unverified observations. Never use them as a trusted
// request address, proof of location, identity or an authorization decision.
const label = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[^\p{Cc}\p{Cs}\p{Bidi_Control}<>@]+$/u);
const code = z.string().regex(/^[a-z]{2}$/i);
const asn = z.int().min(0).max(4294967295);
const coordinate = (limit: number) => z.number().min(-limit).max(limit);
const decimal = (limit: number) =>
  z
    .string()
    .max(24)
    .regex(/^-?\d+(?:\.\d+)?$/)
    .refine((n) => Math.abs(Number(n)) <= limit);
const geojs = z.strictObject({
  country: label.nullish(),
  country_code: code.nullish(),
  country_code3: z
    .string()
    .regex(/^[a-z]{3}$/i)
    .nullish(),
  continent_code: code.nullish(),
  city: label.nullish(),
  region: label.nullish(),
  area_code: label.nullish(),
  latitude: decimal(90).nullish(),
  longitude: decimal(180).nullish(),
  accuracy: z.int().min(0).max(40100).nullish(),
  timezone: label.nullish(),
  organization_name: label.nullish(),
  asn: asn.nullish(),
  organization: label.nullish(),
});
const location = z.strictObject({
  is_eu_member: z.boolean().nullish(),
  calling_code: z
    .string()
    .regex(/^\+?\d{1,6}$/)
    .nullish(),
  currency_code: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullish(),
  continent: code.nullish(),
  country: label.nullish(),
  country_code: code.nullish(),
  state: label.nullish(),
  city: label.nullish(),
  latitude: coordinate(90).nullish(),
  longitude: coordinate(180).nullish(),
  zip: label.nullish(),
  timezone: label.nullish(),
  local_time: z.iso.datetime({ offset: true }).nullish(),
  local_time_unix: z.int().min(0).max(253402300799).nullish(),
  is_dst: z.boolean().nullish(),
  utcoffset: z
    .string()
    .regex(/^[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/)
    .nullish(),
  accuracy: z
    .enum(["VERY_HIGH", "HIGH", "MEDIUM", "LOW", "VERY_LOW"])
    .nullish(),
});
const company = z.strictObject({
  name: label.nullish(),
  domain: label.nullish(),
  type: label.nullish(),
  network: label.nullish(),
  netname: label.nullish(),
});
const autonomousSystem = z.strictObject({
  asn: asn.nullish(),
  route: label.nullish(),
  descr: label.nullish(),
  country: code.nullish(),
  active: z.boolean().nullish(),
  org: label.nullish(),
  domain: label.nullish(),
  type: label.nullish(),
  created: z.iso.date().nullish(),
  updated: z.iso.date().nullish(),
  rir: label.nullish(),
});
const ipapi = z.strictObject({
  // Anonymous responses flatten the location and return ASN/owner as strings.
  country: label.nullish(),
  city: label.nullish(),
  region: label.nullish(),
  lat: coordinate(90).nullish(),
  lon: coordinate(180).nullish(),
  timezone: label.nullish(),
  rir: label.nullish(),
  location: location.nullish(),
  asn: z.union([label, autonomousSystem]).nullish(),
  company: z.union([label, company]).nullish(),
});

const v4 = z.ipv4(),
  v6 = z.ipv6();
function addressFamily(value: string) {
  if (v4.safeParse(value).success) {
    const [a, b, c] = value.split(".").map(Number);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 &&
        (b === 168 ||
          (b === 0 && (c === 0 || c === 2)) ||
          (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    )
      return null;
    return "ipv4";
  }
  if (!/^[a-f\d:]+$/i.test(value) || !v6.safeParse(value).success) return null;
  const [first, second] = value
    .split(":")
    .map((s) => Number.parseInt(s || "0", 16));
  // Only native global unicast. Exclude special-purpose, transition and documentation blocks.
  if (
    first < 0x2000 ||
    first > 0x3fff ||
    first === 0x2002 ||
    (first === 0x2001 && (second < 0x200 || second === 0xdb8)) ||
    (first === 0x3fff && second < 0x1000)
  )
    return null;
  return "ipv6";
}

const address = z.string().max(45);
const observation = z.discriminatedUnion("provider", [
  z.strictObject({ address, provider: z.literal("geojs"), geo: geojs }),
  z.strictObject({ address, provider: z.literal("ipapi"), geo: ipapi }),
]);
const report = z.strictObject({
  collectedAt: z.iso.datetime(),
  ipv4: observation.nullable(),
  ipv6: observation.nullable(),
});
export type GeoObservation = z.infer<typeof observation>;
export type BrowserGeo = z.infer<typeof report>;

export function parseBrowserGeo(
  input: unknown,
  now = Date.now(),
): BrowserGeo | null {
  try {
    if (!input || typeof input !== "object" || !Number.isFinite(now))
      return null;
    const encoded = JSON.stringify(input);
    if (
      encoded.length > 6500 ||
      new TextEncoder().encode(encoded).length > 6500
    )
      return null;
    const result = report.safeParse(input);
    if (!result.success) return null;
    const { collectedAt, ipv4, ipv6 } = result.data;
    const age = now - Date.parse(collectedAt);
    if (
      !Number.isFinite(age) ||
      age > 300000 ||
      age < -60000 ||
      (!ipv4 && !ipv6)
    )
      return null;
    if (
      (ipv4 && addressFamily(ipv4.address) !== "ipv4") ||
      (ipv6 && addressFamily(ipv6.address) !== "ipv6")
    )
      return null;
    return result.data;
  } catch {
    return null;
  }
}

// Drop undocumented fields at the provider boundary. On the way back to our
// server parseBrowserGeo rejects unknown fields, including nested contacts.
function pick(raw: unknown, schema: z.ZodObject) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const record = raw as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(schema.shape)
      .filter((key) => Object.hasOwn(record, key) && record[key] !== "")
      .map((key) => [key, record[key]]),
  );
}
export function providerObservation(
  provider: GeoObservation["provider"],
  raw: unknown,
  expected?: "ipv4" | "ipv6",
): GeoObservation | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  if (
    typeof body.ip !== "string" ||
    body.ip.length > 45 ||
    body.error ||
    body.is_bogon === true
  )
    return null;
  const family = addressFamily(body.ip);
  if (!family || (expected && expected !== family)) return null;
  const geo = pick(body, provider === "geojs" ? geojs : ipapi) as Record<
    string,
    unknown
  >;
  if (provider === "ipapi") {
    for (const [key, schema] of Object.entries({
      location,
      company,
      asn: autonomousSystem,
    })) {
      if (Object.hasOwn(geo, key)) geo[key] = pick(geo[key], schema);
    }
  }
  const result = observation.safeParse({ provider, address: body.ip, geo });
  return result.success ? result.data : null;
}
