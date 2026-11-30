import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const [before, after, output] = process.argv.slice(2).map((x) => resolve(x));
if (!output)
  throw Error(
    "Usage: node contact-sheets.mjs BEFORE_ROUTE_DIR AFTER_ROUTE_DIR NEW_DIR",
  );
const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");
const read = async (root) =>
  JSON.parse(await readFile(join(root, "manifest.json"), "utf8"));
const [a, b] = await Promise.all([read(before), read(after)]);
await mkdir(output, { recursive: false });
const key = (r) => [r.name, r.width, r.locale].join("/");
const previous = new Map(a.map((r) => [key(r), r]));
if (a.length !== b.length || b.some((r) => !previous.has(key(r))))
  throw Error("Route/viewport mismatch");
for (const width of [...new Set(b.map((r) => r.width))]) {
  const rows = b.filter((r) => r.width === width);
  const scale = width < 700 ? 0.5 : 0.34,
    w = Math.round(width * scale);
  for (let i = 0; i < rows.length; i += 4) {
    const selected = rows.slice(i, i + 4),
      h = Math.round(selected[0].height * scale),
      gap = 10,
      caption = 32;
    const inputs = [];
    for (const [j, row] of selected.entries()) {
      for (const [k, [root, item]] of [
        [before, previous.get(key(row))],
        [after, row],
      ].entries()) {
        if (!item.file) throw Error("Screenshot missing: " + key(row));
        const left = gap + k * (w + gap),
          top = gap + j * (h + caption + gap);
        const captionSvg = Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="' +
            w +
            '" height="' +
            caption +
            '"><text x="4" y="21" fill="#24242b" font-family="sans-serif" font-size="' +
            (width === 390 ? 10 : 14) +
            '">' +
            (k ? "After" : "Before") +
            " · " +
            row.name +
            " · " +
            row.locale +
            " · " +
            width +
            "</text></svg>",
        );
        inputs.push(
          { input: captionSvg, left, top },
          {
            input: await sharp(join(root, item.file))
              .resize(w, h)
              .png()
              .toBuffer(),
            left,
            top: top + caption,
          },
        );
      }
    }
    await sharp({
      create: {
        width: 2 * w + 3 * gap,
        height: selected.length * (h + caption + gap) + gap,
        channels: 3,
        background: "#f4f3f1",
      },
    })
      .composite(inputs)
      .png()
      .toFile(
        join(output, width + "-" + String(1 + i / 4).padStart(2, "0") + ".png"),
      );
  }
}
