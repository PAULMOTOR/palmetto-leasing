/**
 * Numeric shopper search: q=812 and model=911 must survive URL parsing
 * and match title / model / version / trim only.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

function compile(rel, rewrite = (s) => s) {
  const src = rewrite(read(rel));
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(root, "scripts/.tmp-inventory-search-"));
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
const write = (name, rel, rewrite) => writeFileSync(join(dir, name), compile(rel, rewrite));

write("calc.mjs", "src/lib/leasing/calc.ts");
write("makes.mjs", "src/lib/leasing/makes.ts");
write("gallery.mjs", "src/lib/leasing/gallery.ts");
write("types.mjs", "src/lib/leasing/types.ts", (s) => s.replaceAll('from "./gallery"', 'from "./gallery.mjs"'));
write("vehicle-label.mjs", "src/lib/leasing/vehicle-label.ts", (s) =>
  s.replaceAll('from "./makes"', 'from "./makes.mjs"'),
);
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

const query = await import(pathToFileURL(join(dir, "inventory-query.mjs")).href);
const search = await import(pathToFileURL(join(dir, "inventory-search.mjs")).href);

const ferrari812 = {
  year: 2022,
  make: "Ferrari",
  model: "812",
  trim: "Competizione",
  mileage: 8120,
  price_cents: 449999500,
  vin: "ZFF812XXXXXXXX812",
};
const ferrari812gts = {
  year: 2021,
  make: "Ferrari",
  model: "812GTS",
  trim: "GTS",
  mileage: 1200,
  price_cents: 50000000,
  vin: "ZFFAAAA",
};
const ferrari296 = {
  year: 2024,
  make: "Ferrari",
  model: "296",
  trim: "GTB",
};
const ferrariRoma = {
  year: 2022,
  make: "Ferrari",
  model: "Roma",
  trim: "",
  mileage: 812,
  price_cents: 81200000,
  vin: "ZFF812ROMA",
};
const porsche911 = {
  year: 2018,
  make: "Porsche",
  model: "911",
  trim: "GT3",
};
const porsche911rs = {
  year: 2024,
  make: "Porsche",
  model: "911",
  trim: "GT3 RS",
};
const porsche718 = {
  year: 2024,
  make: "Porsche",
  model: "718",
  trim: "Spyder RS",
};
const mclaren720 = {
  year: 2019,
  make: "McLaren",
  model: "720S",
  trim: "Performance",
};

test("URL search keeps digit-only q and model values that JSON.parse turns into numbers", () => {
  assert.equal(search.parseInventorySearch({ q: 812 }).q, "812");
  assert.equal(search.parseInventorySearch({ q: "812" }).q, "812");
  assert.equal(search.parseInventorySearch({ q: 296 }).q, "296");
  assert.equal(search.parseInventorySearch({ make: "Porsche", model: 911 }).model, "911");
  assert.equal(search.parseInventorySearch({ make: "Porsche", model: "911" }).model, "911");
  assert.equal(search.parseInventorySearch({ q: "296 GTB" }).q, "296 GTB");
  assert.equal(search.parseInventorySearch({ q: "720S" }).q, "720S");
  assert.equal(search.parseInventorySearch({ q: "GT3 RS" }).q, "GT3 RS");
  assert.equal(search.parseInventorySearch({ make: "Porsche", q: "GT" }).q, "GT");
});

test("listVehicles accepts numeric q and model instead of dropping them", () => {
  const src = read("src/lib/leasing/queries.ts");
  assert.match(src, /optionalSearchText/);
  assert.match(src, /q: optionalSearchText/);
  assert.match(src, /model: optionalSearchText/);
});

test("view=buy survives parse and stays on inventorySearchParams", () => {
  const parsed = search.parseInventorySearch({ view: "buy", make: "Porsche", q: 812 });
  assert.equal(parsed.view, "buy");
  assert.equal(parsed.make, "Porsche");
  assert.equal(parsed.q, "812");
  assert.equal(search.inventorySearchParams(parsed).view, "buy");
});

test("shopper routes share parseInventorySearch, including French /fr when present", () => {
  assert.match(read("src/routes/_shopper.tsx"), /validateSearch:\s*parseInventorySearch/);
  const french = join(root, "src/routes/fr._shopper.tsx");
  if (existsSync(french)) {
    assert.match(read("src/routes/fr._shopper.tsx"), /validateSearch:\s*parseInventorySearch/);
  }
});

test("q=812 matches 812 titles, models, and prefixes, not mileage price or VIN", () => {
  assert.equal(query.vehicleMatchesQuery(ferrari812, "812"), true);
  assert.equal(query.vehicleMatchesQuery(ferrari812gts, "812"), true);
  assert.equal(query.vehicleMatchesQuery({ ...ferrari812, model: "812 Superfast", trim: "" }, "812"), true);
  assert.equal(query.vehicleMatchesQuery(ferrariRoma, "812"), false);
  assert.equal(query.vehicleMatchesQuery(ferrari296, "812"), false);
  assert.equal(query.vehicleMatchesQuery(porsche911, "812"), false);
});

test("3-digit model queries are not treated as years", () => {
  assert.equal(query.isYearSearchToken("812"), false);
  assert.equal(query.isYearSearchToken("296"), false);
  assert.equal(query.isYearSearchToken("2022"), true);
  assert.equal(query.vehicleMatchesQuery({ year: 2022, make: "Ferrari", model: "Roma", trim: "" }, "812"), false);
  assert.equal(query.vehicleMatchesQuery({ year: 2022, make: "Ferrari", model: "Roma", trim: "" }, "2022"), true);
  assert.equal(query.vehicleMatchesQuery({ year: 2018, make: "Ferrari", model: "Roma", trim: "" }, "2022"), false);
});

test("model=911 matches only 911 models", () => {
  assert.equal(query.vehicleMatchesModel(porsche911, "911"), true);
  assert.equal(query.vehicleMatchesModel(porsche911, 911), true);
  assert.equal(query.vehicleMatchesModel({ ...porsche911, model: "911 GT3" }, "911"), true);
  assert.equal(query.vehicleMatchesModel(porsche718, "911"), false);
  assert.equal(query.vehicleMatchesModel(porsche718, "718"), true);
});

test("mixed keyword queries match every token", () => {
  assert.equal(query.vehicleMatchesQuery(ferrari296, "296 GTB"), true);
  assert.equal(query.vehicleMatchesQuery(ferrari812, "296 GTB"), false);
  assert.equal(query.vehicleMatchesQuery(mclaren720, "720S"), true);
  assert.equal(query.vehicleMatchesQuery(porsche911rs, "GT3 RS"), true);
  assert.equal(query.vehicleMatchesQuery(porsche911, "GT3 RS"), false);
  assert.equal(query.vehicleMatchesQuery(porsche911, "GT"), true);
  assert.equal(query.vehicleMatchesQuery(porsche718, "GT"), false);
});
