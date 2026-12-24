#!/usr/bin/env node
/**
 * Demo the studio matte and composite on existing tiles.
 * Does not call Imagine and does not write production tiles.
 *
 *   node --experimental-strip-types scripts/tile-studio-composite.mjs \
 *     --in /tmp/prod-tiles --out /opt/cursor/artifacts/tile-live
 */
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { compositeStudioTile } from "../src/lib/imagine/tile-matte.ts";
import { decodeJpegBuffer, encodeJpegDataUri, scoreTileRaster } from "../src/lib/imagine/tile-pixels.ts";
import { renderStudioTemplate } from "../src/lib/imagine/studio-template.ts";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const inDir = flag("--in", "/tmp/prod-tiles");
const outDir = flag("--out", "/opt/cursor/artifacts/tile-live");
await mkdir(outDir, { recursive: true });

const template = renderStudioTemplate(1024);
const names = (await readdir(inDir)).filter((n) => /\.jpe?g$/i.test(n)).sort();
const report = [];

for (const name of names) {
  const buf = readFileSync(join(inDir, name));
  const src = decodeJpegBuffer(buf);
  if (!src) {
    report.push({ name, error: "unreadable" });
    continue;
  }
  const before = scoreTileRaster(src);
  const placed = compositeStudioTile(src, template);
  if (!placed) {
    report.push({
      name,
      error: "composite-failed",
      before: before
        ? { fill: before.fill, margin: before.minMargin, reasons: before.reasons }
        : null,
    });
    continue;
  }
  const after = scoreTileRaster(placed.raster);
  const uri = encodeJpegDataUri(placed.raster, 90);
  if (uri) {
    const comma = uri.indexOf(",");
    await writeFile(join(outDir, name.replace(/\.jpe?g$/i, "-studio.jpg")), Buffer.from(uri.slice(comma + 1), "base64"));
  }
  report.push({
    name,
    before: {
      fill: Number(before.fill.toFixed(3)),
      margin: Number(before.minMargin.toFixed(3)),
      reasons: before.reasons,
    },
    placed: { fill: Number(placed.fill.toFixed(3)), margin: Number(placed.minMargin.toFixed(3)) },
    after: after
      ? {
          fill: Number(after.fill.toFixed(3)),
          margin: Number(after.minMargin.toFixed(3)),
          uniform: after.backgroundUniform,
          reasons: after.reasons,
        }
      : null,
  });
}

await writeFile(join(outDir, "composite-report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
