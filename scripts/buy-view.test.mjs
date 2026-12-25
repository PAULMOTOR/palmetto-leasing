/**
 * Buy-mode inventory: ?view=buy persists, price filters/sorts, inquiry storage,
 * and the dedicated Ads conversion (value 300 CAD) without lease/apply events.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = new URL("..", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), "utf8");

function compile(rel, rewrite = (s) => s) {
  const src = rewrite(read(rel));
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(fileURLToPath(new URL(".", import.meta.url)), ".tmp-buy-view-"));
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
const write = (name, rel, rewrite) => writeFileSync(join(dir, name), compile(rel, rewrite));

write("calc.mjs", "src/lib/leasing/calc.ts");
write("inventory-query.mjs", "src/lib/leasing/inventory-query.ts", (s) =>
  s
    .replaceAll('from "./types"', 'from "./types.mjs"')
    .replaceAll('from "./vehicle-label"', 'from "./vehicle-label.mjs"'),
);
write("gallery.mjs", "src/lib/leasing/gallery.ts");
write("types.mjs", "src/lib/leasing/types.ts", (s) => s.replaceAll('from "./gallery"', 'from "./gallery.mjs"'));
write("makes.mjs", "src/lib/leasing/makes.ts");
write("vehicle-label.mjs", "src/lib/leasing/vehicle-label.ts", (s) =>
  s.replaceAll('from "./makes"', 'from "./makes.mjs"'),
);
write("price-range.mjs", "src/lib/leasing/price-range.ts");
write("inventory-search.mjs", "src/lib/leasing/inventory-search.ts", (s) =>
  s
    .replaceAll('from "@/lib/leasing/calc"', 'from "./calc.mjs"')
    .replaceAll('from "@/lib/leasing/inventory-query"', 'from "./inventory-query.mjs"')
    .replaceAll('from "@/lib/leasing/price-range"', 'from "./price-range.mjs"'),
);
write("buy-inquiry.mjs", "src/lib/leasing/buy-inquiry.ts");
write("vehicle-specs.mjs", "src/lib/leasing/vehicle-specs.ts");
write("locale.mjs", "src/lib/i18n/locale.ts");
write("copy.mjs", "src/lib/i18n/copy.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"'));
write("buy-view-head.mjs", "src/lib/leasing/buy-view-head.ts", (s) =>
  s
    .replaceAll('from "@/lib/i18n/copy"', 'from "./copy.mjs"')
    .replaceAll('from "@/lib/i18n/locale"', 'from "./locale.mjs"')
    .replaceAll('from "@/lib/leasing/inventory-search"', 'from "./inventory-search.mjs"'),
);
write("config.mjs", "src/lib/analytics/config.ts");
write("hash.mjs", "src/lib/analytics/hash.ts");
write("attribution.mjs", "src/lib/analytics/attribution.ts");
write(
  "session.mjs",
  "src/lib/ads/session.ts",
  (s) => s.replaceAll('from "@/lib/analytics/attribution"', 'from "./attribution.mjs"'),
);
write("conversions.mjs", "src/lib/analytics/conversions.ts", (s) =>
  s
    .replaceAll('from "./config"', 'from "./config.mjs"')
    .replaceAll('from "@/lib/ads/session"', 'from "./session.mjs"')
    .replaceAll('from "./attribution"', 'from "./attribution.mjs"'),
);

const search = await import(pathToFileURL(join(dir, "inventory-search.mjs")).href);
const inquiry = await import(pathToFileURL(join(dir, "buy-inquiry.mjs")).href);
const specs = await import(pathToFileURL(join(dir, "vehicle-specs.mjs")).href);
const head = await import(pathToFileURL(join(dir, "buy-view-head.mjs")).href);
const conversions = await import(pathToFileURL(join(dir, "conversions.mjs")).href);
const copy = await import(pathToFileURL(join(dir, "copy.mjs")).href);

test("view=buy is parsed and kept with existing filters", () => {
  const parsed = search.parseInventorySearch({
    view: "buy",
    make: "Porsche",
    q: 812,
    tier: "A",
    price: "400000-599999",
    sort: "mileage_asc",
    page: 2,
  });
  assert.equal(parsed.view, "buy");
  assert.equal(parsed.make, "Porsche");
  assert.equal(parsed.q, "812");
  assert.equal(parsed.tier, "A");
  assert.equal(parsed.price, "400000-599999");
  assert.equal(parsed.sort, "mileage_asc");
  assert.equal(parsed.page, 2);
  assert.deepEqual(search.inventorySearchParams(parsed), parsed);
  assert.equal(search.parseInventorySearch({ view: "lease" }).view, undefined);
  assert.equal(search.isBuyView({ view: "buy" }), true);
  assert.equal(search.isBuyView({}), false);
});

test("default inventory search still omits view and keeps monthly filters", () => {
  const parsed = search.parseInventorySearch({ monthly: "under-5000", sort: "monthly" });
  assert.equal(parsed.view, undefined);
  assert.equal(parsed.monthly, "under-5000");
  assert.equal(parsed.sort, "monthly");
  assert.equal(search.inventorySearchParams({ monthly: "under-5000" }).view, undefined);
});

test("price ranges cover shopper CAD prices", () => {
  assert.equal(search.inPriceRange(20_000_000, "under-250000"), true);
  assert.equal(search.inPriceRange(25_000_000, "under-250000"), false);
  assert.equal(search.inPriceRange(25_000_000, "250000-399999"), true);
  assert.equal(search.inPriceRange(100_000_000, "1000000+"), true);
  assert.equal(search.inPriceRange(99_999_999, "1000000+"), false);
});

test("buy view SEO copy has no lease or credit wording and is noindex", () => {
  const meta = head.shopperHomeHead("en", { view: "buy" });
  const title = meta.meta.find((item) => item.title)?.title;
  const description = meta.meta.find((item) => item.name === "description")?.content;
  const robots = meta.meta.find((item) => item.name === "robots")?.content;
  assert.equal(title, "Palmetto | Luxury & exotic cars for sale in Canada");
  assert.equal(robots, "noindex,follow");
  assert.equal(/lease|credit/i.test(`${title} ${description}`), false);
  const lease = head.shopperHomeHead("en", {});
  assert.equal(lease.meta.some((item) => item.name === "robots"), false);
  assert.equal(copy.COPY.en.buyHeroTitle, "Luxury, exotic & collector cars for sale across Canada");
  assert.equal(copy.COPY.en.buyHeroSub, "Browse · Compare prices · Buy from the listing dealer");
});

test("buy inquiry validates contact fields and renders the alert subject", () => {
  const bad = inquiry.validateBuyInquiry({ name: "", email: "x", phone: "1", intent: "buy_outright" });
  assert.equal(bad.ok, false);
  const ok = inquiry.validateBuyInquiry({
    vehicleLabel: "2022 Ferrari 812",
    name: "Alex Buyer",
    email: "Alex@Example.com",
    phone: "5145550100",
    intent: "buy_outright",
    message: "Is this still available?",
  });
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  const rendered = inquiry.renderBuyInquiryEmail({ ...ok.value, id: "buy-1" });
  assert.equal(rendered.subject, "[Palmetto Buy] 2022 Ferrari 812");
  assert.match(rendered.text, /not a credit application/);
});

test("buy inquiry conversion is 300 CAD with the inquiry id and no apply fallback", () => {
  const payload = conversions.adsConversionPayload({
    sendTo: "AW-778210130/N_-6CKaKz9QdENKWivMC",
    kind: "buy_inquiry_submit",
    applyValue: 600,
    transactionId: "buy-lead-1",
  });
  assert.deepEqual(payload, {
    send_to: "AW-778210130/N_-6CKaKz9QdENKWivMC",
    value: 300,
    currency: "CAD",
    transaction_id: "buy-lead-1",
  });
  const events = read("src/lib/analytics/events.ts");
  assert.match(events, /buy_inquiry_submit/);
  assert.match(events, /gadsLabelBuyInquiry/);
  assert.doesNotMatch(events, /gadsLabelBuyInquiry \|\|/);
  const panel = read("src/components/inventory/buy-details-panel.tsx");
  assert.match(panel, /trackBuyInquirySubmit/);
  assert.match(panel, /enhancedConversionsAllowed/);
  assert.match(panel, /transactionId: result.id/);
  assert.doesNotMatch(panel, /trackApplySubmit|trackQuoteOpen|trackQuoteRequestSubmit/);
  const submit = read("src/lib/leasing/buy-inquiry-submit.ts");
  assert.match(submit, /buy_inquiries/);
  assert.match(submit, /AD_LEAD_ALERT_TO|parseAlertRecipients/);
  assert.equal(submit.includes("handoffLeaseToCrm"), false);
  assert.match(submit, /deliverBuyInquirySoftLead/);
  assert.doesNotMatch(submit, /quote:\s*\{/);
  assert.match(read("migrations/0010_buy_inquiries.sql"), /create table if not exists buy_inquiries/);
  assert.match(read("src/lib/crm/soft-lead.ts"), /export function deliverBuyInquirySoftLead/);
  assert.match(read("src/lib/crm/soft-lead.ts"), /SOFT_LEAD_SOURCE = "palmetto_inquiry"/);
});

test("empty spec rows are hidden and a thin table falls back to km, year, and city", () => {
  const rows = specs.visibleSpecRows([
    ["Year", 2022],
    ["Body", "Coupe"],
    ["Engine", "—"],
    ["Power", ""],
    ["Drivetrain", "-"],
    ["Trans", "n/a"],
    ["Fuel", null],
    ["Seats", "  "],
  ]);
  assert.deepEqual(rows, [
    ["Year", "2022"],
    ["Body", "Coupe"],
  ]);
  assert.deepEqual(
    specs.specRowsOrListingFallback([["Year", "2022"]], [
      ["km", "0 km"],
      ["Year", "2022"],
      ["City", "Vancouver"],
    ]),
    [
      ["km", "0 km"],
      ["Year", "2022"],
      ["City", "Vancouver"],
    ],
  );
  const panel = read("src/components/inventory/buy-details-panel.tsx");
  const card = read("src/components/inventory/vehicle-card.tsx");
  assert.match(panel, /specRowsOrListingFallback/);
  assert.match(card, /specRowsOrListingFallback/);
  assert.doesNotMatch(panel, /specs\.engine \|\| "—"/);
  assert.doesNotMatch(card, /specs\.engine \|\| "—"/);
  assert.doesNotMatch(card, /filter\(\(\[k\]\) => k === t\("body"\)\)/);
});

test("buy view UI hides lease chrome and persists view on inventory navigation", () => {
  const page = read("src/components/inventory/inventory-page.tsx");
  assert.match(page, /buyMode \? t\("buyHeroTitle"\)/);
  assert.match(page, /text-\[1\.05rem\]/);
  assert.doesNotMatch(page, /heroKicker/);
  assert.doesNotMatch(page, /questionsOnline/);
  assert.match(page, /PRICE_RANGES/);
  assert.match(page, /BUY_SORT_OPTIONS/);
  assert.match(page, /view: buyMode \? "buy"/);
  assert.match(page, /buyMode=\{buyMode\}/);
  assert.doesNotMatch(page, /buyMode \? t\("welcomeHint"\)/);
  const header = read("src/components/layout/header.tsx");
  assert.match(header, /buyMode \? null/);
  const footer = read("src/components/layout/footer.tsx");
  assert.match(footer, /buyMode \? null : <p className="text-\[11px\] text-fg-subtle">\{t\("footerEstimates"\)\}/);
  assert.match(footer, /LEGAL_LESSOR_LINE/);
  const card = read("src/components/inventory/vehicle-card.tsx");
  assert.match(card, /t\("viewDetails"\)/);
  assert.doesNotMatch(card, /leaseOptionsAvailable/);
  const details = read("src/components/inventory/buy-details-panel.tsx");
  assert.match(details, /seeLeaseOptions/);
  assert.match(footer, /buyMode \? null/);
  assert.match(footer, /howItWorks/);
  assert.match(read("src/routes/_shopper.tsx"), /shopperHomeHead/);
});
