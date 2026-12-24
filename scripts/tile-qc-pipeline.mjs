#!/usr/bin/env node
/**
 * Run the re-render pixel QC and auto-fix on one image file.
 * Usage: node --experimental-strip-types scripts/tile-qc-pipeline.mjs input.jpg [outdir]
 * Writes before.jpg, after.jpg, and metrics.json. Does not call the vision API.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  autoFixRaster,
  decodeJpegBuffer,
  encodeJpegDataUri,
  formatPixelFailure,
  scoreTileRaster,
} from "../src/lib/imagine/tile-pixels.ts";

const input = process.argv[2];
const outDir = process.argv[3] || "/opt/cursor/artifacts/tile-qc-pipeline";
if (!input) {
  console.error("Usage: node --experimental-strip-types scripts/tile-qc-pipeline.mjs input.jpg [outdir]");
  process.exit(1);
}

const buf = await readFile(input);
const raster = decodeJpegBuffer(buf);
if (!raster) {
  console.error("Could not decode JPEG");
  process.exit(1);
}

await mkdir(outDir, { recursive: true });
const before = scoreTileRaster(raster);
const fixed = before.cutoff ? null : autoFixRaster(raster);
const after = fixed ? scoreTileRaster(fixed) : null;

await writeFile(join(outDir, "before.jpg"), buf);
if (fixed) {
  const uri = encodeJpegDataUri(fixed, 88);
  if (uri) await writeFile(join(outDir, "after.jpg"), Buffer.from(uri.split(",")[1], "base64"));
}

const report = {
  input,
  before: summarize(before),
  after: after ? summarize(after) : null,
  kept: Boolean(after?.ok),
  reason: after ? (after.ok ? "pixel pass" : formatPixelFailure(after)) : formatPixelFailure(before),
};
await writeFile(join(outDir, "metrics.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

function summarize(score) {
  return {
    action: score.action,
    fill: Number(score.fill.toFixed(3)),
    minMargin: Number(score.minMargin.toFixed(3)),
    margins: score.margins,
    centroidOffset: {
      x: Number(score.centroidOffset.x.toFixed(3)),
      y: Number(score.centroidOffset.y.toFixed(3)),
    },
    backgroundUniform: score.backgroundUniform,
    edgeLumStd: Number(score.edgeLumStd.toFixed(2)),
    reasons: score.reasons,
    box: score.box,
  };
}
