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

const dir = mkdtempSync(join(tmpdir(), "new-exotic-inventory-"));
const files = [
  ["makes.mjs", "src/lib/leasing/makes.ts"],
  ["vehicle-label.mjs", "src/lib/leasing/vehicle-label.ts"],
  ["types.mjs", "src/lib/leasing/types.ts"],
  ["gallery.mjs", "src/lib/leasing/gallery.ts"],
  ["thumb-source.mjs", "src/lib/imagine/thumb-source.ts"],
  ["inventory-query.mjs", "src/lib/leasing/inventory-query.ts"],
  ["screening.mjs", "src/lib/leasing/screening.ts"],
  ["new-exotic.mjs", "src/lib/leasing/new-exotic.ts"],
  ["inventory.mjs", "src/lib/leasing/new-exotic-inventory.ts"],
];

// Compile only the pure selector by stubbing heavy imports.
writeFileSync(
  join(dir, "inventory.mjs"),
  compile("src/lib/leasing/new-exotic-inventory.ts", (s) =>
    s
      .replace('from "./makes"', 'from "./makes.mjs"')
      .replace('from "./inventory-query"', 'from "./query.mjs"')
      .replace('from "./screening"', 'from "./screening.mjs"')
      .replace('from "@/lib/imagine/thumb-source"', 'from "./thumb.mjs"')
      .replace('from "./new-exotic"', 'from "./brand.mjs"'),
  ),
);
writeFileSync(join(dir, "makes.mjs"), compile("src/lib/leasing/makes.ts"));
writeFileSync(
  join(dir, "query.mjs"),
  `export function vehicleMatchesModel(car, model) {
    const hay = String(car.model || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    const want = String(model || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    return Boolean(want) && hay.includes(want);
  }`,
);
writeFileSync(
  join(dir, "screening.mjs"),
  `export function screeningFromVehicle(car) {
    return { tier: Number(car.price_cents) >= 40000000 ? "A" : "B" };
  }`,
);
writeFileSync(
  join(dir, "thumb.mjs"),
  `export function isPhotographedStudioTile(row) {
    return String(row.thumbnail_url || "").startsWith("data:image/") && row.thumbnail_source === "photographed";
  }`,
);
writeFileSync(
  join(dir, "brand.mjs"),
  `export const NEW_EXOTIC_BRANDS = [
    { slug: "mclaren", name: "McLaren" },
    { slug: "aston-martin", name: "Aston Martin" },
    { slug: "rolls-royce", name: "Rolls-Royce" },
    { slug: "ferrari", name: "Ferrari" },
    { slug: "lamborghini", name: "Lamborghini" },
    { slug: "bentley", name: "Bentley" },
  ];
  export function brandName(slug) {
    return NEW_EXOTIC_BRANDS.find((b) => b.slug === slug)?.name || "";
  }`,
);

const inv = await import(pathToFileURL(join(dir, "inventory.mjs")).href);

const cars = [
  {
    id: "rr-ghost",
    year: 2026,
    make: "Rolls-Royce",
    model: "Ghost",
    mileage: 40,
    price_cents: 52000000,
    monthly_payment_cents: 620000,
    thumbnail_url: "data:image/jpeg;base64,xx",
    thumbnail_source: "photographed",
  },
  {
    id: "rr-cullinan",
    year: 2025,
    make: "Rolls-Royce",
    model: "Cullinan",
    mileage: 120,
    price_cents: 61000000,
    monthly_payment_cents: 710000,
    thumbnail_url: "https://example.com/cullinan.jpg",
    thumbnail_source: "dealer",
  },
  {
    id: "rr-old",
    year: 2024,
    make: "Rolls-Royce",
    model: "Phantom",
    mileage: 1800,
    price_cents: 48000000,
    monthly_payment_cents: 500000,
    thumbnail_url: "data:image/jpeg;base64,xx",
    thumbnail_source: "photographed",
  },
  {
    id: "ferrari-296",
    year: 2026,
    make: "Ferrari",
    model: "296 GTB",
    mileage: 80,
    price_cents: 43000000,
    monthly_payment_cents: 540000,
    thumbnail_url: "data:image/jpeg;base64,xx",
    thumbnail_source: "photographed",
  },
];

test("new stock prefers a studio tile and the highest tier A price", () => {
  const picked = inv.selectNewExoticLanding({ cars, brand: "rolls-royce", year: 2026 });
  assert.equal(picked.rule, "new");
  assert.equal(picked.count, 2);
  assert.equal(picked.hero.id, "rr-ghost");
  assert.equal(picked.fromMonthlyCents, 620000);
  assert.equal(picked.cars[0].id, "rr-cullinan");
  assert.equal(picked.brandCounts["rolls-royce"], 2);
  assert.equal(picked.brandCounts.ferrari, 1);
});

test("model keyword filters the grid and falls back to the brand", () => {
  const cullinan = inv.selectNewExoticLanding({
    cars,
    brand: "rolls-royce",
    model: "Cullinan",
    year: 2026,
  });
  assert.equal(cullinan.count, 1);
  assert.equal(cullinan.hero.id, "rr-cullinan");
  const missing = inv.selectNewExoticLanding({
    cars,
    brand: "rolls-royce",
    model: "Spectre",
    year: 2026,
  });
  assert.equal(missing.count, 2);
  assert.equal(missing.model, "");
  assert.equal(inv.parseNewExoticModel("new rolls-royce cullinan lease").model, "Cullinan");
  assert.equal(inv.parseNewExoticModel("296", "ferrari").model, "296");
});

test("recent fallback applies when a brand has no new stock", () => {
  const recentOnly = cars.filter((car) => car.id === "rr-old");
  const picked = inv.selectNewExoticLanding({ cars: recentOnly, brand: "rolls-royce", year: 2026 });
  assert.equal(picked.rule, "recent");
  assert.equal(picked.hero.id, "rr-old");
  const none = inv.selectNewExoticLanding({ cars: [], brand: "bentley", year: 2026 });
  assert.equal(none.rule, "none");
  assert.equal(none.hero, null);
});
