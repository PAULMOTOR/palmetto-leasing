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
  const out = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  });
  return out.outputText;
}

const dir = mkdtempSync(join(tmpdir(), "public-quote-"));
writeFileSync(join(dir, "tax.mjs"), compile("src/lib/leasing/tax.ts"));
writeFileSync(
  join(dir, "crm-quote.mjs"),
  compile("src/lib/leasing/crm-quote.ts", (s) =>
    s.replaceAll('from "@/lib/leasing/tax"', 'from "./tax.mjs"'),
  ),
);
writeFileSync(join(dir, "calc.mjs"), compile("src/lib/leasing/calc.ts"));
writeFileSync(
  join(dir, "public-quote.mjs"),
  compile("src/lib/leasing/public-quote.ts", (s) =>
    s
      .replaceAll('from "./calc"', 'from "./calc.mjs"')
      .replaceAll('from "./crm-quote"', 'from "./crm-quote.mjs"'),
  ),
);
writeFileSync(
  join(dir, "makes.mjs"),
  compile("src/lib/leasing/makes.ts"),
);
writeFileSync(
  join(dir, "vehicle-label.mjs"),
  compile("src/lib/leasing/vehicle-label.ts", (s) =>
    s.replaceAll('from "./makes"', 'from "./makes.mjs"'),
  ),
);

const { calculatePublicLease, PUBLIC_APR } = await import(
  pathToFileURL(join(dir, "public-quote.mjs")).href
);
const { quoteCrm } = await import(pathToFileURL(join(dir, "crm-quote.mjs")).href);
const { calculateLease, defaultDownRateForPrice, minDownRateForPrice } = await import(
  pathToFileURL(join(dir, "calc.mjs")).href
);
const { vehicleDisplayTitle } = await import(pathToFileURL(join(dir, "vehicle-label.mjs")).href);

test("public monthly matches CRM excel PMT at 7.99% pre-tax", () => {
  const priceCents = 25_000_000;
  const quote = calculatePublicLease(priceCents, { termMonths: 37, downPaymentRate: 0.2 });
  const crm = quoteCrm({
    cost: 250000,
    cashDown: quote.downPaymentCents / 100,
    residual: quote.residualCents / 100,
    annualRate: 0.0799,
    term: 37,
    province: "QC",
  });
  assert.equal(PUBLIC_APR, 0.0799);
  assert.equal(quote.baseInterestRate, 0.0799);
  assert.equal(quote.monthlyPaymentCents, Math.round(crm.monthlyBeforeTax * 100));
  const legacy = calculateLease(priceCents, { termMonths: 37, downPaymentRate: 0.2 });
  assert.notEqual(quote.monthlyPaymentCents, legacy.monthlyPaymentCents);
});

test("opening down payment defaults to the vehicle minimum tier", () => {
  assert.equal(defaultDownRateForPrice(25_000_000), 0.1);
  assert.equal(defaultDownRateForPrice(30_000_000), 0.2);
  assert.equal(defaultDownRateForPrice(100_000_000), 0.3);
  assert.equal(minDownRateForPrice(25_000_000), 0.1);
  assert.equal(defaultDownRateForPrice(25_000_000), minDownRateForPrice(25_000_000));
});

test("unspecified Ferrari model falls back to the slug", () => {
  assert.equal(
    vehicleDisplayTitle({
      year: 2008,
      make: "Ferrari",
      model: "Unspecified",
      slug: "paul-motor-2008-ferrari-f430-12345",
    }),
    "2008 Ferrari F430",
  );
});
