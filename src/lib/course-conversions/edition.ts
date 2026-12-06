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

// Keep published editions here so their content-addressed links survive a new default.
export const CONVERSION_EDITIONS = [registrar2014Edition] as const;
export const ACTIVE_CONVERSION_EDITION = registrar2014Edition;
export type ConversionEdition = (typeof CONVERSION_EDITIONS)[number];
export function conversionEditionPath(edition: ConversionEdition) {
  return "/data/course-conversions/editions/" + edition.datasetSha256;
}
