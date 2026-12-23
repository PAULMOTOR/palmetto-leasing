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

const dir = mkdtempSync(join(tmpdir(), "public-tax-"));
writeFileSync(join(dir, "tax.mjs"), compile("src/lib/leasing/tax.ts"));
writeFileSync(
  join(dir, "shopper-province.mjs"),
  compile("src/lib/leasing/shopper-province.ts", (s) =>
    s.replaceAll('from "./tax"', 'from "./tax.mjs"'),
  ),
);
writeFileSync(
  join(dir, "public-tax.mjs"),
  compile("src/lib/leasing/public-tax.ts", (s) =>
    s
      .replaceAll('from "./tax"', 'from "./tax.mjs"')
      .replaceAll('from "./shopper-province"', 'from "./shopper-province.mjs"'),
  ),
);

const { publicTaxOnMonthly } = await import(pathToFileURL(join(dir, "public-tax.mjs")).href);
const { taxOnAmount } = await import(pathToFileURL(join(dir, "tax.mjs")).href);
const { isLeaseProvince } = await import(pathToFileURL(join(dir, "shopper-province.mjs")).href);

test("no province means no public tax quote", () => {
  assert.equal(publicTaxOnMonthly(250000, 25_000_000, ""), null);
  assert.equal(isLeaseProvince(""), false);
});

test("quebec public tax uses GST + QST on the pre-tax monthly", () => {
  const monthlyCents = 250000;
  const quote = publicTaxOnMonthly(monthlyCents, 25_000_000, "QC");
  const taxed = taxOnAmount(2500, "QC", { trv: 250000 });
  assert.ok(quote);
  assert.equal(quote.monthlyTaxCents, Math.round(taxed.total * 100));
  assert.equal(quote.monthlyAllInCents, monthlyCents + quote.monthlyTaxCents);
  assert.match(quote.taxLabel, /GST/);
  assert.match(quote.taxLabel, /QST/);
});

test("ontario public tax uses HST", () => {
  const quote = publicTaxOnMonthly(200000, 20_000_000, "ON");
  assert.ok(quote);
  assert.equal(quote.taxLabel, "HST 13%");
});
