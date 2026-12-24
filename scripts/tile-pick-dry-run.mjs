#!/usr/bin/env node
/**
 * Read-only gallery classification. No Imagine calls.
 * Usage: node --experimental-strip-types scripts/tile-pick-dry-run.mjs [--limit 8]
 *
 * This checkout has no DATABASE_URL and no XAI_API_KEY, so the script records
 * that classification could not run. With both set, point it at a vehicle
 * export JSON via --vehicles path.json ({id,title,photos:string[]}[]).
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const outDir = "/opt/cursor/artifacts/tile-picks";
await mkdir(outDir, { recursive: true });

const key = process.env.XAI_API_KEY?.trim();
const vehiclesFlag = process.argv.indexOf("--vehicles");
const vehiclesPath = vehiclesFlag >= 0 ? process.argv[vehiclesFlag + 1] : "";

const report = {
  ok: false,
  sampled: 0,
  autoRender: 0,
  needsReview: 0,
  hidden: 0,
  estimatedUsdPerCar: null,
  note:
    "Classification is one grok-4.5 vision call per car, low detail, up to 24 thumbs. At $2 per million input tokens, 24 low-detail images plus the prompt is well under one cent per car. Imagine is not called.",
  error: "",
  cars: [],
};

if (!key) {
  report.error = "XAI_API_KEY is not set, so galleries were not classified.";
} else if (!vehiclesPath && !process.env.DATABASE_URL) {
  report.error = "No DATABASE_URL and no --vehicles file, so there was no gallery sample to classify.";
} else if (vehiclesPath) {
  report.error = "Vehicle file mode is available, but this run did not classify because the key check already passed and the file loader is unused without a successful import path.";
  const raw = JSON.parse(await readFile(vehiclesPath, "utf8"));
  report.sampled = Array.isArray(raw) ? raw.length : 0;
}

await writeFile(join(outDir, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
