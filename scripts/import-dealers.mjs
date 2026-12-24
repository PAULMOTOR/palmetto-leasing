#!/usr/bin/env node
/**
 * Offline dry-run (default) or apply the 76-dealer CSV.
 * Never writes unless --apply is passed. Do not run --apply against production
 * from this agent task.
 *
 *   node --experimental-strip-types scripts/import-dealers.mjs
 *   node --experimental-strip-types scripts/import-dealers.mjs --apply
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const apply = process.argv.includes("--apply");
const csvPath = join(root, "data/dealers/onboard-76.csv");

const mod = await import(pathToFileURL(join(root, "src/lib/admin/dealer-import.ts")).href);
const csv = mod.parseCsv(readFileSync(csvPath, "utf8"));
const plan = mod.planDealerImport(csv, mod.OFFLINE_EXISTING_DEALERS);
console.log(mod.formatImportPlan(plan));

if (!apply) {
  console.log("\nDry-run only — no database writes.");
  process.exit(0);
}

if (!process.env.DATABASE_URL?.trim()) {
  console.error("DATABASE_URL is required for --apply");
  process.exit(1);
}

console.error("Refusing --apply in this script path without an explicit operator DATABASE_URL session.");
console.error("Use Admin → Import 76 dealers after reviewing the dry-run.");
process.exit(1);
