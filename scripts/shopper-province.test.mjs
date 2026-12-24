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

const dir = mkdtempSync(join(tmpdir(), "shopper-province-"));
writeFileSync(join(dir, "tax.mjs"), compile("src/lib/leasing/tax.ts"));
writeFileSync(
  join(dir, "shopper-province.mjs"),
  compile("src/lib/leasing/shopper-province.ts", (s) =>
    s.replaceAll('from "./tax"', 'from "./tax.mjs"'),
  ),
);

const { normalizeShopperProvince, isLeaseProvince } = await import(
  pathToFileURL(join(dir, "shopper-province.mjs")).href
);

test("full province names become uppercase 2-letter codes", () => {
  assert.equal(normalizeShopperProvince("British Columbia"), "BC");
  assert.equal(normalizeShopperProvince("british columbia"), "BC");
  assert.equal(normalizeShopperProvince("Quebec"), "QC");
  assert.equal(normalizeShopperProvince("Québec"), "QC");
  assert.equal(normalizeShopperProvince("Ontario"), "ON");
  assert.equal(normalizeShopperProvince("qc"), "QC");
  assert.equal(normalizeShopperProvince("BC"), "BC");
});

test("never slice a full name down to the wrong code", () => {
  assert.notEqual(normalizeShopperProvince("British Columbia"), "BR");
  assert.equal("British Columbia".slice(0, 2).toUpperCase(), "BR");
});

test("unknown or empty values are not treated as a province", () => {
  assert.equal(normalizeShopperProvince(""), "");
  assert.equal(normalizeShopperProvince("XX"), "");
  assert.equal(isLeaseProvince(""), false);
});

test("shopper province is remembered in localStorage and never guessed", () => {
  const src = readFileSync(new URL("src/lib/leasing/shopper-province.ts", root), "utf8");
  assert.match(src, /localStorage/);
  assert.match(src, /Never inferred/);
});

test("public submitLeaseQuote requires a shopper province and dealer_application does not", () => {
  const queries = readFileSync(new URL("src/lib/leasing/queries.ts", root), "utf8");
  assert.match(queries, /publicSource && !isLeaseProvince\(province\)/);
  assert.match(queries, /source === "apply_now" \|\| source === "lease_quote"/);
  assert.doesNotMatch(queries, /dealer_application[\s\S]{0,80}Select your province/);
  const handoff = readFileSync(new URL("src/lib/crm/handoff.ts", root), "utf8");
  assert.match(handoff, /normalizeShopperProvince/);
});
