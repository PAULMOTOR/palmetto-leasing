/**
 * Shopper "Email me this quote" copy, validation, and mail bodies.
 * Quote leads only — not a credit application, and no dealer notification.
 */
import { isPhoneLineOpen } from "./contact";
import { palmettoOrigin } from "./thumb-url";
import { vehiclePath } from "./vehicle-path";
import { formatCadExactLocale, formatCadLocale, formatNumberLocale } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/locale";
import { QUOTE_DISCLOSURE } from "./legal";
import { t } from "@/lib/i18n/copy";

export const QUOTE_EMAIL_SOURCE = "palmetto_quote_email";

export type QuoteEmailAttribution = {
  firstTouch?: Record<string, string> | null;
  lastTouch?: Record<string, string> | null;
  expiresAt?: string;
};

export type QuoteEmailInput = {
  vehicleId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  consentContact: boolean;
  province: string;
  termMonths: number;
  downPaymentRate: number;
  kmPerYear: number;
  language: Locale;
  pageUrl?: string;
  attribution?: QuoteEmailAttribution;
};

export type QuoteEmailRecord = {
  id: string;
  language: Locale;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  vehicleId: string;
  vehicleSlug: string;
  vehicleLabel: string;
  dealerName: string;
  dealerSlug: string;
  stockNumber: string;
  vin: string;
  priceCents: number;
  termMonths: number;
  kmPerYear: number;
  downPaymentCents: number;
  downPaymentRate: number;
  province: string;
  monthlyCents: number;
  monthlyWithTaxCents: number;
  residualCents: number;
  pageUrl: string;
  carUrl: string;
  attribution: QuoteEmailAttribution;
};

export const QUOTE_LEAD_CRM_SUBJECT = "[Leasing] Email me this quote";

export type QuoteLeadCrmFields = {
  name: string;
  email: string;
  phone: string;
  vehicle: string;
  stock: string;
  term: string;
  km: string;
  downPayment: string;
  dealer: string;
  dealerSlug: string;
  listing: string;
  vin: string;
  price: string;
  province: string;
  monthly: string;
  page: string;
  gclid: string;
  utm: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clip(value: string | null | undefined, max: number): string {
  return String(value || "")
    .trim()
    .slice(0, max);
}

export function validateQuoteEmail(input: QuoteEmailInput):
  | { ok: true; value: Omit<QuoteEmailInput, "phone"> & { phone: string; firstName: string; lastName: string; email: string } }
  | { ok: false; error: string } {
  const firstName = clip(input.firstName, 60);
  const lastName = clip(input.lastName, 60);
  const email = clip(input.email, 160).toLowerCase();
  const phone = clip(input.phone, 40);
  if (!clip(input.vehicleId, 80)) return { ok: false, error: "Vehicle not found" };
  if (!firstName || !lastName) return { ok: false, error: "First and last name are required" };
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Enter a valid email" };
  if (!input.consentContact) return { ok: false, error: "Email consent required" };
  if (!clip(input.province, 8)) return { ok: false, error: "Select your province" };
  if (!Number.isFinite(input.termMonths) || input.termMonths < 12 || input.termMonths > 72) {
    return { ok: false, error: "Choose a lease term" };
  }
  return {
    ok: true,
    value: {
      ...input,
      firstName,
      lastName,
      email,
      phone,
      pageUrl: clip(input.pageUrl, 500),
    },
  };
}

function attributionTouch(attribution: QuoteEmailAttribution | null | undefined): Record<string, string> {
  return { ...(attribution?.firstTouch || {}), ...(attribution?.lastTouch || {}) };
}

function dollarsPlain(cents: number, fractionDigits = 0): string {
  const amount = Math.max(0, Number(cents) || 0) / 100;
  return fractionDigits > 0 ? amount.toFixed(fractionDigits) : String(Math.round(amount));
}

function utmLine(touch: Record<string, string>): string {
  return ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]
    .map((key) => (touch[key] ? `${key}=${touch[key]}` : ""))
    .filter(Boolean)
    .join(" ");
}

export function quoteLeadCrmFieldsFromRecord(record: QuoteEmailRecord): QuoteLeadCrmFields {
  const touch = attributionTouch(record.attribution);
  return {
    name: `${record.firstName} ${record.lastName}`.trim(),
    email: record.email,
    phone: record.phone,
    vehicle: record.vehicleLabel,
    stock: record.stockNumber,
    term: String(record.termMonths),
    km: String(record.kmPerYear),
    downPayment: dollarsPlain(record.downPaymentCents),
    dealer: record.dealerName,
    dealerSlug: record.dealerSlug,
    listing: record.vehicleSlug,
    vin: record.vin,
    price: dollarsPlain(record.priceCents),
    province: record.province,
    monthly: dollarsPlain(record.monthlyCents, 2),
    page: record.pageUrl || record.carUrl,
    gclid: touch.gclid || "",
    utm: utmLine(touch),
  };
}

/**
 * CRM email-intake body. Isolated so a later lead-only API can replace this
 * without touching shopper or staff mail.
 */
export function formatQuoteLeadCrmEmail(record: QuoteEmailRecord): { subject: string; text: string } {
  const fields = quoteLeadCrmFieldsFromRecord(record);
  return {
    subject: QUOTE_LEAD_CRM_SUBJECT,
    text: [
      "Desk: Leasing",
      `Name: ${fields.name}`,
      `Email: ${fields.email}`,
      `Phone: ${fields.phone}`,
      `Vehicle: ${fields.vehicle}`,
      `Stock: ${fields.stock}`,
      `Term: ${fields.term}`,
      `Km: ${fields.km}`,
      `Down payment: ${fields.downPayment}`,
      "Source: Palmetto",
      `Dealer: ${fields.dealer}`,
      `Dealer slug: ${fields.dealerSlug}`,
      `Listing: ${fields.listing}`,
      `VIN: ${fields.vin}`,
      `Price: ${fields.price}`,
      `Province: ${fields.province}`,
      `Monthly: ${fields.monthly}`,
      `Page: ${fields.page}`,
      `gclid: ${fields.gclid}`,
      `utm: ${fields.utm}`,
    ].join("\n"),
  };
}

export function quoteAlertSubject(record: QuoteEmailRecord): string {
  const name = `${record.firstName} ${record.lastName}`.trim();
  return `[Palmetto Quote] ${record.vehicleLabel} — ${name}`;
}

export function renderQuoteAlertEmail(record: QuoteEmailRecord): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = quoteAlertSubject(record);
  const rows: [string, string][] = [
    ["Name", `${record.firstName} ${record.lastName}`.trim()],
    ["Email", record.email],
    ["Phone", record.phone || "—"],
    ["Vehicle", record.vehicleLabel],
    ["Stock", record.stockNumber || "—"],
    ["VIN", record.vin || "—"],
    ["Dealer", record.dealerName || "—"],
    ["Listing", record.vehicleSlug],
    ["Price", formatCadLocale(record.priceCents, "en")],
    ["Term", `${record.termMonths} mo`],
    ["Km/yr", String(record.kmPerYear)],
    ["Down payment", formatCadLocale(record.downPaymentCents, "en")],
    ["Province", record.province],
    ["Monthly", formatCadExactLocale(record.monthlyCents, "en")],
    ["Page", record.pageUrl || record.carUrl],
  ];
  const text = [
    "Palmetto quote email request",
    "This is a quote lead, not a credit application.",
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
  ].join("\n");
  const htmlRows = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#6b6b6b;font-size:13px">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;font-size:13px">${escapeHtml(value)}</td></tr>`,
    )
    .join("");
  const html = wrapEmailHtml(
    "Palmetto",
    subject,
    `<p style="margin:0 0 12px;font-size:14px;color:#444">This is a quote lead, not a credit application.</p>
    <table style="width:100%;border-collapse:collapse">${htmlRows}</table>`,
  );
  return { subject, text, html };
}

export function shopperCarUrl(slug: string, language: Locale, origin = palmettoOrigin()): string {
  return `${origin.replace(/\/$/, "")}${vehiclePath(slug, "", language)}`;
}

export function renderShopperQuoteEmail(
  record: QuoteEmailRecord,
  opts: { phoneLineOpen?: boolean } = {},
): { subject: string; text: string; html: string } {
  const locale = record.language === "fr" ? "fr" : "en";
  const phoneOpen = opts.phoneLineOpen ?? isPhoneLineOpen();
  const name = record.firstName;
  const monthly = formatCadExactLocale(record.monthlyCents, locale);
  const monthlyTax = formatCadExactLocale(record.monthlyWithTaxCents, locale);
  const price = formatCadLocale(record.priceCents, locale);
  const down = formatCadLocale(record.downPaymentCents, locale);
  const residual = formatCadLocale(record.residualCents, locale);
  const km = formatNumberLocale(record.kmPerYear, locale);
  const disclosure = locale === "fr" ? t("fr", "quoteDisclosure") : QUOTE_DISCLOSURE;
  const subject =
    locale === "fr"
      ? `Votre estimation Palmetto · ${record.vehicleLabel}`
      : `Your Palmetto quote · ${record.vehicleLabel}`;

  const rows: [string, string][] =
    locale === "fr"
      ? [
          ["Voiture", record.vehicleLabel],
          ["Prix", price],
          ["Durée", `${record.termMonths} mois`],
          ["Km/an", `${km} km`],
          ["Mise de fonds", down],
          ["Province", record.province],
          ["Mensualité avant taxes", `${monthly}/mois`],
          ["Mensualité taxes comprises", `${monthlyTax}/mois`],
          ["Valeur résiduelle", residual],
        ]
      : [
          ["Car", record.vehicleLabel],
          ["Price", price],
          ["Term", `${record.termMonths} mo`],
          ["Km/yr", `${km} km`],
          ["Down payment", down],
          ["Province", record.province],
          ["Monthly before tax", `${monthly}/mo`],
          ["Monthly with tax", `${monthlyTax}/mo`],
          ["Residual", residual],
        ];

  const hello = locale === "fr" ? `Bonjour ${name},` : `Hi ${name},`;
  const intro =
    locale === "fr"
      ? "Voici l’estimation de crédit-bail que vous avez demandée."
      : "Here is the lease estimate you asked us to email.";
  const linkLabel = locale === "fr" ? "Voir cette voiture" : "View this car";
  const phoneLine =
    phoneOpen
      ? locale === "fr"
        ? "Des questions ? Appelez le (514) 767-0126."
        : "Questions? Call (514) 767-0126."
      : "";

  const text = [
    hello,
    "",
    intro,
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    `${linkLabel}: ${record.carUrl}`,
    "",
    disclosure,
    phoneLine,
  ]
    .filter((line, i, arr) => line !== "" || arr[i - 1] !== "")
    .join("\n")
    .trim();

  const htmlRows = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 0;color:#6b6b6b;font-size:13px">${escapeHtml(label)}</td><td style="padding:8px 0;text-align:right;font-weight:600;font-size:13px">${escapeHtml(value)}</td></tr>`,
    )
    .join("");

  const html = wrapEmailHtml(
    "Palmetto",
    subject,
    `<p style="margin:0 0 12px;font-size:15px">${escapeHtml(hello)}</p>
    <p style="margin:0 0 16px;font-size:14px;color:#444">${escapeHtml(intro)}</p>
    <table style="width:100%;border-collapse:collapse">${htmlRows}</table>
    <p style="margin:20px 0 0"><a href="${escapeHtml(record.carUrl)}" style="display:inline-block;background:#1a1a1a;color:#fff;text-decoration:none;border-radius:999px;padding:10px 18px;font-size:14px">${escapeHtml(linkLabel)}</a></p>
    <p style="margin:16px 0 0;font-size:12px;line-height:1.45;color:#6b6b6b">${escapeHtml(disclosure)}</p>
    ${phoneLine ? `<p style="margin:8px 0 0;font-size:12px;color:#6b6b6b">${escapeHtml(phoneLine)}</p>` : ""}`,
  );
  return { subject, text, html };
}

export function parseQuoteCrmRecipients(raw = process.env.QUOTE_LEAD_CRM_TO): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(raw || "").split(",")) {
    const email = part.trim();
    const key = email.toLowerCase();
    if (!email.includes("@") || seen.has(key)) continue;
    seen.add(key);
    out.push(email);
  }
  return out;
}

export function parseQuoteAlertRecipients(
  alertTo = process.env.AD_LEAD_ALERT_TO,
  crmTo = process.env.QUOTE_LEAD_CRM_TO,
): string[] {
  const crm = new Set(parseQuoteCrmRecipients(crmTo).map((email) => email.toLowerCase()));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(alertTo || "").split(",")) {
    const email = part.trim();
    const key = email.toLowerCase();
    if (!email.includes("@") || seen.has(key) || crm.has(key)) continue;
    seen.add(key);
    out.push(email);
  }
  return out;
}

function wrapEmailHtml(kicker: string, title: string, body: string): string {
  return `<!doctype html><html><body style="font-family:Inter,Arial,sans-serif;color:#1a1a1a;background:#ececec;padding:24px">
  <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e2e2e2;border-radius:16px;padding:24px">
    <p style="letter-spacing:.16em;text-transform:uppercase;font-size:11px;color:#9a9a9a;margin:0">${escapeHtml(kicker)}</p>
    <h1 style="font-size:20px;margin:8px 0 16px">${escapeHtml(title)}</h1>
    ${body}
  </div>
</body></html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
