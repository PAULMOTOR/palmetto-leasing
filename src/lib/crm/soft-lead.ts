/**
 * Shared Palmetto soft-lead delivery.
 * Used by Email me this quote, /lease-new, and the buy inquiry.
 * Primary path: POST the existing CRM /api/handoff/lease when CRM_SOFT_LEAD_API=on.
 * Fallback: plain-text email to QUOTE_LEAD_CRM_TO.
 */
import { sendMail } from "@/lib/mail/send";
import { sendAttributionToCrm } from "./handoff";

export const SOFT_LEAD_SOURCE = "palmetto_inquiry";

export const SOFT_LEAD_FORMS = {
  quoteEmail: "Palmetto quote email",
  newExotic: "Palmetto new exotic quote",
  buyInquiry: "Palmetto buy inquiry",
} as const;

export type SoftLeadForm = (typeof SOFT_LEAD_FORMS)[keyof typeof SOFT_LEAD_FORMS];

export type SoftLeadAttribution = {
  firstTouch?: Record<string, string> | null;
  lastTouch?: Record<string, string> | null;
  expiresAt?: string;
};

export type SoftLeadInput = {
  form: SoftLeadForm;
  message?: string;
  listingSlug?: string;
  attribution?: SoftLeadAttribution | null;
  customer: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    province?: string;
  };
  car: {
    stock?: string;
    year?: number | null;
    make?: string;
    model?: string;
    trim?: string;
    odometerKm?: number | null;
    vin?: string;
    label: string;
  };
  dealer: {
    slug?: string;
    name: string;
  };
  quote?: {
    price: number;
    term: number;
    kmPerYear: number;
    down: number;
    monthly: number;
  };
};

export type SoftLeadPayload = {
  source: typeof SOFT_LEAD_SOURCE;
  referenceId: string;
  notes: string;
  customer: {
    firstName: string;
    lastName: string;
    name: string;
    email: string;
    phone: string;
    province: string;
  };
  car: {
    stock: string;
    year: number | null;
    make: string;
    model: string;
    trim: string;
    odometerKm: number | null;
    vin?: string;
  };
  dealer: {
    slug: string;
    name: string;
  };
  quote?: {
    price: number;
    term: number;
    kmPerYear: number;
    down: number;
    monthly: number;
  };
  attribution?: SoftLeadAttribution;
};

export type SoftLeadResult = {
  ok: boolean;
  path: "api" | "email" | "none";
  referenceId: string;
  leadId?: string;
  duplicate?: boolean;
  emailed: boolean;
  error?: string;
};

function clip(value: unknown, max = 200): string {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}

function dollars(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "";
  return digits > 0 ? value.toFixed(digits) : String(Math.round(value));
}

export function crmSoftLeadApiEnabled(raw = process.env.CRM_SOFT_LEAD_API): boolean {
  const value = String(raw ?? "")
    .trim()
    .toLowerCase();
  return value === "on" || value === "true" || value === "1" || value === "yes";
}

export function crmSoftLeadUrl(handoffUrl = process.env.CRM_HANDOFF_URL): string {
  return String(handoffUrl || "").trim();
}

export function softLeadReferenceId(uuid = crypto.randomUUID()): string {
  return `pal-inquiry-${uuid}`;
}

export function isBuySoftLead(form: SoftLeadForm): boolean {
  return form === SOFT_LEAD_FORMS.buyInquiry;
}

export function defaultSoftLeadMessage(form: SoftLeadForm): string {
  if (form === SOFT_LEAD_FORMS.buyInquiry) return "I want to buy this car.";
  return "Please email me this quote.";
}

/**
 * CRM /api/handoff/lease still expects a first and last name.
 * Email-only quote saves keep the same payload shape and fill a stable fallback.
 */
export function crmSafeCustomerName(
  firstName: string,
  lastName: string,
  email: string,
): { firstName: string; lastName: string; name: string } {
  const first = clip(firstName, 60);
  const last = clip(lastName, 60);
  if (first && last) return { firstName: first, lastName: last, name: `${first} ${last}` };
  if (first) return { firstName: first, lastName: last || "Inquiry", name: `${first} ${last || "Inquiry"}`.trim() };
  if (last) return { firstName: first || "Quote", lastName: last, name: `${first || "Quote"} ${last}`.trim() };
  const local = clip(String(email || "").split("@")[0] || "Quote", 60) || "Quote";
  return { firstName: local, lastName: "Inquiry", name: `${local} Inquiry` };
}

export function parseSoftLeadCrmRecipients(raw = process.env.QUOTE_LEAD_CRM_TO): string[] {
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

export function buildSoftLeadPayload(
  input: SoftLeadInput,
  referenceId = softLeadReferenceId(),
): SoftLeadPayload {
  const message = clip(input.message, 2000) || defaultSoftLeadMessage(input.form);
  const identity = crmSafeCustomerName(
    input.customer.firstName,
    input.customer.lastName,
    input.customer.email,
  );
  const payload: SoftLeadPayload = {
    source: SOFT_LEAD_SOURCE,
    referenceId,
    notes: `${input.form}\n${message}`,
    customer: {
      firstName: identity.firstName,
      lastName: identity.lastName,
      name: identity.name,
      email: clip(input.customer.email, 160).toLowerCase(),
      phone: clip(input.customer.phone, 40),
      province: clip(input.customer.province, 8).toUpperCase(),
    },
    car: {
      stock: clip(input.car.stock, 80),
      year: input.car.year ?? null,
      make: clip(input.car.make, 80),
      model: clip(input.car.model, 80),
      trim: clip(input.car.trim, 80),
      odometerKm:
        input.car.odometerKm == null || !Number.isFinite(input.car.odometerKm)
          ? null
          : Math.round(input.car.odometerKm),
      ...(clip(input.car.vin, 32) ? { vin: clip(input.car.vin, 32).toUpperCase() } : {}),
    },
    dealer: {
      slug: clip(input.dealer.slug, 80),
      name: clip(input.dealer.name, 120),
    },
  };
  if (!isBuySoftLead(input.form) && input.quote) {
    payload.quote = {
      price: input.quote.price,
      term: input.quote.term,
      kmPerYear: input.quote.kmPerYear,
      down: input.quote.down,
      monthly: input.quote.monthly,
    };
  }
  if (sendAttributionToCrm() && input.attribution) {
    payload.attribution = {
      firstTouch: input.attribution.firstTouch ?? null,
      lastTouch: input.attribution.lastTouch ?? null,
      expiresAt: input.attribution.expiresAt,
    };
  }
  return payload;
}

export function formatSoftLeadCrmEmail(input: SoftLeadInput): { subject: string; text: string } {
  const buy = isBuySoftLead(input.form);
  const message = clip(input.message, 2000) || defaultSoftLeadMessage(input.form);
  const identity = crmSafeCustomerName(
    input.customer.firstName,
    input.customer.lastName,
    input.customer.email,
  );
  const name = identity.name;
  const lines = [
    buy ? "Desk: Inventory" : "Desk: Leasing",
    `Name: ${name}`,
    `Email: ${clip(input.customer.email, 160).toLowerCase()}`,
    `Phone: ${clip(input.customer.phone, 40)}`,
    `Vehicle: ${clip(input.car.label, 160)}`,
    `Stock Number: ${clip(input.car.stock, 80)}`,
    `Province: ${clip(input.customer.province, 8).toUpperCase()}`,
    "Message:",
    message,
    input.form,
    `Dealer ${clip(input.dealer.name, 120)}`,
    `Dealer slug ${clip(input.dealer.slug, 80)}`,
    `Listing slug ${clip(input.listingSlug, 160)}`,
  ];
  if (!buy && input.quote) {
    lines.push(
      `Price ${dollars(input.quote.price)}`,
      `Term ${dollars(input.quote.term)}`,
      `Km per year ${dollars(input.quote.kmPerYear)}`,
      `Down payment ${dollars(input.quote.down)}`,
      `Monthly ${dollars(input.quote.monthly, 2)}`,
    );
  }
  return {
    subject: buy ? "[Inventory] Palmetto buy inquiry" : "[Leasing] Palmetto quote request",
    text: lines.join("\n"),
  };
}

function readLeadId(body: { leadId?: string; id?: string; crmLeadId?: string }): string | undefined {
  return body.leadId || body.crmLeadId || body.id;
}

async function postSoftLead(
  payload: SoftLeadPayload,
): Promise<{ ok: boolean; leadId?: string; duplicate?: boolean; error?: string }> {
  const url = crmSoftLeadUrl();
  const secret = process.env.CRM_HANDOFF_SECRET?.trim();
  if (!url) return { ok: false, error: "CRM_HANDOFF_URL is not configured" };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(secret ? { authorization: `Bearer ${secret}` } : {}),
        "x-palmetto-reference": payload.referenceId,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12_000),
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) return { ok: false, error: `CRM soft lead failed (${res.status})` };
    let leadId: string | undefined;
    let duplicate = false;
    try {
      const body = JSON.parse(text) as {
        leadId?: string;
        id?: string;
        crmLeadId?: string;
        duplicate?: boolean;
      };
      leadId = readLeadId(body);
      duplicate = body.duplicate === true;
    } catch {
      /* 2xx with an empty body still counts as accepted */
    }
    if (leadId) console.info("[crm-soft-lead] leadId", leadId, payload.referenceId);
    return { ok: true, leadId, duplicate };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function emailSoftLeadFallback(input: SoftLeadInput): Promise<{ emailed: boolean; error?: string }> {
  const recipients = parseSoftLeadCrmRecipients();
  if (!recipients.length) return { emailed: false, error: "QUOTE_LEAD_CRM_TO is not set" };
  const rendered = formatSoftLeadCrmEmail(input);
  let emailed = false;
  let error = "";
  for (const to of recipients) {
    const result = await sendMail({
      to,
      subject: rendered.subject,
      text: rendered.text,
      plain: true,
    });
    if (result.ok) emailed = true;
    else error = result.error || "CRM email failed";
  }
  return { emailed, error: emailed ? undefined : error };
}

export async function deliverSoftLead(
  input: SoftLeadInput,
  referenceId = softLeadReferenceId(),
): Promise<SoftLeadResult> {
  const payload = buildSoftLeadPayload(input, referenceId);
  if (crmSoftLeadApiEnabled()) {
    let api = await postSoftLead(payload);
    if (!api.ok) api = await postSoftLead(payload);
    if (api.ok) {
      return {
        ok: true,
        path: "api",
        referenceId: payload.referenceId,
        leadId: api.leadId,
        duplicate: api.duplicate,
        emailed: false,
      };
    }
  }
  const fallback = await emailSoftLeadFallback(input);
  return {
    ok: fallback.emailed,
    path: fallback.emailed ? "email" : "none",
    referenceId: payload.referenceId,
    emailed: fallback.emailed,
    error: fallback.error,
  };
}

export function deliverBuyInquirySoftLead(
  input: Omit<SoftLeadInput, "form" | "quote">,
  referenceId?: string,
): Promise<SoftLeadResult> {
  return deliverSoftLead({ ...input, form: SOFT_LEAD_FORMS.buyInquiry }, referenceId);
}
