/**
 * Consent region, attribution capture, and ad-safe listing filters.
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

const dir = mkdtempSync(join(tmpdir(), "ads-prep-"));
writeFileSync(join(dir, "makes.mjs"), compile("src/lib/leasing/makes.ts"));
writeFileSync(
  join(dir, "vehicle-label.mjs"),
  compile("src/lib/leasing/vehicle-label.ts", (s) => s.replaceAll('from "./makes"', 'from "./makes.mjs"')),
);
writeFileSync(join(dir, "region.mjs"), compile("src/lib/consent/region.ts"));
writeFileSync(join(dir, "attribution.mjs"), compile("src/lib/analytics/attribution.ts"));
writeFileSync(
  join(dir, "ad-safe.mjs"),
  compile("src/lib/leasing/ad-safe.ts", (s) =>
    s.replaceAll('from "./vehicle-label"', 'from "./vehicle-label.mjs"'),
  ),
);
const region = await import(pathToFileURL(join(dir, "region.mjs")).href);
const attribution = await import(pathToFileURL(join(dir, "attribution.mjs")).href);
const adSafe = await import(pathToFileURL(join(dir, "ad-safe.mjs")).href);

test("Quebec banner only when country is CA and region is QC", () => {
  assert.equal(region.consentRequiredForLocation({ country: "CA", region: "QC" }), true);
  assert.equal(region.consentRequiredForLocation({ country: "ca", region: "qc" }), true);
  assert.equal(region.consentRequiredForLocation({ country: "CA", region: "ON" }), false);
  assert.equal(region.consentRequiredForLocation({ country: "US", region: "QC" }), false);
  assert.equal(region.consentRequiredForLocation({ country: "", region: "" }), false);
  assert.equal(region.consentRequiredForLocation({ country: "CA", region: "" }), false);
});

test("region rules stay easy to change", () => {
  assert.equal(
    region.consentRequiredForLocation({ country: "CA", region: "ON" }, [
      { country: "CA", region: "ON" },
    ]),
    true,
  );
  const headers = {
    get(name) {
      if (name === "x-vercel-ip-country") return "CA";
      if (name === "x-vercel-ip-country-region") return "QC";
      return null;
    },
  };
  assert.deepEqual(region.consentRegionFromHeaders(headers), {
    country: "CA",
    region: "QC",
    requiresConsent: true,
  });
});

test("landing capture reads click IDs, UTMs, path, and timestamp", () => {
  const touch = attribution.touchFromSearch(
    "?gclid=abc&utm_source=google&utm_medium=cpc&utm_campaign=jan&utm_term=ferrari&utm_content=ad1",
    "/?gclid=abc",
    "2026-01-05T12:00:00.000Z",
  );
  assert.equal(touch.gclid, "abc");
  assert.equal(touch.utm_medium, "cpc");
  assert.equal(touch.landing_path, "/?gclid=abc");
  assert.equal(touch.captured_at, "2026-01-05T12:00:00.000Z");
  assert.equal(attribution.isAdVisitSearch("?gclid=abc"), true);
  assert.equal(attribution.isAdVisitSearch("?gbraid=1"), true);
  assert.equal(attribution.isAdVisitSearch("?wbraid=1"), true);
  assert.equal(attribution.isAdVisitSearch("?utm_medium=cpc"), true);
  assert.equal(attribution.isAdVisitSearch("?utm_medium=paid"), true);
  assert.equal(attribution.isAdVisitSearch("?utm_medium=organic"), false);
});

test("first-touch stays and last-touch updates inside 90 days", () => {
  const first = attribution.touchFromSearch("?gclid=one&utm_source=google", "/", "2026-01-01T00:00:00.000Z");
  const second = attribution.touchFromSearch("?utm_source=newsletter", "/how-it-works", "2026-01-10T00:00:00.000Z");
  const merged = attribution.mergeAttribution(
    attribution.mergeAttribution(null, first, Date.parse("2026-01-01T00:00:00.000Z")),
    second,
    Date.parse("2026-01-10T00:00:00.000Z"),
  );
  assert.equal(merged.firstTouch.gclid, "one");
  assert.equal(merged.lastTouch.utm_source, "newsletter");
  const expired = attribution.mergeAttribution(
    { ...merged, expiresAt: "2026-01-02T00:00:00.000Z" },
    second,
    Date.parse("2026-04-10T00:00:00.000Z"),
  );
  assert.equal(expired.firstTouch.utm_source, "newsletter");
});

test("ad session cookie and query mark an ad visit", () => {
  assert.equal(attribution.cookieHasAdSession("foo=1; palmetto_ad_session=1"), true);
  assert.equal(attribution.requestIsAdVisit({ url: "https://www.palmettoleasing.com/?gclid=1" }), true);
  assert.equal(attribution.requestIsAdVisit({ url: "https://www.palmettoleasing.com/" }), false);
});

test("ad-safe filter hides unspecified models and keeps USD prices", () => {
  const unspecified = {
    year: 2008,
    make: "Ferrari",
    model: "Unspecified",
    trim: "One Owner Local Canadian Car",
    slug: "ferrari-of-alberta-2008-ferrari-unspecified",
    description: "One owner",
  };
  const usd = {
    year: 2017,
    make: "Ferrari",
    model: "F12 TDF PRICED IN USD",
    trim: "",
    description: "",
    currency: "CAD",
  };
  const usdField = {
    year: 2018,
    make: "Ferrari",
    model: "488",
    currency: "USD",
    description: "",
  };
  const cad = {
    year: 2022,
    make: "Ferrari",
    model: "812",
    trim: "Competizione",
    description: "Delivery mileage",
    currency: "CAD",
  };
  assert.equal(adSafe.isUnspecifiedListing(unspecified), true);
  assert.equal(adSafe.isUsdPricedListing(usd), true);
  assert.equal(adSafe.isUsdPricedListing(usdField), true);
  assert.equal(adSafe.isAdSafeExcluded(usd), false);
  assert.equal(adSafe.isAdSafeExcluded(cad), false);
  const kept = adSafe.filterAdSafeListings([unspecified, usd, cad], true);
  assert.deepEqual(kept, [usd, cad]);
  assert.equal(adSafe.filterAdSafeListings([unspecified, usd, cad], false).length, 3);
});

test("CRM attribution flag defaults on and can be switched off", () => {
  const src = readFileSync(new URL("../src/lib/crm/handoff.ts", import.meta.url), "utf8");
  assert.match(src, /SEND_ATTRIBUTION_TO_CRM/);
  assert.match(src, /payload\.attribution/);
  const flag = src.includes('value === "false"');
  assert.equal(flag, true);
});
