import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = new URL("..", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), "utf8");

function compile(rel) {
  return ts.transpileModule(read(rel), {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "shopper-view-mode-"));
writeFileSync(join(dir, "shopper-view-mode.mjs"), compile("src/lib/leasing/shopper-view-mode.ts"));
const mode = await import(pathToFileURL(join(dir, "shopper-view-mode.mjs")).href);

test("view mode defaults to large and remembers grid", () => {
  assert.equal(mode.parseShopperViewMode(null), "large");
  assert.equal(mode.parseShopperViewMode("grid"), "grid");
  assert.equal(mode.parseShopperViewMode("large"), "large");
  assert.equal(mode.shopperViewToggleVisible(390), true);
  assert.equal(mode.shopperViewToggleVisible(768), true);
  assert.equal(mode.shopperViewToggleVisible(1024), false);
  assert.equal(mode.defaultShopperViewMode({ width: 390, height: 844 }), "large");
  assert.equal(mode.defaultShopperViewMode({ brandLanding: true, width: 390, height: 844 }), "grid");
  assert.equal(mode.defaultShopperViewMode({ width: 844, height: 390 }), "grid");
  assert.equal(mode.defaultShopperViewMode({ saved: "large", brandLanding: true, width: 390, height: 844 }), "large");
  assert.equal(mode.defaultShopperViewMode({ saved: "large", width: 844, height: 390 }), "large");
});

test("inventory grid exposes the phone view toggle, hint, and GA event", () => {
  const page = read("src/components/inventory/inventory-page.tsx");
  const card = read("src/components/inventory/vehicle-card.tsx");
  const events = read("src/lib/analytics/events.ts");
  const copy = read("src/lib/i18n/copy.ts");
  const store = read("src/lib/leasing/shopper-view-mode.ts");
  assert.match(page, /aria-label=\{largeLabel\}/);
  assert.match(page, /aria-label=\{gridLabel\}/);
  assert.match(store, /palmetto_shopper_view_mode/);
  assert.match(store, /palmetto_shopper_view_hint_seen/);
  assert.match(store, /palmetto_shopper_view_hint_large_seen/);
  assert.match(page, /viewToggleHint/);
  assert.match(page, /viewToggleHintLarge/);
  assert.match(page, /trackViewToggle/);
  assert.match(page, /initial: true/);
  assert.match(page, /compact=\{compactCards\}/);
  assert.match(card, /compact = false/);
  assert.match(card, /line-clamp-2/);
  assert.match(events, /view_toggle/);
  assert.match(events, /mode/);
  assert.match(copy, /Tap here to see more cars at once/);
  assert.match(copy, /Touchez ici pour voir plus de voitures/);
  assert.match(copy, /Tap here for bigger photos/);
  assert.match(copy, /Touchez ici pour de plus grandes photos/);
});
