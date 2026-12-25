/**
 * Holiday phone-line switch and shopper call CTA hiding.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = new URL("..", import.meta.url);
function compile(rel) {
  return ts.transpileModule(readFileSync(new URL(rel, root), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "phone-line-"));
writeFileSync(join(dir, "contact.mjs"), compile("src/lib/leasing/contact.ts"));
const contact = await import(pathToFileURL(join(dir, "contact.mjs")).href);

const saved = {
  PHONE_LINE: process.env.PHONE_LINE,
  PHONE_HIDDEN_UNTIL: process.env.PHONE_HIDDEN_UNTIL,
};

function restoreEnv() {
  if (saved.PHONE_LINE == null) delete process.env.PHONE_LINE;
  else process.env.PHONE_LINE = saved.PHONE_LINE;
  if (saved.PHONE_HIDDEN_UNTIL == null) delete process.env.PHONE_HIDDEN_UNTIL;
  else process.env.PHONE_HIDDEN_UNTIL = saved.PHONE_HIDDEN_UNTIL;
}

test.afterEach(restoreEnv);

test("phone line stays closed until 4 Jan 2027 midnight Toronto", () => {
  delete process.env.PHONE_LINE;
  delete process.env.PHONE_HIDDEN_UNTIL;
  assert.equal(contact.isPhoneLineOpen(new Date("2026-12-25T12:00:00-05:00")), false);
  assert.equal(contact.isPhoneLineOpen(new Date("2027-01-03T23:59:59-05:00")), false);
  assert.equal(contact.isPhoneLineOpen(new Date("2027-01-04T00:00:00-05:00")), true);
  assert.equal(contact.isPhoneLineOpen(new Date("2027-01-04T09:00:00-05:00")), true);
});

test("PHONE_LINE force flag overrides the calendar", () => {
  delete process.env.PHONE_HIDDEN_UNTIL;
  process.env.PHONE_LINE = "on";
  assert.equal(contact.isPhoneLineOpen(new Date("2026-12-25T12:00:00-05:00")), true);
  process.env.PHONE_LINE = "off";
  assert.equal(contact.isPhoneLineOpen(new Date("2027-01-05T12:00:00-05:00")), false);
});

test("PHONE_HIDDEN_UNTIL overrides the default reopen instant", () => {
  delete process.env.PHONE_LINE;
  process.env.PHONE_HIDDEN_UNTIL = "2027-01-10T00:00:00-05:00";
  assert.equal(contact.isPhoneLineOpen(new Date("2027-01-04T00:00:00-05:00")), false);
  assert.equal(contact.isPhoneLineOpen(new Date("2027-01-10T00:00:00-05:00")), true);
});

test("shopper chrome hides call CTAs through the shared helper", () => {
  const files = [
    "src/components/layout/header.tsx",
    "src/components/layout/footer.tsx",
    "src/components/inventory/inventory-page.tsx",
    "src/components/shopper/heritage-page.tsx",
    "src/components/legal/contact-copy.tsx",
    "src/routes/contact.tsx",
    "src/routes/how-it-works.tsx",
    "src/lib/analytics/events.ts",
  ];
  for (const file of files) {
    const text = readFileSync(new URL(file, root), "utf8");
    assert.match(text, /isPhoneLineOpen/, `${file} should gate phone UI`);
  }
  const header = readFileSync(new URL("src/components/layout/header.tsx", root), "utf8");
  assert.equal(/POWERED_BY_LINE|Powered by Paul Motor|Propulsé par/.test(header), false);
  const quote = readFileSync(new URL("src/components/inventory/vehicle-card.tsx", root), "utf8");
  const exotic = readFileSync(new URL("src/components/shopper/new-exotic-page.tsx", root), "utf8");
  const contact = readFileSync(new URL("src/routes/contact.tsx", root), "utf8");
  const copy = readFileSync(new URL("src/lib/i18n/copy.ts", root), "utf8");
  for (const text of [quote, exotic, contact, copy]) {
    assert.equal(/HolidayClosureNote|holidayClosureNote|holidays until January 4|congé jusqu/.test(text), false);
  }
});
