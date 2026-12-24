/**
 * USD listing detection, Bank of Canada conversion, title cleanup, and footnotes.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";

const root = new URL("..", import.meta.url);
function compile(rel, rewrite = (s) => s) {
  const src = rewrite(readFileSync(new URL(rel, root), "utf8"));
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "usd-cad-"));
writeFileSync(join(dir, "makes.mjs"), compile("src/lib/leasing/makes.ts"));
writeFileSync(
  join(dir, "vehicle-label.mjs"),
  compile("src/lib/leasing/vehicle-label.ts", (s) => s.replaceAll('from "./makes"', 'from "./makes.mjs"')),
);
writeFileSync(
  join(dir, "ad-safe.mjs"),
  compile("src/lib/leasing/ad-safe.ts", (s) =>
    s.replaceAll('from "./vehicle-label"', 'from "./vehicle-label.mjs"'),
  ),
);
writeFileSync(
  join(dir, "usd-cad.mjs"),
  compile("src/lib/leasing/usd-cad.ts", (s) => s.replaceAll('from "./ad-safe"', 'from "./ad-safe.mjs"')),
);
writeFileSync(join(dir, "shopper-lang.mjs"), compile("src/lib/leasing/shopper-lang.ts"));

const adSafe = await import(pathToFileURL(join(dir, "ad-safe.mjs")).href);
const labels = await import(pathToFileURL(join(dir, "vehicle-label.mjs")).href);
const fx = await import(pathToFileURL(join(dir, "usd-cad.mjs")).href);
const lang = await import(pathToFileURL(join(dir, "shopper-lang.mjs")).href);

const bocPayload = {
  observations: [{ d: "2026-12-24", FXUSDCAD: { v: "1.4339" } }],
};

test("USD detection matches the ads-prep rule", () => {
  assert.equal(
    adSafe.isUsdPricedListing({ model: "F12 TDF PRICED IN USD", currency: "CAD" }),
    true,
  );
  assert.equal(adSafe.isUsdPricedListing({ model: "330 GTC", trim: "Price in USD" }), true);
  assert.equal(
    adSafe.isUsdPricedListing({ model: "550 Maranello", description: "Pricing In USD" }),
    true,
  );
  assert.equal(adSafe.isUsdPricedListing({ model: "488", currency: "USD" }), true);
  assert.equal(adSafe.isUsdPricedListing({ model: "812", currency: "CAD" }), false);
});

test("shopper titles drop USD pricing markers", () => {
  assert.equal(
    labels.vehicleDisplayTitle({
      year: 2017,
      make: "Ferrari",
      model: "F12 TDF PRICED IN USD",
    }),
    "2017 Ferrari F12 TDF",
  );
  assert.equal(
    labels.vehicleDisplayTitle({
      year: 1967,
      make: "Ferrari",
      model: "330 GTC",
      trim: "Price in USD",
    }),
    "1967 Ferrari 330 GTC",
  );
  assert.equal(
    labels.stripUsdPriceMarkers("1998 Ferrari 550 Maranello Pricing In USD"),
    "1998 Ferrari 550 Maranello",
  );
});

test("CAD conversion uses the Bank of Canada rate", () => {
  assert.equal(fx.usdCentsToCadCents(107_500_000, 1.4339), 154_144_250);
  const parsed = fx.parseBankOfCanadaUsdCad(bocPayload);
  assert.equal(parsed.rate, 1.4339);
  assert.equal(parsed.date, "2026-12-24");
});

test("footnotes name the original USD price, rate, and date", () => {
  const listing = {
    price_usd_cents: 107_500_000,
    fx_rate: 1.4339,
    fx_date: "2026-12-24",
  };
  assert.equal(
    fx.usdCadFootnote(listing, "en"),
    "*Converted from US$1,075,000 at the Bank of Canada rate of 1.4339 (Dec 24, 2026). Final price may vary with the exchange rate.",
  );
  const fr = fx.usdCadFootnote(listing, "fr").replace(/\u202f|\u00a0/g, " ");
  assert.equal(
    fr,
    "*Converti de 1 075 000 $ US au taux de la Banque du Canada de 1,4339 (24 déc. 2026). Le prix final peut varier selon le taux de change.",
  );
  assert.equal(lang.localeFromPathname("/fr/vehicle/x"), "fr");
  assert.equal(lang.localeFromPathname("/vehicle/x"), "en");
});

async function setupDb() {
  const pg = new PGlite();
  await pg.waitReady;
  const migrations = new URL("../migrations/", import.meta.url);
  for (const name of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
    await pg.exec(readFileSync(new URL(name, migrations), "utf8"));
  }
  await pg.query(
    `insert into dealerships (id, name, city, province, brands, website_url, inventory_url, active)
     values ('marianetti-motors', 'Marianetti', 'Toronto', 'ON', 'Exotic', 'https://m.example', 'https://m.example/inv', true)`,
  );
  return pg;
}

test("applyUsdCadPrices stores USD, converts CAD, and reuses a cached rate", async () => {
  fx.resetUsdCadRuntimeCache();
  const pg = await setupDb();
  await pg.query(
    `insert into vehicles (
      id, dealership_id, external_id, slug, year, make, model, trim, mileage, price_cents, currency,
      description, dealer_listing_url, status
    ) values (
      'ford-gt', 'marianetti-motors', 'ford-gt', 'marianetti-2019-ford-gt-priced-in-usd',
      2019, 'Ford', 'GT Carbon Series PRICED IN USD', '', 100, 107500000, 'CAD',
      'PRICED IN USD', 'https://m.example/gt', 'active'
    )`,
  );
  const sql = {
    query: async (text, params = []) => (await pg.query(text, params)).rows,
  };
  let fetches = 0;
  const fetchImpl = async () => {
    fetches += 1;
    return {
      ok: true,
      json: async () => bocPayload,
    };
  };

  const first = await fx.applyUsdCadPrices(sql, { fetchImpl, now: Date.parse("2026-12-24T18:00:00Z") });
  assert.equal(first.converted, 1);
  assert.equal(first.rate.rate, 1.4339);
  const row = (await pg.query(`select price_cents, price_usd_cents, fx_rate, fx_date, currency from vehicles where id = 'ford-gt'`)).rows[0];
  assert.equal(Number(row.price_usd_cents), 107_500_000);
  assert.equal(Number(row.price_cents), 154_144_250);
  assert.equal(Number(row.fx_rate), 1.4339);
  assert.equal(fx.isoDate(row.fx_date), "2026-12-24");
  assert.equal(row.currency, "CAD");

  const second = await fx.applyUsdCadPrices(sql, {
    fetchImpl: async () => {
      throw new Error("should use cache");
    },
    now: Date.parse("2026-12-24T20:00:00Z"),
  });
  assert.equal(second.converted, 0);
  assert.equal(fetches, 1);

  fx.resetUsdCadRuntimeCache();
  const fallback = await fx.getUsdCadRate(sql, {
    fetchImpl: async () => {
      throw new Error("boc down");
    },
    now: Date.parse("2026-12-26T20:00:00Z"),
  });
  assert.equal(fallback.rate, 1.4339);
  assert.equal(fallback.date, "2026-12-24");
  await pg.close();
});

test("ad-safe filtering keeps converted USD cars", () => {
  const usd = {
    year: 2019,
    make: "Ford",
    model: "GT Carbon Series PRICED IN USD",
    price_cents: 154_144_250,
    currency: "CAD",
  };
  const unspecified = { year: 2008, make: "Ferrari", model: "Unspecified" };
  assert.deepEqual(adSafe.filterAdSafeListings([usd, unspecified], true), [usd]);
});
