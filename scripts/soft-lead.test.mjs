/**
 * Shared CRM soft-lead payload, fallback email, and mocked API delivery.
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

const dir = mkdtempSync(join(tmpdir(), "soft-lead-"));
writeFileSync(
  join(dir, "handoff.mjs"),
  `export function sendAttributionToCrm() { return true; }\n`,
);
writeFileSync(
  join(dir, "send.mjs"),
  `export const sent = [];
export async function sendMail(opts) {
  sent.push(opts);
  return { ok: true, id: "mail-1" };
}
`,
);
writeFileSync(
  join(dir, "soft-lead.mjs"),
  compile("src/lib/crm/soft-lead.ts", (s) =>
    s
      .replaceAll('from "@/lib/mail/send"', 'from "./send.mjs"')
      .replaceAll('from "./handoff"', 'from "./handoff.mjs"'),
  ),
);

const soft = await import(pathToFileURL(join(dir, "soft-lead.mjs")).href);
const mail = await import(pathToFileURL(join(dir, "send.mjs")).href);

const leaseInput = {
  form: "Palmetto quote email",
  listingSlug: "ferrari-roma",
  attribution: { firstTouch: { gclid: "abc" }, lastTouch: { gclid: "abc" }, expiresAt: "2027-01-01" },
  customer: {
    firstName: "Alex",
    lastName: "Tremblay",
    email: "alex@example.com",
    phone: "5145550100",
    province: "QC",
  },
  car: {
    stock: "R1234",
    year: 2022,
    make: "Ferrari",
    model: "Roma",
    trim: "",
    odometerKm: 1200,
    vin: "ZFFABC12345678901",
    label: "2022 Ferrari Roma",
  },
  dealer: { slug: "ferrari-vancouver", name: "Ferrari of Vancouver" },
  quote: { price: 320000, term: 37, kmPerYear: 6000, down: 64000, monthly: 4123.45 },
};

test("API payload uses palmetto_inquiry and omits forbidden fields", () => {
  const payload = soft.buildSoftLeadPayload(leaseInput, "pal-inquiry-11111111-1111-4111-8111-111111111111");
  assert.equal(payload.source, "palmetto_inquiry");
  assert.equal(payload.referenceId, "pal-inquiry-11111111-1111-4111-8111-111111111111");
  assert.equal(payload.notes, "Palmetto quote email\nPlease email me this quote.");
  assert.equal(payload.car.stock, "R1234");
  assert.equal(payload.car.vin, "ZFFABC12345678901");
  assert.equal(payload.car.odometerKm, 1200);
  assert.equal(payload.quote.kmPerYear, 6000);
  assert.equal("slug" in payload.car, false);
  assert.equal("lang" in payload, false);
  assert.equal("message" in payload, false);
  assert.equal("channel" in payload, false);
  assert.equal(payload.quote && "province" in payload.quote, false);
  assert.equal("km" in payload.car, false);
  const buy = soft.buildSoftLeadPayload({
    ...leaseInput,
    form: "Palmetto buy inquiry",
    quote: undefined,
  });
  assert.equal(buy.quote, undefined);
  assert.equal(buy.notes.startsWith("Palmetto buy inquiry\n"), true);
});

test("fallback email matches the simplified CRM Builder format and hides VIN", () => {
  const rendered = soft.formatSoftLeadCrmEmail(leaseInput);
  assert.equal(rendered.subject, "[Leasing] Palmetto quote request");
  assert.equal(
    rendered.text,
    [
      "Desk: Leasing",
      "Name: Alex Tremblay",
      "Email: alex@example.com",
      "Phone: 5145550100",
      "Vehicle: 2022 Ferrari Roma",
      "Stock Number: R1234",
      "Province: QC",
      "Message:",
      "Please email me this quote.",
      "Palmetto quote email",
      "Dealer Ferrari of Vancouver",
      "Dealer slug ferrari-vancouver",
      "Listing slug ferrari-roma",
      "Price 320000",
      "Term 37",
      "Km per year 6000",
      "Down payment 64000",
      "Monthly 4123.45",
    ].join("\n"),
  );
  assert.doesNotMatch(rendered.text, /VIN|ZFFABC/);
  const buy = soft.formatSoftLeadCrmEmail({
    ...leaseInput,
    form: "Palmetto buy inquiry",
    message: "I want to buy this car.",
    quote: undefined,
  });
  assert.equal(buy.subject, "[Inventory] Palmetto buy inquiry");
  assert.match(buy.text, /^Desk: Inventory$/m);
  assert.doesNotMatch(buy.text, /^Price /m);
});

test("mocked API success logs through deliverSoftLead and skips email", async () => {
  const previous = {
    CRM_SOFT_LEAD_API: process.env.CRM_SOFT_LEAD_API,
    CRM_HANDOFF_URL: process.env.CRM_HANDOFF_URL,
    CRM_HANDOFF_SECRET: process.env.CRM_HANDOFF_SECRET,
    QUOTE_LEAD_CRM_TO: process.env.QUOTE_LEAD_CRM_TO,
  };
  process.env.CRM_SOFT_LEAD_API = "on";
  process.env.CRM_HANDOFF_URL = "https://crm.example/api/handoff/lease";
  process.env.CRM_HANDOFF_SECRET = "secret";
  process.env.QUOTE_LEAD_CRM_TO = "client@paulmotorcompany.com";
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify({ ok: true, leadId: "lead-9", referenceId: "x" }), { status: 200 });
  };
  mail.sent.length = 0;
  try {
    const result = await soft.deliverSoftLead(leaseInput, "pal-inquiry-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    assert.equal(result.path, "api");
    assert.equal(result.leadId, "lead-9");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://crm.example/api/handoff/lease");
    assert.equal(calls[0].init.headers.authorization, "Bearer secret");
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.referenceId, "pal-inquiry-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    assert.equal(body.source, "palmetto_inquiry");
    assert.equal(mail.sent.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("non-2xx API falls back to the plain client@ email and reuses referenceId on retry", async () => {
  const previous = {
    CRM_SOFT_LEAD_API: process.env.CRM_SOFT_LEAD_API,
    CRM_HANDOFF_URL: process.env.CRM_HANDOFF_URL,
    QUOTE_LEAD_CRM_TO: process.env.QUOTE_LEAD_CRM_TO,
  };
  process.env.CRM_SOFT_LEAD_API = "on";
  process.env.CRM_HANDOFF_URL = "https://crm.example/api/handoff/lease";
  process.env.QUOTE_LEAD_CRM_TO = "client@paulmotorcompany.com";
  const bodies = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    return new Response("nope", { status: 503 });
  };
  mail.sent.length = 0;
  try {
    const result = await soft.deliverSoftLead(leaseInput, "pal-inquiry-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    assert.equal(result.path, "email");
    assert.equal(bodies.length, 2);
    assert.equal(bodies[0].referenceId, bodies[1].referenceId);
    assert.equal(mail.sent.length, 1);
    assert.equal(mail.sent[0].to, "client@paulmotorcompany.com");
    assert.equal(mail.sent[0].plain, true);
    assert.equal(mail.sent[0].subject, "[Leasing] Palmetto quote request");
    assert.doesNotMatch(mail.sent[0].text, /VIN/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("email-only quote leads still send CRM-safe first and last names", () => {
  const payload = soft.buildSoftLeadPayload({
    ...leaseInput,
    customer: { ...leaseInput.customer, firstName: "", lastName: "", phone: "" },
  });
  assert.equal(payload.source, "palmetto_inquiry");
  assert.equal(payload.customer.email, "alex@example.com");
  assert.equal(payload.customer.phone, "");
  assert.equal(payload.customer.firstName, "alex");
  assert.equal(payload.customer.lastName, "Inquiry");
  assert.equal(payload.customer.name, "alex Inquiry");
  const rendered = soft.formatSoftLeadCrmEmail({
    ...leaseInput,
    customer: { ...leaseInput.customer, firstName: "", lastName: "", phone: "" },
  });
  assert.match(rendered.text, /^Name: alex Inquiry$/m);
  assert.match(rendered.text, /^Phone: $/m);
});

test("flag off skips the API and uses the fallback email", async () => {
  const previous = {
    CRM_SOFT_LEAD_API: process.env.CRM_SOFT_LEAD_API,
    QUOTE_LEAD_CRM_TO: process.env.QUOTE_LEAD_CRM_TO,
  };
  delete process.env.CRM_SOFT_LEAD_API;
  process.env.QUOTE_LEAD_CRM_TO = "client@paulmotorcompany.com";
  let fetches = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetches += 1;
    return new Response("{}", { status: 200 });
  };
  mail.sent.length = 0;
  try {
    const result = await soft.deliverBuyInquirySoftLead({
      listingSlug: "ferrari-roma",
      customer: leaseInput.customer,
      car: leaseInput.car,
      dealer: leaseInput.dealer,
    });
    assert.equal(fetches, 0);
    assert.equal(result.path, "email");
    assert.equal(mail.sent[0].subject, "[Inventory] Palmetto buy inquiry");
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
