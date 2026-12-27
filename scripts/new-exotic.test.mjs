/**
 * New-exotic quote landing: brand params, validation, copy, routing, tracking.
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

const dir = mkdtempSync(join(tmpdir(), "new-exotic-"));
writeFileSync(join(dir, "locale.mjs"), compile("src/lib/i18n/locale.ts"));
writeFileSync(join(dir, "tax.mjs"), compile("src/lib/leasing/tax.ts"));
writeFileSync(
  join(dir, "province.mjs"),
  compile("src/lib/leasing/shopper-province.ts", (s) =>
    s.replaceAll('from "./tax"', 'from "./tax.mjs"'),
  ),
);
writeFileSync(
  join(dir, "new-exotic.mjs"),
  compile("src/lib/leasing/new-exotic.ts", (s) =>
    s.replaceAll('from "./shopper-province"', 'from "./province.mjs"'),
  ),
);
writeFileSync(
  join(dir, "copy.mjs"),
  compile("src/lib/i18n/new-exotic-copy.ts", (s) =>
    s
      .replaceAll('from "./locale"', 'from "./locale.mjs"')
      .replaceAll('from "@/lib/leasing/new-exotic"', 'from "./new-exotic.mjs"'),
  ),
);
writeFileSync(
  join(dir, "paths.mjs"),
  compile("src/lib/i18n/paths.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"')),
);
writeFileSync(join(dir, "config.mjs"), compile("src/lib/analytics/config.ts"));

const exotic = await import(pathToFileURL(join(dir, "new-exotic.mjs")).href);
const copy = await import(pathToFileURL(join(dir, "copy.mjs")).href);
const paths = await import(pathToFileURL(join(dir, "paths.mjs")).href);
const config = await import(pathToFileURL(join(dir, "config.mjs")).href);

const validQuote = {
  brand: "mclaren",
  brandParam: "mclaren",
  modelTrim: "750S",
  allocationStatus: "allocation",
  dealerName: "Example dealer",
  termMonths: 36,
  kmPerYear: 12000,
  downPayment: "20%",
  leaseUse: "personal",
  province: "QC",
  timeline: "1-3",
  firstName: "Alex",
  lastName: "Tremblay",
  email: "alex@example.com",
  phone: "5145550100",
  lookingFor: "A new coupe",
  consentContact: true,
  language: "en",
};

test("brand query and hash prefill the McLaren landing", () => {
  assert.equal(exotic.parseBrandParam("mclaren"), "mclaren");
  assert.equal(exotic.parseBrandParam("Aston-Martin"), "aston-martin");
  assert.equal(exotic.brandFromLocation({ search: "?brand=mclaren&gclid=abc" }), "mclaren");
  assert.equal(exotic.brandFromLocation({ hash: "#ferrari" }), "ferrari");
  assert.equal(exotic.parseNewExoticSearch({ brand: "bentley", gclid: "abc" }).brand, "bentley");
  assert.equal(copy.newExoticHero("en", "mclaren"), "Lease a new McLaren in Canada.");
  assert.equal(copy.newExoticHero("fr", "mclaren"), "Prenez en crédit-bail une McLaren neuve au Canada.");
  assert.equal(exotic.parseBrandParam("porsche"), "porsche");
  assert.equal(exotic.parseBrandParam("g-wagon"), "g-wagon");
  assert.equal(exotic.parseBrandParam("mercedes-g"), "g-wagon");
  assert.equal(exotic.parseBrandParam("mercedes-benz-g-class"), "g-wagon");
  assert.equal(copy.newExoticHero("en", "porsche"), "Lease a new Porsche in Canada.");
  assert.equal(copy.newExoticHero("fr", "porsche"), "Prenez en crédit-bail une Porsche neuve au Canada.");
  assert.equal(copy.newExoticHero("en", "g-wagon"), "Lease a new Mercedes-Benz G-Class in Canada.");
  assert.equal(copy.newExoticHero("fr", "g-wagon"), "Prenez en crédit-bail une Mercedes-Benz G-Class neuve au Canada.");
});

test("quote validation requires province, consent, and contact details", () => {
  const ok = exotic.validateNewExoticQuote(validQuote);
  assert.equal(ok.ok, true);
  assert.equal(exotic.validateNewExoticQuote({ ...validQuote, province: "" }).ok, false);
  assert.equal(exotic.validateNewExoticQuote({ ...validQuote, consentContact: false }).ok, false);
  assert.equal(exotic.validateNewExoticQuote({ ...validQuote, email: "nope" }).ok, false);
  assert.equal(exotic.validateNewExoticQuote({ ...validQuote, downPayment: "lots" }).ok, false);
  assert.equal(exotic.validateNewExoticQuote({ ...validQuote, allocationStatus: "", timeline: "" }).ok, true);
});

test("French copy uses crédit-bail and avoids rental wording", () => {
  const french = Object.values(copy.NEW_EXOTIC_COPY.fr).join("\n");
  const english = Object.values(copy.NEW_EXOTIC_COPY.en).join("\n");
  assert.equal(/\blocation\b/i.test(french), false);
  assert.equal(/\blouer\b/i.test(french), false);
  assert.match(french, /crédit-bail/);
  assert.equal(copy.NEW_EXOTIC_COPY.en.success, "Thanks, our team will contact you shortly.");
  assert.equal(/official|5-minute|instant approval|1918/i.test(english + french), false);
  assert.equal(/Powered by Paul Motor|Propulsé par Paul Motor|Paul Motor/i.test(english + french), false);
  assert.match(copy.NEW_EXOTIC_COPY.en.hero, /Porsche or Mercedes-Benz G-Class/);
  assert.equal(/official/i.test(english + french), false);
});

test("language switch, sitemap, and indexable robots", () => {
  assert.equal(paths.equivalentPath("/lease-new?brand=mclaren&gclid=abc", "fr"), "/fr/credit-bail-neuf?brand=mclaren&gclid=abc");
  assert.equal(paths.equivalentPath("/fr/credit-bail-neuf?brand=ferrari", "en"), "/lease-new?brand=ferrari");
  assert.equal(paths.equivalentPath("/lease-new#ferrari", "fr"), "/fr/credit-bail-neuf#ferrari");
  const sitemap = readFileSync(new URL("../src/routes/sitemap[.]xml.ts", import.meta.url), "utf8");
  assert.match(sitemap, /\/lease-new/);
  assert.match(sitemap, /newExoticFrLiveFromEnv/);
  assert.match(sitemap, /\/fr\/credit-bail-neuf/);
  assert.equal(sitemap.includes("/lp/heritage"), false);
  const en = readFileSync(new URL("../src/routes/lease-new.tsx", import.meta.url), "utf8");
  const fr = readFileSync(new URL("../src/routes/fr.credit-bail-neuf.tsx", import.meta.url), "utf8");
  assert.match(en, /index,follow/);
  assert.match(fr, /index,follow/);
  assert.match(en, /hreflangLinks\("\/lease-new", "\/fr\/credit-bail-neuf"\)/);
  assert.match(fr, /getNewExoticFrLive/);
  assert.match(fr, /redirect/);
  assert.equal(exotic.parseNewExoticFrLive(""), false);
  assert.equal(exotic.parseNewExoticFrLive("true"), true);
  assert.equal(exotic.parseNewExoticFrLive("on"), true);
  const gate = readFileSync(new URL("../src/lib/leasing/new-exotic-fr.functions.ts", import.meta.url), "utf8");
  assert.match(gate, /process\.env\.NEW_EXOTIC_FR_LIVE/);
  assert.match(gate, /createServerFn/);
});

test("quote submit stays off the CRM handoff and stores a Palmetto lead", () => {
  const submit = readFileSync(new URL("../src/lib/leasing/new-exotic-quote.ts", import.meta.url), "utf8");
  assert.equal(submit.includes("handoffLeaseToCrm"), false);
  assert.match(submit, /deliverSoftLead/);
  assert.match(submit, /new_exotic_quotes/);
  assert.match(submit, /New exotic quote request|renderNewExoticQuoteEmail/);
  assert.match(submit, /palmetto_new_exotic_quote|NEW_EXOTIC_QUOTE_SOURCE/);
  const page = readFileSync(new URL("../src/components/shopper/new-exotic-page.tsx", import.meta.url), "utf8");
  assert.match(page, /attributionForLead/);
  assert.match(page, /trackQuoteOpen/);
  assert.match(page, /trackQuoteRequestSubmit/);
  assert.match(page, /enhancedConversionsAllowed/);
  assert.match(page, /transactionId: result.id/);
  assert.equal(/creditConsent|SIN|annualIncome/.test(page), false);
  assert.equal(/poweredBy|Powered by Paul Motor|Propulsé par Paul Motor/.test(page), false);
  assert.match(page, /isPhoneLineOpen/);
  assert.doesNotMatch(page, /newExoticText\(locale, "allocation"\)/);
  assert.doesNotMatch(page, /newExoticText\(locale, "timeline"\)/);
  assert.doesNotMatch(page, /QUOTE_TIMELINES/);
  assert.equal(/HolidayClosureNote|holidayClosureNote/.test(page), false);
  const header = readFileSync(new URL("../src/components/layout/header.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(header, /LanguageSwitch/);
  assert.equal(/POWERED_BY_LINE|Powered by Paul Motor|Propulsé par/.test(header), false);
  const footer = readFileSync(new URL("../src/components/layout/footer.tsx", import.meta.url), "utf8");
  assert.match(footer, /switchPath\(otherLocale\)/);
  assert.match(footer, /languageFooter/);
});

test("quote_request_submit uses the dedicated Ads label when it is set", () => {
  const events = readFileSync(new URL("../src/lib/analytics/events.ts", import.meta.url), "utf8");
  assert.match(events, /quote_request_submit/);
  assert.match(events, /gadsLabelNewExoticQuote \|\| config\.gadsLabelQuoteOpen/);
  const previousNew = process.env.VITE_GADS_LABEL_NEW_EXOTIC_QUOTE;
  const previousOpen = process.env.VITE_GADS_LABEL_QUOTE_OPEN;
  process.env.VITE_GADS_LABEL_QUOTE_OPEN = "G-ClCLmUgtQdENKWivMC";
  process.env.VITE_GADS_LABEL_NEW_EXOTIC_QUOTE = "9gjdCJX5k9QdENKWivMC";
  try {
    const cfg = config.readAnalyticsConfig();
    assert.equal(cfg.gadsLabelNewExoticQuote, "9gjdCJX5k9QdENKWivMC");
    assert.equal(cfg.gadsLabelQuoteOpen, "G-ClCLmUgtQdENKWivMC");
    assert.equal(cfg.gadsLabelNewExoticQuote || cfg.gadsLabelQuoteOpen, "9gjdCJX5k9QdENKWivMC");
  } finally {
    if (previousNew == null) delete process.env.VITE_GADS_LABEL_NEW_EXOTIC_QUOTE;
    else process.env.VITE_GADS_LABEL_NEW_EXOTIC_QUOTE = previousNew;
    if (previousOpen == null) delete process.env.VITE_GADS_LABEL_QUOTE_OPEN;
    else process.env.VITE_GADS_LABEL_QUOTE_OPEN = previousOpen;
  }
});

test("ad-lead alerts treat quote_request_submit as an instant session event", () => {
  const track = readFileSync(new URL("../src/lib/ads/track.server.ts", import.meta.url), "utf8");
  const session = readFileSync(new URL("../src/lib/ads/session.ts", import.meta.url), "utf8");
  assert.match(track, /quote_request_submit/);
  assert.match(session, /quote_request_submit/);
});
