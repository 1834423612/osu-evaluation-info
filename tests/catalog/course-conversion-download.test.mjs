import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync, gunzipSync } from "node:zlib";
import { ACTIVE_CONVERSION_EDITION } from "../../src/lib/course-conversions/edition.ts";
import { GET as versionedDownload } from "../../src/app/data/course-conversions/editions/[hash]/[file]/route.ts";
import { downloadConversions } from "../../src/lib/course-conversions/download.server.ts";

test("the public catalog archive serves identical JSONL in identity and gzip representations", async () => {
  const data = Buffer.from('{"course":"Biology 113"}\n');
  const packed = gzipSync(data);
  let reads = 0,
    metadataReads = 0;
  const edition = { ...ACTIVE_CONVERSION_EDITION, datasetBytes: data.length };
  const archive = {
    getData: async () => {
      reads++;
      return data;
    },
    getGzip: async () => {
      reads++;
      return packed;
    },
    getGzipLength: async () => {
      metadataReads++;
      return packed.length;
    },
    getConversionManifest: async () => ({ text: '{"rowCount":1}\n' }),
  };
  const get = (name, headers = {}, method = "GET") =>
    downloadConversions(
      new Request("https://example.org/", { headers, method }),
      name,
      archive,
      edition,
    );
  const file = "quarter-semester.jsonl";
  const plain = await get(file, { "Accept-Encoding": "gzip;q=0, *;q=1" });
  assert.equal(plain.headers.get("content-encoding"), null);
  assert.equal(await plain.text(), data.toString());
  const negotiated = await get(file, {
    "Accept-Encoding": "gzip, deflate, br",
  });
  assert.equal(negotiated.headers.get("content-encoding"), null);
  assert.equal(await negotiated.text(), data.toString());
  const compressed = await get(file + ".gz", { "Accept-Encoding": "gzip" });
  assert.equal(compressed.headers.get("content-encoding"), null);
  assert.deepEqual(
    gunzipSync(Buffer.from(await compressed.arrayBuffer())),
    data,
  );
  const head = await get(file, {}, "HEAD");
  assert.equal(head.headers.get("content-length"), String(data.length));
  assert.equal(head.body, null);
  const cached = await get(file, { "If-None-Match": head.headers.get("etag") });
  assert.equal(cached.status, 304);
  assert.equal(reads, 3);
  assert.equal(metadataReads, 2);
  assert.equal(await (await get("manifest.json")).text(), '{"rowCount":1}\n');
  assert.equal((await get("unpublished.file")).status, 404);
  const failed = await downloadConversions(
    new Request("https://example.org/"),
    file,
    {
      getData: async () => {
        throw Error("database detail");
      },
    },
  );
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(await failed.text(), /database detail/);
});

test("immutable edition downloads are allowlisted, cacheable and verify presence before a conditional hit", async () => {
  const unknown = await versionedDownload(new Request("https://example.org/"), {
    params: Promise.resolve({
      hash: "unavailable-edition",
      file: "manifest.json",
    }),
  });
  const tagged = await downloadConversions(
    new Request("https://example.org/?tracking=x"),
    "manifest.json",
    {},
  );
  assert.equal(tagged.status, 308);
  assert.equal(
    tagged.headers.get("location"),
    "/data/course-conversions/manifest.json",
  );
  assert.equal(tagged.headers.get("cache-control"), "no-store");
  assert.equal(unknown.status, 404);
  const call = (headers, archive) =>
    downloadConversions(
      new Request("https://example.org/", { headers }),
      "manifest.json",
      archive,
      ACTIVE_CONVERSION_EDITION,
      true,
    );
  const manifest = { getConversionManifest: async () => ({ text: "{}" }) };
  const hit = await call({}, manifest);
  assert.match(
    hit.headers.get("content-location"),
    new RegExp(ACTIVE_CONVERSION_EDITION.datasetSha256),
  );
  assert.match(hit.headers.get("cache-control"), /immutable/);
  const missing = await call(
    { "If-None-Match": "*" },
    {
      ...manifest,
      getGzipLength: async () => {
        throw Error("unavailable");
      },
    },
  );
  assert.equal(missing.status, 503);
  const present = await call(
    { "If-None-Match": hit.headers.get("etag") },
    { ...manifest, getGzipLength: async () => 8 },
  );
  assert.equal(present.status, 304);
  assert.equal(present.body, null);
});
