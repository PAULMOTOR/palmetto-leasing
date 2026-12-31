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

const dir = mkdtempSync(join(tmpdir(), "ad-alerts-"));
writeFileSync(join(dir, "attribution.mjs"), compile("src/lib/analytics/attribution.ts"));
writeFileSync(
  join(dir, "session.mjs"),
  compile("src/lib/ads/session.ts", (s) =>
    s.replaceAll('from "@/lib/analytics/attribution"', 'from "./attribution.mjs"'),
  ),
);
writeFileSync(join(dir, "region.mjs"), compile("src/lib/consent/region.ts"));
writeFileSync(
  join(dir, "privacy.mjs"),
  compile("src/lib/ads/privacy.ts", (s) =>
    s.replaceAll('from "@/lib/consent/region"', 'from "./region.mjs"'),
  ),
);
writeFileSync(join(dir, "alerts-config.mjs"), compile("src/lib/ads/alerts-config.ts"));
writeFileSync(
  join(dir, "email.mjs"),
  compile("src/lib/ads/email.ts", (s) =>
    s
      .replaceAll('from "./alerts-config"', 'from "./alerts-config.mjs"')
      .replaceAll('from "./session"', 'from "./session.mjs"'),
  ),
);

const session = await import(pathToFileURL(join(dir, "session.mjs")).href);
const privacy = await import(pathToFileURL(join(dir, "privacy.mjs")).href);
const alerts = await import(pathToFileURL(join(dir, "alerts-config.mjs")).href);
const email = await import(pathToFileURL(join(dir, "email.mjs")).href);

test("tracked ad sessions need a click id or google cpc", () => {
  assert.equal(session.isTrackedAdSearch("?gclid=abc"), true);
  assert.equal(session.isTrackedAdSearch("?gbraid=1"), true);
  assert.equal(session.isTrackedAdSearch("?wbraid=1"), true);
  assert.equal(session.isTrackedAdSearch("?utm_source=google&utm_medium=cpc"), true);
  assert.equal(session.isTrackedAdSearch("?utm_medium=cpc"), false);
  assert.equal(session.isTrackedAdSearch("?utm_source=google&utm_medium=organic"), false);
});

test("Quebec refused consent stores an anonymous session without city", () => {
  const headers = {
    get(name) {
      if (name === "x-vercel-ip-country") return "CA";
      if (name === "x-vercel-ip-country-region") return "QC";
      if (name === "x-vercel-ip-city") return "Montreal";
      return null;
    },
  };
  assert.equal(
    privacy.isAnonymousAdSession({
      headers,
      consent: { analytics: false, ads: false, decided: true },
    }),
    true,
  );
  assert.deepEqual(privacy.geoForSession({ headers, anonymous: true }), {
    city: "",
    province: "",
    country: "",
  });
  assert.equal(
    privacy.isAnonymousAdSession({
      headers: { get: (name) => (name === "x-vercel-ip-country" ? "CA" : name === "x-vercel-ip-country-region" ? "ON" : null) },
      consent: { analytics: true, ads: true, decided: true },
    }),
    false,
  );
});

test("alert recipients stay empty until AD_LEAD_ALERT_TO is set", () => {
  assert.deepEqual(alerts.parseAlertRecipients(""), []);
  assert.deepEqual(alerts.parseAlertRecipients("jeremy@example.com, guillaume@example.com"), [
    "jeremy@example.com",
    "guillaume@example.com",
  ]);
  assert.equal(alerts.parseAlertMode(""), "instant");
  assert.equal(alerts.parseAlertMode("digest"), "digest");
  assert.equal(alerts.alertsEnabled([], "instant"), false);
  assert.equal(alerts.shouldForceDigest(51), true);
  assert.equal(alerts.shouldForceDigest(50), false);
});

test("abandon stores field names only and apply_submit keeps name and email", () => {
  assert.equal(session.sanitizeFieldName("  Annual income  "), "Annual income");
  assert.deepEqual(session.sanitizeApplicant({ name: "Ada Lovelace", email: "Ada@Example.com" }), {
    name: "Ada Lovelace",
    email: "ada@example.com",
  });
});

test("summary email includes campaign, drop-off, and subject shape", () => {
  const rendered = email.renderSessionEmail(
    {
      id: "ads_test",
      created_at: "2026-01-05T15:00:00.000Z",
      last_activity_at: "2026-01-05T15:12:00.000Z",
      anonymous: false,
      gclid: "abc",
      gbraid: "",
      wbraid: "",
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: "heritage-jan",
      utm_term: "ferrari 296",
      utm_content: "heritage",
      keyword: "ferrari 296",
      matchtype: "e",
      campaignid: "111",
      adgroupid: "222",
      variant: "heritage",
      language: "fr",
      device: "mobile",
      city: "Montreal",
      province: "QC",
      landing_url: "https://www.palmettoleasing.com/?gclid=abc",
      last_field: "Annual income",
      furthest_step: "apply_start",
      last_event: "abandon",
      last_vehicle: "Ferrari 296",
      applicant_name: "",
      applicant_email: "",
    },
    [
      {
        created_at: "2026-01-05T15:00:00.000Z",
        name: "quote_open",
        path: "/vehicle/ferrari-296",
        vehicle_slug: "ferrari-296",
        vehicle_label: "Ferrari 296",
        params_json: JSON.stringify({ term: 37, down: 20, km: 6000 }),
      },
      {
        created_at: "2026-01-05T15:04:00.000Z",
        name: "quote_adjust",
        path: "/vehicle/ferrari-296",
        vehicle_slug: "ferrari-296",
        vehicle_label: "Ferrari 296",
        params_json: JSON.stringify({ param: "term" }),
      },
      {
        created_at: "2026-01-05T15:06:00.000Z",
        name: "apply_start",
        path: "/vehicle/ferrari-296",
        vehicle_slug: "ferrari-296",
        vehicle_label: "Ferrari 296",
        params_json: "{}",
      },
      {
        created_at: "2026-01-05T15:12:00.000Z",
        name: "abandon",
        path: "/vehicle/ferrari-296",
        vehicle_slug: "",
        vehicle_label: "",
        params_json: JSON.stringify({ field: "Annual income" }),
      },
    ],
    "summary",
  );
  assert.match(rendered.subject, /\[Palmetto Ads\] Heritage · FR · Ferrari 296 · reached Apply step/);
  assert.equal(session.isTestAdSession({ gclid: "TEST-PALMETTO", utm_campaign: "test" }), true);
  assert.equal(session.isTestAdSession({ gclid: "abc", utm_campaign: "heritage-jan" }), false);
  const testMail = email.renderSessionEmail(
    {
      id: "ads_TEST",
      created_at: "2026-01-05T15:00:00.000Z",
      last_activity_at: "2026-01-05T15:12:00.000Z",
      anonymous: false,
      gclid: "TEST-PALMETTO",
      gbraid: "",
      wbraid: "",
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: "test",
      utm_term: "",
      utm_content: "",
      keyword: "",
      matchtype: "",
      campaignid: "",
      adgroupid: "",
      variant: "",
      language: "en",
      device: "desktop",
      city: "",
      province: "",
      landing_url: "https://www.palmettoleasing.com/?gclid=TEST-PALMETTO",
      last_field: "",
      furthest_step: "call_click",
      last_event: "call_click",
      last_vehicle: "",
      applicant_name: "",
      applicant_email: "",
      is_test: true,
    },
    [],
    "instant",
  );
  assert.match(testMail.subject, /^\[Palmetto Ads\] \[TEST\]/);
  assert.equal(session.landingHasTestFlag("https://www.palmettoleasing.com/?gclid=abc&palmetto_test=1"), true);
  assert.equal(session.isTestAdSession({ gclid: "abc", landing_url: "https://www.palmettoleasing.com/?palmetto_test=1" }), true);
  assert.match(rendered.text, /heritage-jan/);
  assert.match(rendered.text, /abandoned at Annual income/);
  assert.match(rendered.text, /Latest quote/);
  assert.match(rendered.html, /Palmetto Ads/);
});

test("ad tracking stores events and no longer sends session, digest, or call-click mail", () => {
  const track = readFileSync(new URL("src/lib/ads/track.server.ts", root), "utf8");
  const cron = readFileSync(new URL("src/lib/ads/alerts.server.ts", root), "utf8");
  const vercel = readFileSync(new URL("vercel.json", root), "utf8");
  assert.match(track, /insert into ad_events/);
  assert.match(track, /insert into ad_sessions/);
  assert.doesNotMatch(track, /maybeSendInstantAlert/);
  assert.doesNotMatch(cron, /sendMail/);
  assert.doesNotMatch(cron, /renderSessionEmail|renderDigestEmail/);
  assert.match(cron, /set is_test = true/);
  assert.match(cron, /mode: "leads-only"/);
  assert.match(vercel, /\/api\/cron\/ad-alerts/);
});

test("session summary includes latest price, monthly, province, and tax status", () => {
  const rendered = email.renderSessionEmail(
    {
      id: "ads_quote",
      created_at: "2026-01-05T15:00:00.000Z",
      last_activity_at: "2026-01-05T15:12:00.000Z",
      anonymous: false,
      gclid: "abc",
      gbraid: "",
      wbraid: "",
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: "heritage-jan",
      utm_term: "",
      utm_content: "",
      keyword: "",
      matchtype: "",
      campaignid: "",
      adgroupid: "",
      variant: "heritage",
      language: "en",
      device: "mobile",
      city: "",
      province: "",
      landing_url: "https://www.palmettoleasing.com/?gclid=abc",
      last_field: "",
      furthest_step: "quote_adjust",
      last_event: "quote_adjust",
      last_vehicle: "Ferrari 296",
      applicant_name: "",
      applicant_email: "",
    },
    [
      {
        created_at: "2026-01-05T15:00:00.000Z",
        name: "quote_open",
        path: "/vehicle/ferrari-296",
        vehicle_slug: "ferrari-296",
        vehicle_label: "Ferrari 296",
        params_json: JSON.stringify({ term: 37, down: 20, km: 6000, price: 289000, monthly: 4120.5 }),
      },
      {
        created_at: "2026-01-05T15:04:00.000Z",
        name: "quote_adjust",
        path: "/vehicle/ferrari-296",
        vehicle_slug: "ferrari-296",
        vehicle_label: "Ferrari 296",
        params_json: JSON.stringify({
          param: "down",
          term: 37,
          down: 15,
          down_dollars: 43350,
          km: 6000,
          monthly: 4388.12,
          price: 289000,
          province: "QC",
          tax_included: true,
        }),
      },
    ],
    "summary",
  );
  assert.match(rendered.text, /Latest quote/);
  assert.match(rendered.text, /price 289000/);
  assert.match(rendered.text, /monthly 4388.12/);
  assert.match(rendered.text, /province QC/);
  assert.match(rendered.text, /tax included/);
});
