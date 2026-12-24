import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = new URL("..", import.meta.url);
function compile(rel, rewrite = (s) => s) {
  const src = rewrite(readFileSync(new URL(rel, root), "utf8"));
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "tile-queue-"));
writeFileSync(join(dir, "makes.mjs"), compile("src/lib/leasing/makes.ts"));
writeFileSync(
  join(dir, "vehicle-label.mjs"),
  compile("src/lib/leasing/vehicle-label.ts").replaceAll('from "./makes"', 'from "./makes.mjs"'),
);
writeFileSync(
  join(dir, "screening.mjs"),
  compile("src/lib/leasing/screening.ts")
    .replaceAll('from "./makes"', 'from "./makes.mjs"')
    .replaceAll('from "./vehicle-label"', 'from "./vehicle-label.mjs"'),
);
writeFileSync(
  join(dir, "tile-queue-rank.mjs"),
  compile("src/lib/imagine/tile-queue-rank.ts").replaceAll(
    'from "@/lib/leasing/screening"',
    'from "./screening.mjs"',
  ),
);

const { tileQueueTierHint, compareTileQueueRows } = await import(
  pathToFileURL(join(dir, "tile-queue-rank.mjs")).href
);

test("tile queue prefers Tier A over a cheaper non-A car", () => {
  assert.equal(tileQueueTierHint({ year: 2017, make: "Ford", model: "GT", trim: "" }), "A");
  assert.equal(tileQueueTierHint({ year: 2024, make: "Ferrari", model: "Roma", trim: "" }), "other");
  const rows = [
    { year: 2024, make: "Ferrari", model: "Roma", trim: "", price_cents: 400_000_00 },
    { year: 2017, make: "Ford", model: "GT", trim: "", price_cents: 200_000_00 },
  ].sort(compareTileQueueRows);
  assert.equal(rows[0].model, "GT");
});
