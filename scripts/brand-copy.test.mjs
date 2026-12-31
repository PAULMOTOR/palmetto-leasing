import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("..", import.meta.url);
const consumerFiles = [
  "src/routes/_shopper.tsx",
  "src/routes/_shopper.index.tsx",
  "src/components/inventory/inventory-page.tsx",
  "src/routes/how-it-works.tsx",
  "src/routes/__root.tsx",
  "src/routes/_shopper.vehicle.$slug.tsx",
  "src/components/inventory/vehicle-not-found.tsx",
  "src/components/layout/header.tsx",
  "src/components/layout/footer.tsx",
  "src/components/shopper/faq-page.tsx",
  "src/components/shopper/why-lease-page.tsx",
  "src/components/shopper/collector-car-leasing-page.tsx",
  "src/routes/collector-car-leasing.tsx",
  "src/components/shopper/new-exotic-page.tsx",
  "src/components/inventory/vehicle-card.tsx",
  "src/components/inventory/lease-quote-panel.tsx",
  "src/router.tsx",
];

test("consumer copy drops 1918 heritage and division lockup", () => {
  for (const file of consumerFiles) {
    const text = readFileSync(new URL(file, root), "utf8");
    assert.equal(/1918/.test(text), false, `${file} still mentions 1918`);
    assert.equal(/division of Paul Motor/i.test(text), false, `${file} still uses division lockup`);
    if (file.endsWith("header.tsx")) {
      assert.equal(/POWERED_BY_LINE|Powered by|Propulsé par/.test(text), false, "header should not show powered-by");
      assert.equal(/Paul Motor/.test(text), false, "header should not mention Paul Motor");
    } else if (file.endsWith("footer.tsx")) {
      assert.match(text, /LEGAL_LESSOR_LINE/);
      assert.equal(/Paul Motor/.test(text), false, "footer should use the legal-lessor constant");
    } else {
      assert.equal(/paul motor/i.test(text), false, `${file} still mentions Paul Motor`);
    }
  }
});

test("shopper FAQ answers do not name Paul Motor", () => {
  const copy = readFileSync(new URL("src/lib/i18n/copy.ts", root), "utf8");
  const faq = readFileSync(new URL("src/components/shopper/faq-page.tsx", root), "utf8");
  assert.equal(/faqA6: "Call \(514\) 767-0126 or write to Paul Motor/.test(copy), false);
  assert.equal(/faqA6Closed: "Write to Paul Motor/.test(copy), false);
  assert.equal(/écrivez à Paul Motor|Écrivez à Paul Motor/.test(copy), false);
  assert.match(copy, /faqA6: "Call \(514\) 767-0126 or write to 4009 Rue Verdun/);
  assert.match(copy, /faqA6Closed: "Write to 4009 Rue Verdun/);
  assert.match(faq, /faqA6/);
  assert.match(faq, /faqA6Closed/);
});

test("Paul Motor lines live in config constants", () => {
  const brand = readFileSync(new URL("src/lib/brand.ts", root), "utf8");
  const header = readFileSync(new URL("src/components/layout/header.tsx", root), "utf8");
  const footer = readFileSync(new URL("src/components/layout/footer.tsx", root), "utf8");
  assert.match(brand, /export const POWERED_BY_LINE = "Powered by Paul Motor Leasing"/);
  assert.match(brand, /export const LEGAL_LESSOR_LINE = "Leases are provided by Paul Motor Leasing"/);
  assert.equal(/POWERED_BY_LINE/.test(header), false);
  assert.match(footer, /LEGAL_LESSOR_LINE/);
});
