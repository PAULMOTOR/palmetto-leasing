/**
 * Email-me-this-quote: validation, CRM body format, shopper mail, homepage copy.
 */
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

const dir = mkdtempSync(join(tmpdir(), "quote-email-"));
const write = (name, rel, rewrite) => writeFileSync(join(dir, name), compile(rel, rewrite));

write("locale.mjs", "src/lib/i18n/locale.ts");
write("copy.mjs", "src/lib/i18n/copy.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"'));
write("format.mjs", "src/lib/i18n/format.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"'));
write("contact.mjs", "src/lib/leasing/contact.ts");
write("legal.mjs", "src/lib/leasing/legal.ts", (s) =>
  s
    .replaceAll('from "@/lib/brand"', 'from "./brand.mjs"')
    .replaceAll('from "@/lib/leasing/contact"', 'from "./contact.mjs"'),
);
writeFileSync(join(dir, "brand.mjs"), "export const LEGAL_LESSOR_LINE = 'Leases are provided by Paul Motor Leasing';\n");
write("gallery.mjs", "src/lib/leasing/gallery.ts");
write("thumb-url.mjs", "src/lib/leasing/thumb-url.ts", (s) =>
  s.replaceAll('from "@/lib/leasing/gallery"', 'from "./gallery.mjs"'),
);
write("vehicle-path.mjs", "src/lib/leasing/vehicle-path.ts");
write(
  "quote-email.mjs",
  "src/lib/leasing/quote-email.ts",
  (s) =>
    s
      .replaceAll('from "./contact"', 'from "./contact.mjs"')
      .replaceAll('from "./thumb-url"', 'from "./thumb-url.mjs"')
      .replaceAll('from "./vehicle-path"', 'from "./vehicle-path.mjs"')
      .replaceAll('from "@/lib/i18n/format"', 'from "./format.mjs"')
      .replaceAll('from "@/lib/i18n/locale"', 'from "./locale.mjs"')
      .replaceAll('from "./legal"', 'from "./legal.mjs"')
      .replaceAll('from "@/lib/i18n/copy"', 'from "./copy.mjs"'),
);

const quoteEmail = await import(pathToFileURL(join(dir, "quote-email.mjs")).href);

const sample = {
  id: "qe-test",
  language: "en",
  firstName: "Alex",
  lastName: "Tremblay",
  email: "alex@example.com",
  phone: "5145550100",
  vehicleId: "car-1",
  vehicleSlug: "ferrari-roma",
  vehicleLabel: "2022 Ferrari Roma",
  dealerName: "Ferrari of Vancouver",
  dealerSlug: "ferrari-vancouver",
  stockNumber: "R1234",
  vin: "ZFFABC12345678901",
  priceCents: 32_000_000,
  termMonths: 37,
  kmPerYear: 6000,
  downPaymentCents: 6_400_000,
  downPaymentRate: 0.2,
  province: "QC",
  monthlyCents: 412345,
  monthlyWithTaxCents: 474000,
  residualCents: 16_640_000,
  pageUrl: "https://www.palmettoleasing.com/vehicle/ferrari-roma",
  carUrl: "https://www.palmettoleasing.com/vehicle/ferrari-roma",
  attribution: {
    lastTouch: { gclid: "abc", utm_source: "google", utm_medium: "cpc", utm_campaign: "brand" },
  },
};

test("quote email validation requires email, consent, and province; names are optional together", () => {
  assert.equal(quoteEmail.validateQuoteEmail({ ...sample, consentContact: true, vehicleId: "car-1" }).ok, true);
  assert.equal(
    quoteEmail.validateQuoteEmail({
      vehicleId: "car-1",
      firstName: "",
      lastName: "",
      email: "alex@example.com",
      consentContact: true,
      province: "QC",
      termMonths: 37,
      downPaymentRate: 0.2,
      kmPerYear: 6000,
      language: "en",
    }).ok,
    true,
  );
  assert.equal(
    quoteEmail.validateQuoteEmail({
      vehicleId: "car-1",
      firstName: "",
      lastName: "Tremblay",
      email: "alex@example.com",
      consentContact: true,
      province: "QC",
      termMonths: 37,
      downPaymentRate: 0.2,
      kmPerYear: 6000,
      language: "en",
    }).ok,
    false,
  );
  assert.equal(
    quoteEmail.validateQuoteEmail({
      vehicleId: "car-1",
      firstName: "Alex",
      lastName: "",
      email: "alex@example.com",
      consentContact: true,
      province: "QC",
      termMonths: 37,
      downPaymentRate: 0.2,
      kmPerYear: 6000,
      language: "en",
    }).error,
    "Enter both first and last name, or leave both blank",
  );
  assert.equal(
    quoteEmail.validateQuoteEmail({
      vehicleId: "car-1",
      firstName: "Alex",
      lastName: "Tremblay",
      email: "alex@example.com",
      consentContact: false,
      province: "QC",
      termMonths: 37,
      downPaymentRate: 0.2,
      kmPerYear: 6000,
      language: "en",
    }).error,
    "Email consent required",
  );
});

test("CRM fallback email uses the simplified labelled lines and no VIN", () => {
  const source = readFileSync(new URL("src/lib/leasing/quote-email.functions.ts", root), "utf8");
  assert.match(source, /deliverSoftLead/);
  assert.doesNotMatch(source, /formatQuoteLeadCrmEmail/);
});

test("staff alert email stays nicely formatted and separate from CRM intake", () => {
  const rendered = quoteEmail.renderQuoteAlertEmail(sample);
  assert.equal(rendered.subject, "[Palmetto Quote] 2022 Ferrari Roma — Alex Tremblay");
  assert.match(rendered.text, /not a credit application/);
  assert.match(rendered.html, /<table/);
  assert.match(rendered.text, /Stock: R1234/);
  assert.match(rendered.text, /VIN: ZFFABC12345678901/);
});

test("shopper quote email hides the phone while the holiday line is closed", () => {
  const closed = quoteEmail.renderShopperQuoteEmail(sample, { phoneLineOpen: false });
  assert.match(closed.subject, /Your Palmetto quote/);
  assert.match(closed.text, /Monthly before tax/);
  assert.match(closed.text, /Monthly with tax/);
  assert.match(closed.text, /Residual/);
  assert.match(closed.text, /View this car/);
  assert.match(closed.text, /Estimates only, on approved credit/);
  assert.doesNotMatch(closed.text, /514/);
  assert.doesNotMatch(closed.html, /514/);
  const open = quoteEmail.renderShopperQuoteEmail(sample, { phoneLineOpen: true });
  assert.match(open.text, /\(514\) 767-0126/);
});

test("CRM intake and staff alerts use separate recipient lists", () => {
  assert.deepEqual(quoteEmail.parseQuoteCrmRecipients("client@paulmotorcompany.com"), [
    "client@paulmotorcompany.com",
  ]);
  assert.deepEqual(
    quoteEmail.parseQuoteAlertRecipients(
      "jeremy@example.com, guillaume@example.com, client@paulmotorcompany.com",
      "client@paulmotorcompany.com",
    ),
    ["jeremy@example.com", "guillaume@example.com"],
  );
});

test("homepage hero and quote panel carry the new shopper copy", () => {
  const page = readFileSync(new URL("src/components/inventory/inventory-page.tsx", root), "utf8");
  const card = readFileSync(new URL("src/components/inventory/vehicle-card.tsx", root), "utf8");
  const copy = readFileSync(new URL("src/lib/i18n/copy.ts", root), "utf8");
  const events = readFileSync(new URL("src/lib/analytics/events.ts", root), "utf8");
  assert.doesNotMatch(page, /heroKicker|questionsOnline|SECURE APPLICATION/);
  assert.match(page, /carsOfCatalog/);
  assert.match(page, /text-\[1\.05rem\]/);
  assert.match(copy, /emailQuote: "Email me this quote"/);
  assert.match(copy, /emailQuote: "M’envoyer cette estimation"/);
  assert.match(copy, /carsOfCatalog: "\{shown\} of \{total\} cars"/);
  assert.match(copy, /carsOfCatalog: "\{shown\} sur \{total\} voitures"/);
  assert.match(card, /emailQuote/);
  assert.match(card, /EmailQuoteForm/);
  assert.match(events, /save_quote_submit/);
  assert.match(events, /save_quote_open/);
  assert.match(events, /gadsLabelSaveQuote/);
  assert.match(events, /gadsLabelQuoteOpen/);
});

test("email-only shopper quote greets without a blank name", () => {
  const rendered = quoteEmail.renderShopperQuoteEmail({ ...sample, firstName: "", lastName: "" }, { phoneLineOpen: false });
  assert.match(rendered.text, /^Hi,/m);
  assert.doesNotMatch(rendered.text, /Hi ,/);
  const french = quoteEmail.renderShopperQuoteEmail(
    { ...sample, language: "fr", firstName: "", lastName: "" },
    { phoneLineOpen: false },
  );
  assert.match(french.text, /^Bonjour,/m);
  assert.match(french.text, /crédit-bail/);
  assert.doesNotMatch(french.text, /\blocation\b/i);
});

test("email-me-this-quote form needs email, keeps optional names, and drops phone", () => {
  const form = readFileSync(new URL("src/components/inventory/email-quote-form.tsx", root), "utf8");
  const copy = readFileSync(new URL("src/lib/i18n/copy.ts", root), "utf8");
  const card = readFileSync(new URL("src/components/inventory/vehicle-card.tsx", root), "utf8");
  assert.match(form, /type="email" required/);
  assert.match(form, /firstNameOptional/);
  assert.match(form, /lastNameOptional/);
  assert.doesNotMatch(form, /phoneOptional/);
  assert.doesNotMatch(form, /setPhone/);
  assert.match(form, /trackSaveQuoteOpen/);
  assert.match(form, /trackSaveQuote/);
  assert.match(copy, /firstNameOptional: "First name \(optional\)"/);
  assert.match(copy, /firstNameOptional: "Prénom \(facultatif\)"/);
  assert.match(copy, /emailQuote: "Email me this quote"/);
  assert.match(card, /t\("emailQuote"\)/);
  assert.match(card, /t\("applyNow"\)/);
});
