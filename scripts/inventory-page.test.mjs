/**
 * Shopper homepage paging: server returns one page, screening still hides
 * excluded cars, and slug lookup finds the right page.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import test from "node:test";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

function compile(rel, rewrite = (s) => s) {
  const src = rewrite(read(rel));
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "inventory-page-"));
const write = (name, rel, rewrite) => writeFileSync(join(dir, name), compile(rel, rewrite));

write("tax.mjs", "src/lib/leasing/tax.ts");
write("crm-quote.mjs", "src/lib/leasing/crm-quote.ts", (s) =>
  s.replaceAll('from "@/lib/leasing/tax"', 'from "./tax.mjs"'),
);
write("calc.mjs", "src/lib/leasing/calc.ts");
write("public-quote.mjs", "src/lib/leasing/public-quote.ts", (s) =>
  s.replaceAll('from "./calc"', 'from "./calc.mjs"').replaceAll('from "./crm-quote"', 'from "./crm-quote.mjs"'),
);
write("makes.mjs", "src/lib/leasing/makes.ts");
write("vehicle-label.mjs", "src/lib/leasing/vehicle-label.ts", (s) =>
  s.replaceAll('from "./makes"', 'from "./makes.mjs"'),
);
write("screening.mjs", "src/lib/leasing/screening.ts", (s) =>
  s.replaceAll('from "./makes"', 'from "./makes.mjs"').replaceAll('from "./vehicle-label"', 'from "./vehicle-label.mjs"'),
);
write("gallery.mjs", "src/lib/leasing/gallery.ts");
write("types.mjs", "src/lib/leasing/types.ts", (s) => s.replaceAll('from "./gallery"', 'from "./gallery.mjs"'));
write("thumb-source.mjs", "src/lib/imagine/thumb-source.ts", (s) =>
  s
    .replaceAll('from "@/lib/leasing/gallery"', 'from "./gallery.mjs"')
    .replaceAll('from "@/lib/leasing/types"', 'from "./types.mjs"')
    .replaceAll('from "../leasing/gallery.ts"', 'from "./gallery.mjs"')
    .replaceAll('from "../leasing/types.ts"', 'from "./types.mjs"'),
);
write("tile-qc-policy.mjs", "src/lib/imagine/tile-qc-policy.ts");
write("inventory-query.mjs", "src/lib/leasing/inventory-query.ts", (s) =>
  s
    .replaceAll('from "./types"', 'from "./types.mjs"')
    .replaceAll('from "./vehicle-label"', 'from "./vehicle-label.mjs"'),
);
write("price-range.mjs", "src/lib/leasing/price-range.ts");
write("inventory-search.mjs", "src/lib/leasing/inventory-search.ts", (s) =>
  s
    .replaceAll('from "@/lib/leasing/calc"', 'from "./calc.mjs"')
    .replaceAll('from "@/lib/leasing/inventory-query"', 'from "./inventory-query.mjs"')
    .replaceAll('from "@/lib/leasing/price-range"', 'from "./price-range.mjs"'),
);
write("ad-safe.mjs", "src/lib/leasing/ad-safe.ts", (s) =>
  s.replaceAll('from "./vehicle-label"', 'from "./vehicle-label.mjs"'),
);
write("shopper-inventory.mjs", "src/lib/leasing/shopper-inventory.ts", (s) =>
  s
    .replaceAll('from "./calc"', 'from "./calc.mjs"')
    .replaceAll('from "./public-quote"', 'from "./public-quote.mjs"')
    .replaceAll('from "./makes"', 'from "./makes.mjs"')
    .replaceAll('from "./screening"', 'from "./screening.mjs"')
    .replaceAll('from "./types"', 'from "./types.mjs"')
    .replaceAll('from "../imagine/thumb-source"', 'from "./thumb-source.mjs"')
    .replaceAll('from "../imagine/tile-qc-policy"', 'from "./tile-qc-policy.mjs"')
    .replaceAll('from "./inventory-search"', 'from "./inventory-search.mjs"')
    .replaceAll('from "./price-range"', 'from "./price-range.mjs"')
    .replaceAll('from "./ad-safe"', 'from "./ad-safe.mjs"')
    .replaceAll('from "./inventory-query"', 'from "./inventory-query.mjs"'),
);

const { calculatePublicLease } = await import(pathToFileURL(join(dir, "public-quote.mjs")).href);
const { DEFAULT_QUOTE_SETTINGS, inMonthlyRange } = await import(pathToFileURL(join(dir, "calc.mjs")).href);
const inventory = await import(pathToFileURL(join(dir, "shopper-inventory.mjs")).href);

test("homepage asks the server for one page instead of the full catalog", () => {
  const page = read("src/components/inventory/inventory-page.tsx");
  const queries = read("src/lib/leasing/queries.ts");
  assert.match(page, /pageSize/);
  assert.match(page, /listVehicles\(\{\s*data:\s*\{/);
  assert.doesNotMatch(page, /listVehicles\(\{ data: \{ sort: "price_desc" \} \}\)/);
  assert.doesNotMatch(page, /filtered\.slice\(/);
  assert.match(queries, /loadInventoryPage/);
  assert.match(queries, /pageSize/);
  assert.match(read("src/lib/leasing/shopper-inventory.ts"), /limit|slice\(start, end\)/);
});

test("monthly price bounds match inMonthlyRange for shopper prices", () => {
  const bounds = inventory.monthlyPriceBounds("under-5000", DEFAULT_QUOTE_SETTINGS, 80_000_000);
  assert.ok(bounds);
  for (const price of [15_000_100, 20_000_000, 25_000_000, 35_000_000, 50_000_000]) {
    const monthly = calculatePublicLease(price, DEFAULT_QUOTE_SETTINGS).monthlyPaymentCents;
    const inRange = inMonthlyRange(monthly, "under-5000");
    const inBounds = price >= bounds.minPrice && price <= bounds.maxPrice;
    assert.equal(inBounds, inRange, `price ${price} monthly ${monthly}`);
  }
});

async function setupDb() {
  const pg = new PGlite();
  await pg.waitReady;
  await pg.exec(
    "create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  for (const name of readdirSync(join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    await pg.exec(read(`migrations/${name}`));
  }
  await pg.exec(`alter table dealerships add column if not exists gallery_allowed boolean not null default true`);
  return pg;
}

function photos() {
  return JSON.stringify([
    "https://cdn.example.com/front.jpg",
    "https://cdn.example.com/side.jpg",
  ]);
}

async function insertCar(pg, car) {
  await pg.query(
    `insert into vehicles (
      id, dealership_id, external_id, slug, year, make, model, trim, body_style,
      exterior_color, interior_color, mileage, price_cents, vin, stock_number, description,
      specs_json, thumbnail_url, photo_urls, dealer_listing_url, status, is_premium, thumbnail_source, tile_rev
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,'Coupe','Black','Tan',$9,$10,$11,$12,$13,$14,$15,$16,$17,'active',true,$18,1)`,
    [
      car.id,
      car.dealer,
      car.id,
      car.slug,
      car.year,
      car.make,
      car.model,
      car.trim || "",
      car.mileage || 1000,
      car.price,
      car.vin || car.id,
      car.id,
      `${car.year} ${car.make} ${car.model}`,
      JSON.stringify({ source: "dealer", transmission: "Automatic" }),
      car.thumb === false ? "" : "data:image/jpeg;base64,abc",
      photos(),
      `https://example.com/${car.id}`,
      car.source || "photographed",
    ],
  );
}

async function toCard(row) {
  const quote = calculatePublicLease(Number(row.price_cents), DEFAULT_QUOTE_SETTINGS);
  return {
    ...row,
    thumbnail_url: `/api/thumb/${row.id}.v1`,
    monthly_payment_cents: quote.monthlyPaymentCents,
    price_cents: Number(row.price_cents),
    year: Number(row.year),
    mileage: Number(row.mileage),
    photos: [],
    specs: {},
  };
}

test("paged inventory keeps screening, filters, facets, and slug page", async () => {
  const pg = await setupDb();
  await pg.query(
    `insert into dealerships (id, name, city, province, brands, website_url, inventory_url, active)
     values ('alpha', 'Alpha Motors', 'Toronto', 'ON', 'Exotic', 'https://a.example', 'https://a.example/inv', true),
            ('beta', 'Beta Cars', 'Montreal', 'QC', 'Exotic', 'https://b.example', 'https://b.example/inv', true)`,
  );

  for (let i = 0; i < 30; i++) {
    await insertCar(pg, {
      id: `fer-${i}`,
      dealer: i < 20 ? "alpha" : "beta",
      slug: `alpha-ferrari-${i}`,
      year: 2018 + (i % 5),
      make: "Ferrari",
      model: i % 2 ? "Roma" : "296 GTB",
      price: 20_000_000 + i * 100_000,
    });
  }
  await insertCar(pg, {
    id: "bmw-1",
    dealer: "alpha",
    slug: "alpha-bmw-1",
    year: 2022,
    make: "BMW",
    model: "M5",
    price: 22_000_000,
  });
  await insertCar(pg, {
    id: "porsche-gt3",
    dealer: "beta",
    slug: "beta-porsche-gt3",
    year: 2023,
    make: "Porsche",
    model: "911",
    trim: "GT3",
    price: 32_000_000,
  });
  await insertCar(pg, {
    id: "hidden-thumb",
    dealer: "alpha",
    slug: "alpha-hidden",
    year: 2021,
    make: "Ferrari",
    model: "Roma",
    price: 21_000_000,
    source: "inferred",
  });

  const sql = {
    query: async (text, params = []) => (await pg.query(text, params)).rows,
  };

  const page1 = await inventory.loadInventoryPage(
    sql,
    { sort: "price_desc", page: 1, pageSize: 24 },
    DEFAULT_QUOTE_SETTINGS,
    toCard,
  );
  assert.equal(page1.catalogCount, 31);
  assert.equal(page1.total, 31);
  assert.equal(page1.vehicles.length, 24);
  assert.equal(page1.pageCount, 2);
  assert.ok(page1.vehicles.every((v) => v.make !== "BMW"));
  assert.ok(page1.facets.dealers.some((d) => d.value === "alpha"));
  assert.ok(page1.facets.makes.includes("Ferrari"));
  assert.ok(page1.facets.makes.includes("Porsche"));
  assert.equal(page1.chips.ferrari, true);
  assert.equal(page1.chips.porscheGt, true);
  assert.equal(page1.chips.collector, true);
  assert.ok(page1.vehicles[0].price_cents >= page1.vehicles[1].price_cents);

  const page2 = await inventory.loadInventoryPage(
    sql,
    { sort: "price_desc", page: 2, pageSize: 24 },
    DEFAULT_QUOTE_SETTINGS,
    toCard,
  );
  assert.equal(page2.vehicles.length, 7);
  assert.equal(page2.page, 2);

  const ferrari = await inventory.loadInventoryPage(
    sql,
    { make: "Ferrari", sort: "price_desc", page: 1, pageSize: 24 },
    DEFAULT_QUOTE_SETTINGS,
    toCard,
  );
  assert.equal(ferrari.total, 30);
  assert.ok(ferrari.vehicles.every((v) => v.make === "Ferrari"));
  assert.deepEqual(ferrari.facets.models.includes("Roma"), true);

  const dealer = await inventory.loadInventoryPage(
    sql,
    { dealer: "beta", sort: "price_asc", page: 1, pageSize: 24 },
    DEFAULT_QUOTE_SETTINGS,
    toCard,
  );
  assert.equal(dealer.total, 11);
  assert.ok(dealer.vehicles.every((v) => v.dealership_id === "beta"));
  assert.ok(dealer.vehicles[0].price_cents <= dealer.vehicles[1].price_cents);

  const search = await inventory.loadInventoryPage(
    sql,
    { q: "GT3", sort: "price_desc", page: 1, pageSize: 24 },
    DEFAULT_QUOTE_SETTINGS,
    toCard,
  );
  assert.equal(search.total, 1);
  assert.equal(search.vehicles[0].slug, "beta-porsche-gt3");

  await insertCar(pg, {
    id: "ferrari-812",
    dealer: "alpha",
    slug: "alpha-ferrari-812",
    year: 2022,
    make: "Ferrari",
    model: "812",
    trim: "Superfast",
    mileage: 8120,
    vin: "ZFF812VIN812",
    price: 45_000_000,
  });
  await insertCar(pg, {
    id: "ferrari-812gts",
    dealer: "alpha",
    slug: "alpha-ferrari-812gts",
    year: 2021,
    make: "Ferrari",
    model: "812GTS",
    trim: "GTS",
    price: 46_000_000,
  });
  await insertCar(pg, {
    id: "porsche-718",
    dealer: "beta",
    slug: "beta-porsche-718",
    year: 2024,
    make: "Porsche",
    model: "718",
    trim: "Spyder RS",
    price: 25_000_000,
  });
  await insertCar(pg, {
    id: "roma-mileage-812",
    dealer: "alpha",
    slug: "alpha-roma-mileage",
    year: 2020,
    make: "Ferrari",
    model: "Roma",
    trim: "",
    mileage: 812,
    vin: "ZFF812ROMA812",
    price: 28_000_000,
  });

  const q812 = await inventory.loadInventoryPage(
    sql,
    { q: "812", sort: "price_desc", page: 1, pageSize: 24 },
    DEFAULT_QUOTE_SETTINGS,
    toCard,
  );
  assert.equal(q812.total, 2);
  assert.deepEqual(
    q812.vehicles.map((v) => v.model).sort(),
    ["812", "812GTS"],
  );

  const porsche911 = await inventory.loadInventoryPage(
    sql,
    { make: "Porsche", model: "911", sort: "price_desc", page: 1, pageSize: 24 },
    DEFAULT_QUOTE_SETTINGS,
    toCard,
  );
  assert.equal(porsche911.total, 1);
  assert.equal(porsche911.vehicles[0].model, "911");
  assert.ok(porsche911.vehicles.every((v) => v.model !== "718"));

  const cheapest = page2.vehicles[page2.vehicles.length - 1];
  const slugHit = await inventory.loadInventoryPage(
    sql,
    { sort: "price_desc", page: 1, pageSize: 24, slug: cheapest.slug },
    DEFAULT_QUOTE_SETTINGS,
    toCard,
  );
  assert.equal(slugHit.slugInCatalog, true);
  assert.equal(slugHit.slugInFiltered, true);
  assert.equal(slugHit.slugPage, 2);

  const hidden = await inventory.loadInventoryPage(
    sql,
    { sort: "price_desc", page: 1, pageSize: 24, slug: "alpha-bmw-1" },
    DEFAULT_QUOTE_SETTINGS,
    toCard,
  );
  assert.equal(hidden.slugInCatalog, false);

  await pg.close();
});
