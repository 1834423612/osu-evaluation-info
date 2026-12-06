import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync, gunzipSync } from "node:zlib";
import { downloadConversions } from "../../src/lib/course-conversions/download.server.ts";

test("the public catalog archive serves identical JSONL in identity and gzip representations", async () => {
  const data = Buffer.from('{"course":"Biology 113"}\n');
  const packed = gzipSync(data);
  let reads = 0;
  const archive = {
    getCompressedConversions: async () => {
      reads++;
      return { gzip: packed, bytes: data.length };
    },
    getConversionManifest: async () => ({ text: '{"rowCount":1}\n' }),
  };
  const get = (name, headers = {}, method = "GET") =>
    downloadConversions(
      new Request("https://example.org/", { headers, method }),
      name,
      archive,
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
  assert.equal(reads, 4);
  assert.equal(await (await get("manifest.json")).text(), '{"rowCount":1}\n');
  assert.equal((await get("unpublished.file")).status, 404);
  const failed = await downloadConversions(
    new Request("https://example.org/"),
    file,
    {
      getCompressedConversions: async () => {
        throw Error("database detail");
      },
    },
  );
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(await failed.text(), /database detail/);
});
