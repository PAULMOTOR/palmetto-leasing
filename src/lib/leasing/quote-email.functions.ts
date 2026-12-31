import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { sendMail } from "@/lib/mail/send";
import { calculatePublicLease } from "./public-quote";
import { publicTaxOnMonthly } from "./public-tax";
import { loadQuoteSettingsAsync } from "./quote-config";
import { isLeaseProvince, normalizeShopperProvince } from "./shopper-province";
import { vehicleDisplayTitle } from "./vehicle-label";
import { applyUsdCadPrices } from "./usd-cad";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import {
  QUOTE_EMAIL_SOURCE,
  parseQuoteAlertRecipients,
  renderQuoteAlertEmail,
  renderShopperQuoteEmail,
  shopperCarUrl,
  validateQuoteEmail,
  type QuoteEmailAttribution,
  type QuoteEmailRecord,
} from "./quote-email";
import { deliverSoftLead, SOFT_LEAD_FORMS } from "@/lib/crm/soft-lead";
import { loadAdSessionForLead } from "@/lib/ads/lead-alert.server";
import type { Vehicle } from "./types";

const attributionSchema = z
  .object({
    firstTouch: z.record(z.string(), z.string()).nullable().optional(),
    lastTouch: z.record(z.string(), z.string()).nullable().optional(),
    expiresAt: z.string().optional(),
  })
  .optional();

async function ensureQuoteEmailsTable() {
  const sql = await getSql();
  await sql`
    create table if not exists quote_emails (
      id text primary key,
      created_at timestamptz not null default now(),
      language text not null default 'en',
      first_name text not null,
      last_name text not null,
      email text not null,
      phone text not null default '',
      consent_contact boolean not null default false,
      vehicle_id text not null default '',
      vehicle_slug text not null default '',
      vehicle_label text not null default '',
      dealer_name text not null default '',
      dealer_slug text not null default '',
      stock_number text not null default '',
      vin text not null default '',
      price_cents bigint not null default 0,
      term_months integer not null,
      km_per_year integer not null,
      down_payment_cents bigint not null default 0,
      down_payment_rate numeric(6, 4) not null default 0,
      province text not null default '',
      monthly_cents bigint not null default 0,
      monthly_tax_cents bigint not null default 0,
      residual_cents bigint not null default 0,
      page_url text not null default '',
      attribution_json text not null default '{}',
      payload_json text not null default '{}',
      shopper_emailed_at timestamptz,
      lead_emailed_at timestamptz,
      email_error text not null default ''
    )
  `;
  await sql`alter table quote_emails add column if not exists stock_number text not null default ''`;
  await sql`alter table quote_emails add column if not exists vin text not null default ''`;
}

export const submitQuoteEmail = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        vehicleId: z.string().min(1).max(80),
        firstName: z.string().max(60),
        lastName: z.string().max(60),
        email: z.string().max(160),
        phone: z.string().max(40).optional(),
        consentContact: z.boolean(),
        province: z.string().max(40),
        termMonths: z.number().int(),
        downPaymentRate: z.number().min(0).max(0.5),
        kmPerYear: z.number().int().min(6000).max(200000),
        language: z.enum(["en", "fr"]),
        pageUrl: z.string().max(500).optional(),
        attribution: attributionSchema,
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const province = normalizeShopperProvince(data.province);
    const checked = validateQuoteEmail({ ...data, province });
    if (!checked.ok) throw new Error(checked.error);
    if (!isLeaseProvince(province)) throw new Error("Select your province");

    await ensurePortalSchema();
    await ensureQuoteEmailsTable();
    const sql = await getSql();
    await applyUsdCadPrices(sql);

    const rows = await sql<Vehicle & { dealer_name: string }>`
      select v.*, d.name as dealer_name
      from vehicles v
      join dealerships d on d.id = v.dealership_id
      where v.id = ${data.vehicleId}
      limit 1
    `;
    const vehicle = rows[0];
    if (!vehicle) throw new Error("Vehicle not found");

    const settings = {
      ...(await loadQuoteSettingsAsync()),
      termMonths: data.termMonths,
      downPaymentRate: data.downPaymentRate,
      kmPerYear: data.kmPerYear,
    };
    const quote = calculatePublicLease(Number(vehicle.price_cents), settings);
    const tax = publicTaxOnMonthly(quote.monthlyPaymentCents, Number(vehicle.price_cents), province);
    if (!tax) throw new Error("Select your province");

    const language = data.language === "fr" ? "fr" : "en";
    const id = `qe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const record: QuoteEmailRecord = {
      id,
      language,
      firstName: checked.value.firstName,
      lastName: checked.value.lastName,
      email: checked.value.email,
      phone: checked.value.phone,
      vehicleId: vehicle.id,
      vehicleSlug: vehicle.slug,
      vehicleLabel: vehicleDisplayTitle({
        year: Number(vehicle.year),
        make: vehicle.make,
        model: vehicle.model,
        trim: vehicle.trim,
        slug: vehicle.slug,
      }),
      dealerName: vehicle.dealer_name || "",
      dealerSlug: vehicle.dealership_id || "",
      stockNumber: String(vehicle.stock_number || "").trim(),
      vin: String(vehicle.vin || "").trim(),
      priceCents: Number(vehicle.price_cents),
      termMonths: quote.termMonths,
      kmPerYear: quote.kmPerYear,
      downPaymentCents: quote.downPaymentCents,
      downPaymentRate: quote.downRate,
      province,
      monthlyCents: quote.monthlyPaymentCents,
      monthlyWithTaxCents: tax.monthlyAllInCents,
      residualCents: quote.residualCents,
      pageUrl: checked.value.pageUrl || "",
      carUrl: shopperCarUrl(vehicle.slug, language),
      attribution: (data.attribution || {}) as QuoteEmailAttribution,
    };

    const payload = { source: QUOTE_EMAIL_SOURCE, kind: "quote_lead", ...record };
    await sql`
      insert into quote_emails (
        id, language, first_name, last_name, email, phone, consent_contact,
        vehicle_id, vehicle_slug, vehicle_label, dealer_name, dealer_slug,
        stock_number, vin,
        price_cents, term_months, km_per_year, down_payment_cents, down_payment_rate,
        province, monthly_cents, monthly_tax_cents, residual_cents, page_url,
        attribution_json, payload_json
      ) values (
        ${record.id}, ${record.language}, ${record.firstName}, ${record.lastName},
        ${record.email}, ${record.phone}, ${true},
        ${record.vehicleId}, ${record.vehicleSlug}, ${record.vehicleLabel},
        ${record.dealerName}, ${record.dealerSlug},
        ${record.stockNumber}, ${record.vin},
        ${record.priceCents}, ${record.termMonths}, ${record.kmPerYear},
        ${record.downPaymentCents}, ${record.downPaymentRate},
        ${record.province}, ${record.monthlyCents}, ${tax.monthlyTaxCents},
        ${record.residualCents}, ${record.pageUrl},
        ${JSON.stringify(record.attribution || {})}, ${JSON.stringify(payload)}
      )
    `;

    const errors: string[] = [];
    const shopperMail = renderShopperQuoteEmail(record);
    const shopperSent = await sendMail({
      to: record.email,
      subject: shopperMail.subject,
      text: shopperMail.text,
      html: shopperMail.html,
    });
    if (shopperSent.ok) {
      await sql`update quote_emails set shopper_emailed_at = now() where id = ${record.id}`;
    } else {
      errors.push(shopperSent.error || "Shopper email failed");
    }

    const crm = await deliverSoftLead({
      form: SOFT_LEAD_FORMS.quoteEmail,
      listingSlug: record.vehicleSlug,
      attribution: record.attribution,
      customer: {
        firstName: record.firstName,
        lastName: record.lastName,
        email: record.email,
        phone: record.phone,
        province: record.province,
      },
      car: {
        stock: record.stockNumber,
        year: Number(vehicle.year) || null,
        make: vehicle.make,
        model: vehicle.model,
        trim: vehicle.trim,
        odometerKm: Number(vehicle.mileage) || 0,
        vin: record.vin,
        label: record.vehicleLabel,
      },
      dealer: {
        slug: record.dealerSlug,
        name: record.dealerName,
      },
      quote: {
        price: Math.round(record.priceCents / 100),
        term: record.termMonths,
        kmPerYear: record.kmPerYear,
        down: Math.round(record.downPaymentCents / 100),
        monthly: Math.round(record.monthlyCents) / 100,
      },
    });
    let leadSent = crm.ok;
    if (!crm.ok && crm.error) errors.push(crm.error);

    const alertMail = renderQuoteAlertEmail(record, await loadAdSessionForLead(record.attribution));
    for (const to of parseQuoteAlertRecipients()) {
      const result = await sendMail({
        to,
        subject: alertMail.subject,
        text: alertMail.text,
        html: alertMail.html,
      });
      if (result.ok) leadSent = true;
      else errors.push(result.error || `Lead email failed for ${to}`);
    }
    if (leadSent) {
      await sql`update quote_emails set lead_emailed_at = now() where id = ${record.id}`;
    }

    if (errors.length) {
      await sql`update quote_emails set email_error = ${errors.join("; ")} where id = ${record.id}`;
    }

    return {
      ok: true as const,
      id: record.id,
      stored: true as const,
      emailed: shopperSent.ok,
    };
  });
