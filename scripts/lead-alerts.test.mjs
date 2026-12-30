/**
 * Staff mail goes out only after a real lead submit.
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

const dir = mkdtempSync(join(tmpdir(), "lead-alerts-"));
writeFileSync(join(dir, "locale.mjs"), compile("src/lib/i18n/locale.ts"));
writeFileSync(
  join(dir, "format.mjs"),
  compile("src/lib/i18n/format.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"')),
);
writeFileSync(join(dir, "attribution.mjs"), compile("src/lib/analytics/attribution.ts"));
writeFileSync(
  join(dir, "session.mjs"),
  compile("src/lib/ads/session.ts", (s) =>
    s.replaceAll('from "@/lib/analytics/attribution"', 'from "./attribution.mjs"'),
  ),
);
writeFileSync(
  join(dir, "lead-alert.mjs"),
  compile("src/lib/ads/lead-alert.ts", (s) => s.replaceAll('from "./session"', 'from "./session.mjs"')),
);
writeFileSync(
  join(dir, "apply-alert.mjs"),
  compile("src/lib/leasing/apply-alert.ts", (s) =>
    s
      .replaceAll('from "@/lib/i18n/format"', 'from "./format.mjs"')
      .replaceAll('from "@/lib/ads/lead-alert"', 'from "./lead-alert.mjs"'),
  ),
);

const leadAlert = await import(pathToFileURL(join(dir, "lead-alert.mjs")).href);
const applyAlert = await import(pathToFileURL(join(dir, "apply-alert.mjs")).href);

test("apply submit sends one staff email after CRM handoff, not from tracking", () => {
  const queries = readFileSync(new URL("src/lib/leasing/queries.ts", root), "utf8");
  const track = readFileSync(new URL("src/lib/ads/track.server.ts", root), "utf8");
  assert.match(queries, /sendApplyLeadAlert/);
  assert.match(queries, /handoffLeaseToCrm/);
  assert.doesNotMatch(track, /maybeSendInstantAlert|sendApplyLeadAlert/);
});

test("application alert includes applicant, vehicle, and TEST tagging", () => {
  const rendered = applyAlert.renderApplyAlertEmail({
    referenceId: "pal-1",
    source: "apply_now",
    customerName: "Ada Lovelace",
    customerEmail: "ada@example.com",
    customerPhone: "5145550100",
    vehicleLabel: "2022 Ferrari Roma",
    dealerName: "Ferrari of Vancouver",
    stock: "R1234",
    vin: "ZFFABC12345678901",
    province: "QC",
    priceCents: 32_000_000,
    termMonths: 37,
    kmPerYear: 6000,
    downPaymentCents: 6_400_000,
    monthlyCents: 412345,
    notes: "",
    crmOk: true,
    crmQueued: true,
  });
  assert.equal(rendered.subject, "[Palmetto Apply] 2022 Ferrari Roma — Ada Lovelace");
  assert.match(rendered.text, /ada@example.com/);
  assert.match(rendered.text, /handed off/);
  const tagged = leadAlert.appendLeadCampaignContext(rendered, {
    attribution: { lastTouch: { gclid: "TEST-PALMETTO", utm_campaign: "test" } },
    session: {
      id: "ads_TEST",
      is_test: true,
      gclid: "TEST-PALMETTO",
      utm_campaign: "test",
      keyword: "ferrari roma",
      campaignid: "111",
    },
  });
  assert.equal(tagged.subject, "[TEST] [Palmetto Apply] 2022 Ferrari Roma — Ada Lovelace");
  assert.match(tagged.text, /Campaign: test/);
  assert.match(tagged.text, /keyword ferrari roma|Keyword: ferrari roma/);
});

test("shopper quote mail and CRM intake stay on their original paths", () => {
  const quote = readFileSync(new URL("src/lib/leasing/quote-email.functions.ts", root), "utf8");
  const buy = readFileSync(new URL("src/lib/leasing/buy-inquiry-submit.ts", root), "utf8");
  const exotic = readFileSync(new URL("src/lib/leasing/new-exotic-quote.ts", root), "utf8");
  assert.match(quote, /renderShopperQuoteEmail/);
  assert.match(quote, /deliverSoftLead/);
  assert.match(buy, /deliverBuyInquirySoftLead/);
  assert.match(exotic, /deliverSoftLead/);
  assert.match(quote, /parseQuoteAlertRecipients/);
});
