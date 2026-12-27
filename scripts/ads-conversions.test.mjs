/**
 * Google Ads conversion payloads, enhanced conversions, and test-mode logging.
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

const dir = mkdtempSync(join(tmpdir(), "ads-conversions-"));
writeFileSync(join(dir, "config.mjs"), compile("src/lib/analytics/config.ts"));
writeFileSync(join(dir, "hash.mjs"), compile("src/lib/analytics/hash.ts"));
writeFileSync(join(dir, "attribution.mjs"), compile("src/lib/analytics/attribution.ts"));
writeFileSync(
  join(dir, "session.mjs"),
  compile("src/lib/ads/session.ts", (s) =>
    s.replaceAll('from "@/lib/analytics/attribution"', 'from "./attribution.mjs"'),
  ),
);
writeFileSync(
  join(dir, "conversions.mjs"),
  compile("src/lib/analytics/conversions.ts", (s) =>
    s
      .replaceAll('from "./config"', 'from "./config.mjs"')
      .replaceAll('from "@/lib/ads/session"', 'from "./session.mjs"')
      .replaceAll('from "./attribution"', 'from "./attribution.mjs"'),
  ),
);

const conversions = await import(pathToFileURL(join(dir, "conversions.mjs")).href);
const hash = await import(pathToFileURL(join(dir, "hash.mjs")).href);
const config = await import(pathToFileURL(join(dir, "config.mjs")).href);

test("apply conversion sends CAD value, default 600, and transaction_id", () => {
  assert.equal(conversions.parseApplyConversionValue(""), 600);
  assert.equal(conversions.parseApplyConversionValue("750"), 750);
  assert.equal(conversions.parseApplyConversionValue("nope"), 600);
  const payload = conversions.adsConversionPayload({
    sendTo: "AW-778210130/dDu_CLaUgtQdENKWivMC",
    kind: "apply_submit",
    applyValue: 600,
    transactionId: "pml-lead-1",
  });
  assert.deepEqual(payload, {
    send_to: "AW-778210130/dDu_CLaUgtQdENKWivMC",
    value: 600,
    currency: "CAD",
    transaction_id: "pml-lead-1",
  });
});

test("new-exotic quote submit sends CAD value, default 600, and transaction_id", () => {
  const payload = conversions.adsConversionPayload({
    sendTo: "AW-778210130/9gjdCJX5k9QdENKWivMC",
    kind: "quote_request_submit",
    applyValue: 600,
    transactionId: "neq-lead-1",
  });
  assert.deepEqual(payload, {
    send_to: "AW-778210130/9gjdCJX5k9QdENKWivMC",
    value: 600,
    currency: "CAD",
    transaction_id: "neq-lead-1",
  });
});

test("buy inquiry conversion sends 300 CAD and the inquiry id", () => {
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
});

test("quote_open and call_click conversions omit value", () => {
  const quote = conversions.adsConversionPayload({
    sendTo: "AW-778210130/G-ClCLmUgtQdENKWivMC",
    kind: "quote_open",
  });
  const call = conversions.adsConversionPayload({
    sendTo: "AW-778210130/ErQDCLyUgtQdENKWivMC",
    kind: "call_click",
  });
  assert.deepEqual(quote, { send_to: "AW-778210130/G-ClCLmUgtQdENKWivMC" });
  assert.deepEqual(call, { send_to: "AW-778210130/ErQDCLyUgtQdENKWivMC" });
  assert.equal("value" in quote, false);
  assert.equal("value" in call, false);
});

test("enhanced conversions follow QC consent and default on elsewhere", () => {
  assert.equal(
    conversions.enhancedConversionsAllowed({
      adsConsent: true,
      requiresConsent: false,
      decided: true,
    }),
    true,
  );
  assert.equal(
    conversions.enhancedConversionsAllowed({
      adsConsent: false,
      requiresConsent: true,
      decided: false,
    }),
    false,
  );
  assert.equal(
    conversions.enhancedConversionsAllowed({
      adsConsent: false,
      requiresConsent: true,
      decided: true,
    }),
    false,
  );
  assert.equal(
    conversions.enhancedConversionsAllowed({
      adsConsent: true,
      requiresConsent: true,
      decided: true,
    }),
    true,
  );
});

test("hash.ts normalizes and SHA-256s email and phone for user_data", async () => {
  const userData = await hash.hashedUserData({
    email: " Buyer@Example.COM ",
    phone: "(514) 555-0100",
  });
  assert.equal(userData.sha256_email_address, await hash.sha256Hex("buyer@example.com"));
  assert.equal(userData.sha256_phone_number, await hash.sha256Hex("+15145550100"));
  assert.equal(userData.sha256_email_address.length, 64);
});

test("TEST-PALMETTO landing URLs enable conversion console logging", () => {
  assert.equal(conversions.urlHasTestGclid("https://www.palmettoleasing.com/?gclid=TEST-PALMETTO"), true);
  assert.equal(conversions.urlHasTestGclid("/?gclid=TEST-PALMETTO&utm_campaign=test"), true);
  assert.equal(conversions.urlHasTestGclid("?gclid=test-palmetto"), true);
  assert.equal(conversions.urlHasTestGclid("https://www.palmettoleasing.com/?gclid=abc"), false);
  assert.equal(
    conversions.adsTestConversionLog("AW-778210130/dDu_CLaUgtQdENKWivMC", 600),
    "[palmetto-ads-test] conversion send_to=AW-778210130/dDu_CLaUgtQdENKWivMC, value=600",
  );
  assert.equal(
    conversions.adsTestConversionLog("AW-778210130/G-ClCLmUgtQdENKWivMC"),
    "[palmetto-ads-test] conversion send_to=AW-778210130/G-ClCLmUgtQdENKWivMC, value=",
  );
});

test("Ads AW config enables enhanced conversions and shares Consent Mode with GA4", () => {
  const loadTags = readFileSync(new URL("../src/lib/analytics/load-tags.ts", import.meta.url), "utf8");
  assert.match(loadTags, /allow_enhanced_conversions:\s*true/);
  assert.match(loadTags, /ad_user_data: consent\.ads \? "granted" : "denied"/);
  assert.match(loadTags, /ad_storage: consent\.ads \? "granted" : "denied"/);
  assert.match(loadTags, /analytics_storage: consent\.analytics \? "granted" : "denied"/);
  const defaultIdx = loadTags.indexOf('applyConsentMode(consent, "default")');
  const adsConfigIdx = loadTags.indexOf('window.gtag!("config", adsId');
  assert.equal(defaultIdx > 0 && adsConfigIdx > defaultIdx, true);
});

test("apply_submit sets hashed user_data before the conversion event", () => {
  const events = readFileSync(new URL("../src/lib/analytics/events.ts", import.meta.url), "utf8");
  const userDataIdx = events.indexOf('gtagSafe("set", "user_data"');
  const trackIdx = events.indexOf('trackEvent("apply_submit"');
  assert.equal(userDataIdx > 0 && trackIdx > userDataIdx, true);
  assert.match(events, /allowEnhancedConversions/);
  assert.match(events, /\[palmetto-ads-test\]|adsTestConversionLog/);
  assert.match(events, /gtagSafe\("event", "conversion", payload\)/);
});

test("quote_request_submit sets hashed user_data before the conversion event", () => {
  const events = readFileSync(new URL("../src/lib/analytics/events.ts", import.meta.url), "utf8");
  const fnIdx = events.indexOf("export async function trackQuoteRequestSubmit");
  const userDataIdx = events.indexOf('gtagSafe("set", "user_data"', fnIdx);
  const trackIdx = events.indexOf('trackEvent("quote_request_submit"', fnIdx);
  assert.equal(fnIdx > 0 && userDataIdx > fnIdx && trackIdx > userDataIdx, true);
  assert.match(events, /gadsLabelNewExoticQuote \|\| config\.gadsLabelQuoteOpen/);
  assert.match(events, /pendingQuoteRequestTransactionId/);
});

test("buy_inquiry_submit sets hashed user_data before the conversion and uses only the buy label", () => {
  const events = readFileSync(new URL("../src/lib/analytics/events.ts", import.meta.url), "utf8");
  const fnIdx = events.indexOf("export async function trackBuyInquirySubmit");
  const userDataIdx = events.indexOf('gtagSafe("set", "user_data"', fnIdx);
  const trackIdx = events.indexOf('trackEvent("buy_inquiry_submit"', fnIdx);
  assert.equal(fnIdx > 0 && userDataIdx > fnIdx && trackIdx > userDataIdx, true);
  assert.match(events, /gadsLabelBuyInquiry/);
  const fnBody = events.slice(fnIdx, events.indexOf("export function trackQuoteAdjust"));
  assert.doesNotMatch(fnBody, /gadsLabelApplySubmit|gadsLabelQuoteOpen|apply_submit|quote_request_submit/);
  assert.match(fnBody, /trackEvent\("buy_inquiry_submit"/);
  const previous = process.env.VITE_GADS_LABEL_BUY_INQUIRY;
  process.env.VITE_GADS_LABEL_BUY_INQUIRY = "N_-6CKaKz9QdENKWivMC";
  try {
    assert.equal(config.readAnalyticsConfig().gadsLabelBuyInquiry, "N_-6CKaKz9QdENKWivMC");
  } finally {
    if (previous == null) delete process.env.VITE_GADS_LABEL_BUY_INQUIRY;
    else process.env.VITE_GADS_LABEL_BUY_INQUIRY = previous;
  }
});

test("save-quote conversion uses the dedicated label when it is set", () => {
  const events = readFileSync(new URL("../src/lib/analytics/events.ts", import.meta.url), "utf8");
  assert.match(events, /gadsLabelSaveQuote/);
  assert.match(events, /save_quote_submit/);
  assert.doesNotMatch(events, /name === "quote_open" \|\| name === "save_quote"/);
  const previous = process.env.VITE_GADS_LABEL_SAVE_QUOTE;
  process.env.VITE_GADS_LABEL_SAVE_QUOTE = "SaveQuoteLabel";
  try {
    assert.equal(config.readAnalyticsConfig().gadsLabelSaveQuote, "SaveQuoteLabel");
  } finally {
    if (previous == null) delete process.env.VITE_GADS_LABEL_SAVE_QUOTE;
    else process.env.VITE_GADS_LABEL_SAVE_QUOTE = previous;
  }
});

test("analytics config reads the apply conversion value env", () => {
  const previous = process.env.VITE_GADS_APPLY_VALUE;
  process.env.VITE_GADS_APPLY_VALUE = "825";
  try {
    assert.equal(config.readAnalyticsConfig().gadsApplyValue, "825");
  } finally {
    if (previous == null) delete process.env.VITE_GADS_APPLY_VALUE;
    else process.env.VITE_GADS_APPLY_VALUE = previous;
  }
});
