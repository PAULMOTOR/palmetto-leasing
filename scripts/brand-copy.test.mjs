import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url);
const consumerRoots = [
  "src/routes/index.tsx",
  "src/routes/inventory.tsx",
  "src/routes/how-it-works.tsx",
  "src/routes/crm.tsx",
  "src/routes/__root.tsx",
  "src/routes/vehicle",
  "src/routes/preview",
  "src/components/layout",
  "src/components/home",
  "src/components/inventory/vehicle-card.tsx",
  "src/components/inventory/inventory-catalog.tsx",
  "src/router.tsx",
];

function walk(rel) {
  const abs = new URL(rel, root);
  const st = statSync(abs);
  if (st.isFile()) return [rel];
  return readdirSync(abs).flatMap((name) => walk(join(rel, name)));
}

test("consumer pages do not market Paul Motor or 1918 heritage", () => {
  const files = consumerRoots.flatMap(walk);
  for (const file of files) {
    const text = readFileSync(new URL(file, root), "utf8");
    if (file.endsWith("header.tsx")) {
      assert.match(text, /POWERED_BY_LINE/);
      assert.equal(/Paul Motor/.test(text), false, "header should use the powered-by constant");
    } else if (file.endsWith("footer.tsx")) {
      assert.match(text, /LEGAL_LESSOR_LINE/);
      assert.equal(/Paul Motor/.test(text), false, "footer should use the legal-lessor constant");
    } else {
      assert.equal(/paul motor/i.test(text), false, `${file} still mentions Paul Motor`);
    }
    assert.equal(/1918/.test(text), false, `${file} still mentions 1918`);
    assert.equal(/est\.\s*1918/i.test(text), false, `${file} still mentions est. 1918`);
    assert.equal(/division of Paul Motor/i.test(text), false, `${file} still uses division lockup`);
  }
});

test("Paul Motor lines live in config constants", () => {
  const brand = readFileSync(new URL("src/lib/brand.ts", root), "utf8");
  const header = readFileSync(new URL("src/components/layout/header.tsx", root), "utf8");
  const footer = readFileSync(new URL("src/components/layout/footer.tsx", root), "utf8");
  assert.match(brand, /export const POWERED_BY_LINE = "Powered by Paul Motor Leasing"/);
  assert.match(brand, /export const LEGAL_LESSOR_LINE/);
  assert.match(header, /POWERED_BY_LINE/);
  assert.match(footer, /LEGAL_LESSOR_LINE/);
});
