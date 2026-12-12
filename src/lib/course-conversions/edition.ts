import { isDevSandbox } from "../development/sandbox.ts";

// The deployed lookup and downloads always refer to the same immutable edition.
const registrar2014Edition = {
  sourceSha256:
    "4048f20b4a33af1238b09d047821f748a99460eec30b71ac1693035e41b446d4",
  datasetSha256:
    "844e3e08a6b28cc7d652c6bbc3e2097b2948bc7ac9574e46e88eace091edc730",
  manifestSha256:
    "c62a601736c7332990dbf6691caa46042159215f119b0daa5775c42e21c09d80",
  gzipSha256:
    "b47d1b30069aa9a30788318335e992b12044924f2bdfbe7ad977eabb596fbba7",
  datasetBytes: 6552095,
  manifestBytes: 94609,
} as const;

// Pinned independently of the deployed archive so a local fixture can never
// be served under a published content-addressed URL.
const sampleEdition = {
  sourceSha256:
    "06e481cf42b98f909bad013bed945224edb5c658fadd7199817be72676c52564",
  datasetSha256:
    "e067f70f92e3ba2ba491e11a6440281535e5df77dc98f2750b15976f560bca5a",
  manifestSha256:
    "54d7d3103cc026d5cb0e79d2e1a1941549adc826a6849c8cceec02b0fe0fd439",
  gzipSha256:
    "a9a643cb2835a68183793c82b299ea5770414632a4c1727819f0046a2e8caa3a",
  datasetBytes: 3863,
  manifestBytes: 367,
} as const;
// Keep published editions here so their content-addressed links survive a new default.
export const CONVERSION_EDITIONS = isDevSandbox()
  ? ([sampleEdition] as const)
  : ([registrar2014Edition] as const);
export const ACTIVE_CONVERSION_EDITION = CONVERSION_EDITIONS[0];
export type ConversionEdition = (typeof CONVERSION_EDITIONS)[number];
export function conversionEditionPath(edition: ConversionEdition) {
  return "/data/course-conversions/editions/" + edition.datasetSha256;
}
