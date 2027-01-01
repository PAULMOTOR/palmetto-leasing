/**
 * Collector-car leasing visual case study: engine figures, compounding, copy budget.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = new URL("..", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), "utf8");

function compile(rel, rewrite = (s) => s) {
  const src = rewrite(read(rel));
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "collector-lease-"));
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
  join(dir, "example.mjs"),
  compile("src/lib/leasing/collector-lease-example.ts", (s) =>
    s
      .replaceAll('from "./calc"', 'from "./calc.mjs"')
      .replaceAll('from "./public-quote"', 'from "./public-quote.mjs"'),
  ),
);

const example = await import(pathToFileURL(join(dir, "example.mjs")).href);
const { calculatePublicLease } = await import(pathToFileURL(join(dir, "public-quote.mjs")).href);
const calc = await import(pathToFileURL(join(dir, "calc.mjs")).href);

test("education example uses the public quote engine and current residuals", () => {
  const figures = example.collectorLeaseExample();
  const quote = calculatePublicLease(50_000_000, {
    termMonths: 37,
    downPaymentRate: 0.2,
    kmPerYear: 6000,
  });
  assert.equal(figures.priceCents, 50_000_000);
  assert.equal(figures.downRate, 0.2);
  assert.equal(figures.downPaymentCents, 10_000_000);
  assert.equal(figures.capitalKeptFreeCents, 40_000_000);
  assert.equal(figures.termMonths, 37);
  assert.equal(figures.apr, 0.0799);
  assert.equal(figures.residualRate, 0.52);
  assert.equal(figures.residualCents, 26_000_000);
  assert.equal(figures.monthlyPaymentCents, quote.monthlyPaymentCents);
  assert.equal(figures.monthlyPaymentCents, 601_267);
  assert.equal(figures.totalInterestCents, 8_246_879);
  assert.equal(
    figures.buyoutAtTermCents,
    calc.estimateBuyout(50_000_000, 37, {
      termMonths: 37,
      downPaymentRate: 0.2,
      kmPerYear: 6000,
      baseInterestRate: 0.0799,
    }),
  );
  assert.equal(figures.buyoutAtTermCents, figures.residualCents);
});

test("compounding sanity check and lease-rate tie", () => {
  const sanity = example.investedBalanceAfterPayments({
    startDollars: 450_000,
    annualRate: 0.08,
    monthlyPayment: 7687.24,
    months: 36,
  });
  assert.equal(Math.round(sanity), 260_000);

  const atRate = example.collectorCaseOutcome({
    annualRate: 0.0799,
    endValueCents: 70_000_000,
  });
  assert.equal(Math.abs(atRate.deltaCents) < 100, true);

  const atFive = example.collectorCaseOutcome({
    annualRate: 0.05,
    endValueCents: 50_000_000,
  });
  assert.equal(atFive.deltaCents < 0, true);
});

test("page, sitemap, tracking, and English-only fallback stay in place", () => {
  const page = read("src/components/shopper/collector-car-leasing-page.tsx");
  const route = read("src/routes/collector-car-leasing.tsx");
  const sitemap = read("src/routes/sitemap[.]xml.ts");
  const boot = read("src/components/analytics/analytics-boot.tsx");
  const why = read("src/components/shopper/why-lease-page.tsx");
  const footer = read("src/components/layout/footer.tsx");

  assert.match(route, /Collector car leasing \| Palmetto Leasing/);
  assert.match(route, /rel: "canonical"/);
  assert.equal(/%/.test(route), false);
  assert.match(sitemap, /\/collector-car-leasing/);
  assert.equal(sitemap.includes("/fr/collector-car-leasing"), false);
  assert.match(boot, /\/collector-car-leasing/);
  assert.match(why, /\/collector-car-leasing/);
  assert.match(footer, /\/collector-car-leasing/);
  assert.match(page, /Keep \$400K working\./);
  assert.match(page, /Illustrative example\. Not investment advice; past performance doesn't guarantee future results\./);
  assert.match(page, /search=\{\{ tier: "A" \}\}/);
  assert.match(page, /Hagerty indexes/);
  assert.match(page, /Hagerty P1/);
  assert.match(page, /recharts/);
  assert.equal(/5-minute approval/i.test(page), false);
  assert.equal(/paul motor/i.test(page + route), false);
  assert.match(page, /<h1[^>]*>Keep \$400K working\.<\/h1>/);
  assert.equal(/title: "[^"]*%/.test(route), false);
  assert.equal(/content:\s*"[^"]*%/.test(route), false);
});
