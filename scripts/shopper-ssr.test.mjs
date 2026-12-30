/**
 * Home, French home, buy view, and vehicle pages server-render inventory.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("shopper layouts load the first inventory page on the server", () => {
  for (const rel of ["src/routes/_shopper.tsx", "src/routes/fr._shopper.tsx"]) {
    const src = read(rel);
    assert.match(src, /loadShopperPage/);
    assert.match(src, /initialInventory=\{data\.inventory\}/);
    assert.match(src, /shopperPreloadLink/);
    assert.match(src, /rel: "preload"|preload\.rel|preload \? \[preload\]/);
  }
});

test("first-tile preload uses the AVIF srcset instead of the original JPEG", () => {
  const loader = read("src/lib/leasing/shopper-loader.ts");
  assert.match(loader, /tileDeliveryUrl\(href, 1024, "avif"\)/);
  assert.match(loader, /imageSrcSet: tileSrcSet\(href, "avif"\)/);
  assert.match(loader, /imageSizes: TILE_LARGE_SIZES/);
  assert.doesNotMatch(loader, /href: href,/);
});

test("inventory page hydrates from server data and does not refetch on open slug", () => {
  const src = read("src/components/inventory/inventory-page.tsx");
  assert.match(src, /initialInventory/);
  assert.match(src, /writeInventoryClientCache/);
  assert.match(src, /readInventoryClientCache/);
  assert.match(src, /page: page \+ 1/);
  assert.doesNotMatch(src, /\[dealer, year, make, model, monthly, price, q, sort, page, pageSize, tier, openSlug\]/);
});

test("root document self-hosts Inter instead of Google Fonts", () => {
  const root = read("src/routes/__root.tsx");
  const css = read("src/styles.css");
  assert.doesNotMatch(root, /fonts\.googleapis\.com/);
  assert.match(root, /\/fonts\/inter-latin\.woff2/);
  assert.match(css, /font-display:\s*swap/);
  assert.match(css, /Inter/);
});
