import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { sendMail } from "@/lib/mail/send";
import { parseAlertRecipients } from "@/lib/ads/alerts-config";
import {
  brandName,
  NEW_EXOTIC_QUOTE_SOURCE,
  renderNewExoticQuoteEmail,
  validateNewExoticQuote,
  type NewExoticQuoteInput,
} from "./new-exotic";
import { deliverSoftLead, SOFT_LEAD_FORMS } from "@/lib/crm/soft-lead";
import { withLeadAdContext } from "@/lib/ads/lead-alert.server";

const attributionSchema = z
  .object({
    firstTouch: z.record(z.string(), z.string()).nullable().optional(),
    lastTouch: z.record(z.string(), z.string()).nullable().optional(),
    expiresAt: z.string().optional(),
  })
  .optional();

async function ensureNewExoticQuotesTable() {
  const sql = await getSql();
  await sql`
    create table if not exists new_exotic_quotes (
      id text primary key,
      created_at timestamptz not null default now(),
      language text not null default 'en',
      brand text not null,
      brand_param text not null default '',
      model_trim text not null default '',
      allocation_status text not null,
      dealer_name text not null default '',
      term_months integer not null,
      km_per_year integer not null,
      down_payment text not null,
      lease_use text not null,
      province text not null,
      timeline text not null,
      first_name text not null,
      last_name text not null,
      email text not null,
      phone text not null,
      looking_for text not null default '',
      consent_contact boolean not null default false,
      attribution_json text not null default '{}',
      payload_json text not null default '{}',
      emailed_at timestamptz,
      email_error text not null default ''
    )
  `;
}

export const submitNewExoticQuote = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        brand: z.string().max(40),
        brandParam: z.string().max(40).optional(),
        modelTrim: z.string().max(120),
        allocationStatus: z.string().max(20),
        dealerName: z.string().max(120).optional(),
        termMonths: z.number().int(),
        kmPerYear: z.number(),
        downPayment: z.string().max(40),
        leaseUse: z.string().max(20),
        province: z.string().max(40),
        timeline: z.string().max(20),
        firstName: z.string().max(60),
        lastName: z.string().max(60),
        email: z.string().max(160),
        phone: z.string().max(40),
        lookingFor: z.string().max(2000).optional(),
        consentContact: z.boolean(),
        language: z.enum(["en", "fr"]),
        attribution: attributionSchema,
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const checked = validateNewExoticQuote(data as NewExoticQuoteInput);
    if (!checked.ok) throw new Error(checked.error);

    const id = `neq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const record = { ...checked.value, id };
    const payload = {
      source: NEW_EXOTIC_QUOTE_SOURCE,
      kind: "quote_lead",
      ...record,
    };

    await ensureNewExoticQuotesTable();
    const sql = await getSql();
    await sql`
      insert into new_exotic_quotes (
        id, language, brand, brand_param, model_trim, allocation_status, dealer_name,
        term_months, km_per_year, down_payment, lease_use, province, timeline,
        first_name, last_name, email, phone, looking_for, consent_contact,
        attribution_json, payload_json
      ) values (
        ${record.id}, ${record.language}, ${record.brand}, ${record.brandParam},
        ${record.modelTrim}, ${record.allocationStatus}, ${record.dealerName},
        ${record.termMonths}, ${record.kmPerYear}, ${record.downPayment}, ${record.leaseUse},
        ${record.province}, ${record.timeline}, ${record.firstName}, ${record.lastName},
        ${record.email}, ${record.phone}, ${record.lookingFor}, ${true},
        ${JSON.stringify(record.attribution || {})}, ${JSON.stringify(payload)}
      )
    `;

    const downDigits = Number(String(record.downPayment).replace(/[^0-9.]/g, ""));
    const crm = await deliverSoftLead({
      form: SOFT_LEAD_FORMS.newExotic,
      message: record.lookingFor || undefined,
      listingSlug: record.brandParam || record.brand,
      attribution: record.attribution,
      customer: {
        firstName: record.firstName,
        lastName: record.lastName,
        email: record.email,
        phone: record.phone,
        province: record.province,
      },
      car: {
        make: brandName(record.brand) || record.brand,
        model: record.modelTrim,
        label: [brandName(record.brand) || record.brand, record.modelTrim].filter(Boolean).join(" "),
      },
      dealer: {
        name: record.dealerName,
      },
      quote: {
        price: 0,
        term: record.termMonths,
        kmPerYear: record.kmPerYear,
        down: Number.isFinite(downDigits) && !/%/.test(record.downPayment) ? downDigits : 0,
        monthly: 0,
      },
    });

    const recipients = parseAlertRecipients();
    let emailed = false;
    let emailError = crm.ok ? "" : crm.error || "";
    if (recipients.length) {
      const rendered = await withLeadAdContext(renderNewExoticQuoteEmail(record), {
        attribution: record.attribution,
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
          update new_exotic_quotes
          set emailed_at = now(), email_error = ''
          where id = ${record.id}
        `;
      } else {
        await sql`
          update new_exotic_quotes
          set email_error = ${emailError}
          where id = ${record.id}
        `;
      }
    }

    return {
      ok: true as const,
      id: record.id,
      stored: true as const,
      emailed,
      crm: crm.path,
    };
  });
