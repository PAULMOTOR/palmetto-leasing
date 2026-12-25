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

const dir = mkdtempSync(join(tmpdir(), "shopper-viewport-"));
writeFileSync(join(dir, "shopper-viewport.mjs"), compile("src/lib/leasing/shopper-viewport.ts"));
const { readShopperViewport, shopperGridColumns } = await import(
  pathToFileURL(join(dir, "shopper-viewport.mjs")).href
);

test("phone portrait uses the quote sheet and a single column", () => {
  const vp = readShopperViewport(390, 844);
  assert.equal(vp.phone, true);
  assert.equal(vp.short, false);
  assert.equal(vp.sheet, true);
  assert.equal(shopperGridColumns(390, 844), 1);
  assert.equal(shopperGridColumns(390, 844, "grid"), 2);
});

test("iPhone landscape is a short sheet viewport with a multi-column grid", () => {
  for (const [w, h] of [
    [844, 390],
    [932, 430],
  ]) {
    const vp = readShopperViewport(w, h);
    assert.equal(vp.short, true, `${w}x${h} short`);
    assert.equal(vp.sheet, true, `${w}x${h} sheet`);
    assert.equal(shopperGridColumns(w, h), 3, `${w}x${h} columns`);
  }
});

test("desktop keeps the in-place card and three columns", () => {
  const vp = readShopperViewport(1280, 800);
  assert.equal(vp.sheet, false);
  assert.equal(vp.short, false);
  assert.equal(shopperGridColumns(1280, 800), 3);
  assert.equal(shopperGridColumns(1280, 800, "grid"), 3);
});

test("narrow tablet compact grid uses three columns", () => {
  assert.equal(shopperGridColumns(768, 1024), 2);
  assert.equal(shopperGridColumns(768, 1024, "grid"), 3);
});

test("shopper quote UI uses a sheet, quote-first order, and height-based chrome", () => {
  const page = read("src/components/inventory/inventory-page.tsx");
  const card = read("src/components/inventory/vehicle-card.tsx");
  const pill = read("src/components/inventory/province-select.tsx");
  const sheet = read("src/components/inventory/quote-sheet.tsx");
  const header = read("src/components/layout/header.tsx");
  const css = read("src/styles.css");

  assert.match(page, /QuoteSheet/);
  assert.match(page, /viewport\.sheet/);
  assert.match(page, /innerHeight <= 500/);
  assert.match(page, /grid-cols-3 gap-3/);
  assert.match(sheet, /data-quote-sheet-handle/);
  assert.match(sheet, /document\.body\.style\.overflow = "hidden"/);
  assert.match(card, /presentation\?: "inline" \| "sheet"/);
  assert.match(card, /t\("vehicleDetails"\)/);
  assert.match(card, /t\("showDetails"\)/);
  assert.match(card, /t\("hideDetails"\)/);
  assert.match(card, /scrollbar-width:none/);
  assert.match(card, /data-quote-gallery/);
  assert.match(card, /km · /);
  assert.match(card, /t\("totalWithTax"\)/);
  assert.match(card, /t\("applyNow"\)/);
  assert.match(card, /‹/);
  assert.match(card, /t\("back"\)/);
  assert.match(pill, /chooseProvince/);
  assert.match(card, /t\("pickProvince"\)/);
  assert.match(card, /ProvincePill/);
  assert.doesNotMatch(card, /Close\n            <\/button>\n            <button[\s\S]*Apply now/);
  assert.match(header, /innerHeight <= 500/);
  assert.match(css, /max-height: 500px/);
  assert.match(css, /@custom-variant short/);
});
