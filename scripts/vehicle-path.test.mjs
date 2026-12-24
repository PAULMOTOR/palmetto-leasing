import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = new URL("..", import.meta.url);
function compile(rel) {
  const src = readFileSync(new URL(rel, root), "utf8");
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "vehicle-path-"));
writeFileSync(join(dir, "vehicle-path.mjs"), compile("src/lib/leasing/vehicle-path.ts"));
const { vehiclePath, gridPath, slugFromVehiclePath } = await import(
  pathToFileURL(join(dir, "vehicle-path.mjs")).href
);

test("vehicle URLs keep filter query strings", () => {
  assert.equal(vehiclePath("ferrari-296"), "/vehicle/ferrari-296");
  assert.equal(vehiclePath("ferrari-296", "?make=Ferrari"), "/vehicle/ferrari-296?make=Ferrari");
  assert.equal(vehiclePath("a b", "make=Ferrari"), "/vehicle/a%20b?make=Ferrari");
});

test("grid URLs restore the homepage with the same filters", () => {
  assert.equal(gridPath(""), "/");
  assert.equal(gridPath("?make=Ferrari&page=2"), "/?make=Ferrari&page=2");
});

test("slugFromVehiclePath reads a unique car link", () => {
  assert.equal(slugFromVehiclePath("/vehicle/winding-road-2024-ferrari-296-gtb-stk-0574"), "winding-road-2024-ferrari-296-gtb-stk-0574");
  assert.equal(slugFromVehiclePath("/"), null);
  assert.equal(slugFromVehiclePath("/how-it-works"), null);
  assert.equal(vehiclePath("ferrari-296", "?make=Ferrari", "fr"), "/fr/vehicle/ferrari-296?make=Ferrari");
  assert.equal(slugFromVehiclePath("/fr/vehicle/ferrari-296"), "ferrari-296");
});
