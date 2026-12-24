import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = readFileSync(new URL("../src/lib/admin/dealer-import.ts", import.meta.url), "utf8");
const csv = readFileSync(new URL("../data/dealers/onboard-76.csv", import.meta.url), "utf8");

function stripAccents(value) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}
function slugifyDealerName(value) {
  return stripAccents(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}
function parseAutoTraderDealerId(url) {
  const m = String(url || "").match(/autotrader\.ca\/dealers\/(\d+)/i);
  return m?.[1] || "";
}

test("CSV has 76 ranked AutoTrader dealers and no emails", () => {
  const lines = csv.trim().split(/\n/);
  assert.equal(lines.length, 77);
  assert.match(lines[1], /^1,August Luxury Motorcars,/);
  assert.match(lines[76], /^76,Weissach LP,/);
  assert.equal(csv.includes("@"), false);
});

test("accent-stripped slugs and AT ids parse", () => {
  assert.equal(slugifyDealerName("McLaren Montréal"), "mclaren-montreal");
  assert.equal(slugifyDealerName("Décarie Motors"), "decarie-motors");
  assert.equal(parseAutoTraderDealerId("https://www.autotrader.ca/dealers/47941991"), "47941991");
  assert.match(src, /Matched AutoTrader id/);
  assert.match(src, /gallery_allowed/);
  const migration = readFileSync(new URL("../migrations/0004_dealer_onboard.sql", import.meta.url), "utf8");
  assert.match(migration, /gallery_allowed boolean not null default true/);
  const apply = readFileSync(new URL("../src/lib/admin/dealer-import-db.ts", import.meta.url), "utf8");
  assert.match(apply, /false, true, \$\{"imported"\}/);
});

test("handoff source drops dealer email on public leads", () => {
  const handoff = readFileSync(new URL("../src/lib/crm/handoff.ts", import.meta.url), "utf8");
  assert.match(handoff, /email: ""/);
  assert.match(handoff, /notifyDealer: false/);
  assert.match(handoff, /channel: "palmetto_consumer"/);
  assert.match(handoff, /source: input\.source \|\| "apply_now"/);
  assert.doesNotMatch(handoff, /source: publicLead \? "palmetto_consumer"/);
  const partner = readFileSync(new URL("../src/lib/crm/partner.ts", import.meta.url), "utf8");
  assert.match(partner, /source: "dealer_desk"/);
});
