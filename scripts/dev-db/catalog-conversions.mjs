import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

// Deliberately fictional pairs for the local guide only. A group can span
// multiple rows, and either side may be absent.
const examples = [
  ["MATH", "151", "1151", "Calculus I"],
  ["MATH", "152", "1152", "Calculus II"],
  ["CSE", "221", "2221", "Software Components"],
  ["CSE", "222", "2231", "Software Design"],
  ["CSE", "231", "2321", "Discrete Structures"],
  ["CSE", "242", "2421", "Systems I"],
  ["BIOLOGY", "113", "1113", "Cell Biology"],
  ["CHEM", "121", "1210", "General Chemistry"],
  ["PSYCH", "100", "1100", "Introduction to Psychology"],
  ["ENGLISH", "110.01", "1110.01", "Composition"],
  [
    "MATH",
    "201",
    "1172",
    "Engineering Mathematics",
    "Take both quarters.",
    "sequence",
  ],
  [
    "MATH",
    "202",
    "1172",
    "Engineering Mathematics",
    "Take both quarters.",
    "sequence",
  ],
  ["ART", "201", null, "Sketching", "No semester equivalent."],
  ["MATH", null, "4998", "Independent Research", "No quarter equivalent."],
];

// Single-page ASCII source so the ordinary immutable archive import verifies
// real PDF bytes, the manifest and JSONL independently, even offline.
function samplePdf(rows) {
  const commands = [
    "BT /F1 12 Tf 50 745 Td 22 TL",
    "(LOCAL TEST DATA - Not a source of credit equivalencies) Tj",
    ...rows.map(({ raw }) => "T* (" + raw + ") Tj"),
    "ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " +
      commands.length +
      " >>\nstream\n" +
      commands +
      "\nendstream",
  ];
  let source = "%PDF-1.4\n",
    table = "xref\n0 6\n0000000000 65535 f \n";
  objects.forEach((value, i) => {
    table += String(source.length).padStart(10, "0") + " 00000 n \n";
    source += String(i + 1) + " 0 obj\n" + value + "\nendobj\n";
  });
  return Buffer.from(
    source +
      table +
      "trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n" +
      source.length +
      "\n%%EOF\n",
    "ascii",
  );
}

export function sampleEdition() {
  const rows = examples.map(
    ([subject, quarter, semester, title, note = "", group], idx) => {
      const side = (number) => (number ? { subject, number, title } : null);
      return {
        group: group ?? String(idx + 1),
        page: 1,
        quarter: side(quarter),
        semester: side(semester),
        title,
        raw:
          subject +
          " " +
          (quarter ?? "-") +
          " -> " +
          (semester ?? "-") +
          "  " +
          title +
          "  " +
          note,
        relation: group ? "multiple" : note ? "qualified" : "listed",
        note,
      };
    },
  );
  const pdf = samplePdf(rows);
  const jsonl = Buffer.from(
    rows.map((row) => JSON.stringify(row)).join("\n") + "\n",
  );
  const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const sourceSha256 = hash(pdf),
    datasetSha256 = hash(jsonl);
  const manifest = Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      title: "Local sample · simulated course conversions",
      sourceUrl: "/data/course-conversions/source.pdf",
      equivalenciesAsOf: "2014-07-03",
      sourceSha256,
      datasetSha256,
      rowCount: rows.length,
      pageCount: 1,
      groupCount: new Set(rows.map((row) => row.group)).size,
    }) + "\n",
  );
  return {
    files: { pdf, jsonl, manifest },
    pins: {
      sourceSha256,
      datasetSha256,
      manifestSha256: hash(manifest),
      gzipSha256: hash(gzipSync(jsonl, { level: 9 })),
      datasetBytes: jsonl.length,
      manifestBytes: manifest.length,
    },
  };
}
