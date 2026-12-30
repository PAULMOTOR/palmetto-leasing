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
    assert.match(src, /rel: "preload", as: "image"/);
  }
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
