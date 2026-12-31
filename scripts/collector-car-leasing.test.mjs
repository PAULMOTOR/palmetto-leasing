/**
 * Collector-car leasing education page: engine-backed example, sitemap, copy rules.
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
  const quote = calculatePublicLease(30_000_000, {
    termMonths: 37,
    downPaymentRate: 0.2,
    kmPerYear: 6000,
  });
  assert.equal(figures.priceCents, 30_000_000);
  assert.equal(figures.downRate, 0.2);
  assert.equal(figures.downPaymentCents, 6_000_000);
  assert.equal(figures.capitalKeptFreeCents, 24_000_000);
  assert.equal(figures.termMonths, 37);
  assert.equal(figures.kmPerYear, 6000);
  assert.equal(figures.apr, 0.0799);
  assert.equal(figures.residualRate, 0.52);
  assert.equal(figures.residualCents, quote.residualCents);
  assert.equal(figures.monthlyPaymentCents, quote.monthlyPaymentCents);
  assert.equal(figures.monthlyPaymentCents, 360_760);
  assert.equal(
    figures.buyoutAtTermCents,
    calc.estimateBuyout(30_000_000, 37, {
      termMonths: 37,
      downPaymentRate: 0.2,
      kmPerYear: 6000,
      baseInterestRate: 0.0799,
    }),
  );
  assert.equal(figures.buyoutAtTermCents, figures.residualCents);
  assert.equal(example.COLLECTOR_SCENARIO_VALUES.lower < figures.residualCents, true);
  assert.equal(figures.residualCents - example.COLLECTOR_SCENARIO_VALUES.lower, 3_600_000);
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
  assert.match(sitemap, /\/collector-car-leasing/);
  assert.equal(sitemap.includes("/fr/collector-car-leasing"), false);
  assert.match(boot, /\/collector-car-leasing/);
  assert.match(why, /\/collector-car-leasing/);
  assert.match(footer, /\/collector-car-leasing/);
  assert.match(page, /Not investment advice; past performance doesn't guarantee future results\./);
  assert.match(page, /qualified buyers/);
  assert.match(page, /Apply online in minutes/);
  assert.match(page, /fast credit review by our team/);
  assert.match(page, /search=\{\{ tier: "A" \}\}/);
  assert.match(page, /560%/);
  assert.match(page, /311%/);
  assert.match(page, /49%/);
  assert.match(page, /generally don’t make good investments/);
  assert.equal(/5-minute approval/i.test(page), false);
  assert.equal(/hagerty\.com\/.*\.(png|jpg|svg|webp)/i.test(page), false);
  assert.equal(/paul motor/i.test(page + route), false);
  assert.equal(/guaranteed return|expected return/i.test(page + route), false);
  assert.equal(/walk away|return the car|hand the car back|98%|most customers/i.test(page), false);
  assert.equal(/\bequity\b/i.test(page), false);
  assert.match(page, /responsible for the residual/);
  assert.match(page, /cover the \$\{formatCad\(EXAMPLE\.residualCents - COLLECTOR_SCENARIO_VALUES\.lower\)\} shortfall/);
  assert.match(page, /Total paid over the lease/);
  assert.match(page, /A cash buyer who sells at the same value gets/);
  assert.match(page, /plus tax/);
  assert.equal(/better than cash/i.test(page), false);
});
