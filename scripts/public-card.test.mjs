/**
 * Public inventory cards keep shopper fields and drop internal render metadata.
 */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url);
function compile(rel, rewrite = (s) => s) {
  const src = rewrite(readFileSync(new URL(rel, root), "utf8"));
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "public-card-"));
writeFileSync(join(dir, "gallery.mjs"), compile("src/lib/leasing/gallery.ts"));
writeFileSync(
  join(dir, "types.mjs"),
  compile("src/lib/leasing/types.ts", (s) => s.replaceAll('from "./gallery"', 'from "./gallery.mjs"')),
);
writeFileSync(
  join(dir, "public-card.mjs"),
  compile("src/lib/leasing/public-card.ts", (s) => s.replaceAll('from "./types"', 'from "./types.mjs"')),
);

const pub = await import(pathToFileURL(join(dir, "public-card.mjs")).href);

test("public specs keep quote fields and drop tile render metadata", () => {
  const specs = pub.publicSpecs({
    engine: "V12",
    transmission: "Automatic",
    version: "TDF",
    previousTileJson: "x".repeat(5000),
    tilePickJson: "{}",
    preview34: "data:image/jpeg;base64,abc",
    tileQc: "pass",
  });
  assert.deepEqual(specs, { engine: "V12", transmission: "Automatic", version: "TDF" });
});

test("public cards omit duplicated specs_json and photo_urls payloads", () => {
  const card = pub.toPublicVehicleCard({
    id: "car-1",
    dealership_id: "dealer",
    slug: "dealer-2020-ferrari-roma",
    year: 2020,
    make: "Ferrari",
    model: "Roma",
    trim: "",
    body_style: "Coupe",
    exterior_color: "Red",
    interior_color: "Tan",
    mileage: 1200,
    price_cents: 30_000_000,
    currency: "CAD",
    vin: "ZFF123456",
    description: "Roma",
    specs_json: JSON.stringify({ engine: "V8", previousTileJson: "huge" }),
    thumbnail_url: "/api/thumb/car-1.v2",
    photo_urls: JSON.stringify(["https://cdn.example.com/a.jpg"]),
    dealer_listing_url: "https://dealer.example/roma",
    dealer_name: "Dealer",
    dealer_city: "Montreal",
    dealer_province: "QC",
    gallery_allowed: true,
    monthly_payment_cents: 250000,
    photos: ["https://cdn.example.com/a.jpg"],
  });
  const json = JSON.stringify(card);
  assert.equal(card.specs.engine, "V8");
  assert.equal(card.specs.previousTileJson, undefined);
  assert.equal(card.specs_json, "");
  assert.equal(card.photo_urls, "");
  assert.equal(card.photos.length, 1);
  assert.equal(card.id, "car-1");
  assert.equal(card.thumbnail_url, "/api/thumb/car-1.v2");
  assert.equal(card.photos[0], "https://cdn.example.com/a.jpg");
  assert.equal(card.gallery_allowed, true);
  assert.doesNotMatch(json, /previousTileJson/);
  assert.doesNotMatch(json, /tilePickJson/);
});

test("queries strip public inventory cards instead of spreading the raw row", () => {
  const src = readFileSync(new URL("src/lib/leasing/queries.ts", root), "utf8");
  assert.match(src, /toPublicVehicleCard/);
  assert.match(src, /ensureShopperReady/);
  assert.doesNotMatch(src, /await applyUsdCadPrices\(sql\);\s*return await loadInventoryPage/);
});
