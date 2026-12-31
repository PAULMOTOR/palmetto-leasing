import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { sendMail } from "@/lib/mail/send";
import { parseAlertRecipients } from "@/lib/ads/alerts-config";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { deliverBuyInquirySoftLead } from "@/lib/crm/soft-lead";
import { withLeadAdContext } from "@/lib/ads/lead-alert.server";
import {
  renderBuyInquiryEmail,
  validateBuyInquiry,
  type BuyInquiryInput,
} from "./buy-inquiry";

function splitCustomerName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || name.trim(),
    lastName: parts.slice(1).join(" "),
  };
}

const attributionSchema = z
  .object({
    firstTouch: z.record(z.string(), z.string()).nullable().optional(),
    lastTouch: z.record(z.string(), z.string()).nullable().optional(),
    expiresAt: z.string().optional(),
  })
  .optional();

async function ensureBuyInquiriesTable() {
  const sql = await getSql();
  await sql`
    create table if not exists buy_inquiries (
      id text primary key,
      created_at timestamptz not null default now(),
      vehicle_id text not null default '',
      vehicle_slug text not null default '',
      vehicle_label text not null default '',
      dealer_name text not null default '',
      dealer_city text not null default '',
      price_cents integer not null default 0,
      customer_name text not null,
      customer_email text not null,
      customer_phone text not null,
      message text not null default '',
      intent text not null,
      language text not null default 'en',
      attribution_json text not null default '{}',
      payload_json text not null default '{}',
      emailed_at timestamptz,
      email_error text not null default ''
    )
  `;
}

export const submitBuyInquiry = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        vehicleId: z.string().max(80).optional(),
        vehicleSlug: z.string().max(160).optional(),
        vehicleLabel: z.string().max(160).optional(),
        dealerName: z.string().max(120).optional(),
        dealerCity: z.string().max(80).optional(),
        priceCents: z.number().optional(),
        name: z.string().max(120),
        email: z.string().max(160),
        phone: z.string().max(40),
        message: z.string().max(2000).optional(),
        intent: z.string().max(40),
        language: z.enum(["en", "fr"]),
        attribution: attributionSchema,
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const checked = validateBuyInquiry(data as BuyInquiryInput);
    if (!checked.ok) throw new Error(checked.error);

    let vehicleLabel = checked.value.vehicleLabel;
    let dealerName = checked.value.dealerName;
    let dealerCity = checked.value.dealerCity;
    let priceCents = checked.value.priceCents;
    let vehicleId = checked.value.vehicleId;
    let vehicleSlug = checked.value.vehicleSlug;
    let year: number | null = null;
    let make = "";
    let model = "";
    let trim = "";
    let mileage: number | null = null;
    let vin = "";
    let stock = "";
    let dealerSlug = "";

    try {
      const sql = await getSql();
      const rows = await sql<{
        id: string;
        slug: string;
        year: number;
        make: string;
        model: string;
        trim: string;
        mileage: number;
        vin: string | null;
        stock_number: string | null;
        price_cents: number;
        dealer_name: string;
        dealer_city: string;
        dealer_slug: string;
      }>`
        select v.id, v.slug, v.year, v.make, v.model, v.trim, v.mileage, v.vin, v.stock_number, v.price_cents,
               d.name as dealer_name, d.city as dealer_city, d.slug as dealer_slug
        from vehicles v
        join dealerships d on d.id = v.dealership_id
        where v.status = 'active'
          and (
            (${vehicleId} <> '' and v.id = ${vehicleId})
            or (${vehicleSlug} <> '' and v.slug = ${vehicleSlug})
          )
        limit 1
      `;
      const row = rows[0];
      if (row) {
        vehicleId = row.id;
        vehicleSlug = row.slug;
        vehicleLabel = vehicleDisplayTitle(row);
        dealerName = row.dealer_name || dealerName;
        dealerCity = row.dealer_city || dealerCity;
        priceCents = Number(row.price_cents) || priceCents;
        year = Number(row.year) || null;
        make = row.make || "";
        model = row.model || "";
        trim = row.trim || "";
        mileage = Number.isFinite(Number(row.mileage)) ? Number(row.mileage) : null;
        vin = row.vin || "";
        stock = row.stock_number || "";
        dealerSlug = row.dealer_slug || "";
      }
    } catch {
      /* keep the client-supplied listing snapshot */
    }

    const id = `buy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const record = {
      ...checked.value,
      id,
      vehicleId,
      vehicleSlug,
      vehicleLabel,
      dealerName,
      dealerCity,
      priceCents,
    };
    const payload = {
      source: "palmetto_buy_inquiry",
      kind: "buy_inquiry",
      ...record,
    };

    await ensureBuyInquiriesTable();
    const sql = await getSql();
    await sql`
      insert into buy_inquiries (
        id, vehicle_id, vehicle_slug, vehicle_label, dealer_name, dealer_city, price_cents,
        customer_name, customer_email, customer_phone, message, intent, language,
        attribution_json, payload_json
      ) values (
        ${record.id}, ${record.vehicleId}, ${record.vehicleSlug}, ${record.vehicleLabel},
        ${record.dealerName}, ${record.dealerCity}, ${record.priceCents},
        ${record.name}, ${record.email}, ${record.phone}, ${record.message}, ${record.intent},
        ${record.language}, ${JSON.stringify(record.attribution || {})}, ${JSON.stringify(payload)}
      )
    `;

    const recipients = parseAlertRecipients();
    let emailed = false;
    let emailError = "";
    if (recipients.length) {
      const rendered = await withLeadAdContext(renderBuyInquiryEmail(record), {
        attribution: (record.attribution || null) as {
          firstTouch?: Record<string, string> | null;
          lastTouch?: Record<string, string> | null;
        } | null,
      });
      for (const to of recipients) {
        const result = await sendMail({
          to,
          subject: rendered.subject,
          text: rendered.text,
          html: rendered.html,
        });
        if (result.ok) emailed = true;
        else emailError = result.error || "Mail failed";
      }
      if (emailed) {
        await sql`
          update buy_inquiries
          set emailed_at = now(), email_error = ''
          where id = ${record.id}
        `;
      } else {
        await sql`
          update buy_inquiries
          set email_error = ${emailError}
          where id = ${record.id}
        `;
      }
    }

    const names = splitCustomerName(record.name);
    const intentLabel = record.intent === "buy_outright" ? "Buy outright" : "Interested in leasing";
    const crmMessage = [intentLabel, record.message].filter(Boolean).join("\n");
    let crm: Awaited<ReturnType<typeof deliverBuyInquirySoftLead>> | null = null;
    try {
      crm = await deliverBuyInquirySoftLead(
        {
          message: crmMessage,
          listingSlug: record.vehicleSlug,
          attribution: (record.attribution || null) as {
            firstTouch?: Record<string, string> | null;
            lastTouch?: Record<string, string> | null;
            expiresAt?: string;
          } | null,
          customer: {
            firstName: names.firstName,
            lastName: names.lastName,
            email: record.email,
            phone: record.phone,
          },
          car: {
            stock,
            year,
            make,
            model,
            trim,
            odometerKm: mileage,
            vin,
            label: record.vehicleLabel,
          },
          dealer: {
            slug: dealerSlug,
            name: record.dealerName,
          },
        },
        record.id,
      );
    } catch (err) {
      console.warn("[buy-inquiry] CRM soft lead failed", err);
    }

    return {
      ok: true as const,
      id: record.id,
      stored: true as const,
      emailed,
      crm: crm?.ok ? crm.path : ("held" as const),
    };
  });
