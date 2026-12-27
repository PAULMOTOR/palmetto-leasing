/**
 * New-exotic quote landing: brand params, form values, and validation.
 * This is a quote request, not a credit application.
 */
import { isLeaseProvince, normalizeShopperProvince } from "./shopper-province";

export const NEW_EXOTIC_EN_PATH = "/lease-new";
export const NEW_EXOTIC_FR_PATH = "/fr/credit-bail-neuf";
export const NEW_EXOTIC_QUOTE_SOURCE = "palmetto_new_exotic_quote";

/** Default off until the owner signs off on the French copy. */
export function parseNewExoticFrLive(raw: string | null | undefined): boolean {
  const value = String(raw ?? "")
    .trim()
    .toLowerCase();
  return value === "1" || value === "true" || value === "on" || value === "yes";
}

export const NEW_EXOTIC_BRANDS = [
  { slug: "mclaren", name: "McLaren" },
  { slug: "aston-martin", name: "Aston Martin" },
  { slug: "rolls-royce", name: "Rolls-Royce" },
  { slug: "ferrari", name: "Ferrari" },
  { slug: "lamborghini", name: "Lamborghini" },
  { slug: "bentley", name: "Bentley" },
  { slug: "porsche", name: "Porsche" },
  { slug: "g-wagon", name: "Mercedes-Benz G-Class" },
] as const;

const BRAND_ALIASES: Record<string, NewExoticBrandSlug> = {
  "mercedes-g": "g-wagon",
  "mercedes-benz-g-class": "g-wagon",
  gwagon: "g-wagon",
};

export type NewExoticBrandSlug = (typeof NEW_EXOTIC_BRANDS)[number]["slug"];
export type NewExoticBrandValue = NewExoticBrandSlug | "other";

export const ALLOCATION_STATUSES = ["allocation", "ordering", "looking"] as const;
export type AllocationStatus = (typeof ALLOCATION_STATUSES)[number];

export const LEASE_USES = ["personal", "business"] as const;
export type LeaseUse = (typeof LEASE_USES)[number];

export const QUOTE_TIMELINES = ["now", "1-3", "3-6", "later"] as const;
export type QuoteTimeline = (typeof QUOTE_TIMELINES)[number];

export const QUOTE_TERMS = [24, 36, 48, 60] as const;
export type QuoteTerm = (typeof QUOTE_TERMS)[number];

export type NewExoticSearch = {
  brand?: NewExoticBrandSlug;
  model?: string;
  layout?: "classic";
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
};

export type NewExoticQuoteInput = {
  brand: string;
  brandParam?: string;
  modelTrim: string;
  allocationStatus: string;
  dealerName?: string;
  termMonths: number;
  kmPerYear: number;
  downPayment: string;
  leaseUse: string;
  province: string;
  timeline: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  lookingFor?: string;
  consentContact: boolean;
  language: "en" | "fr";
  attribution?: {
    firstTouch?: Record<string, string> | null;
    lastTouch?: Record<string, string> | null;
    expiresAt?: string;
  };
};

export type NewExoticQuoteRecord = {
  id: string;
  language: "en" | "fr";
  brand: NewExoticBrandValue;
  brandParam: string;
  modelTrim: string;
  allocationStatus: AllocationStatus | "";
  dealerName: string;
  termMonths: QuoteTerm;
  kmPerYear: number;
  downPayment: string;
  leaseUse: LeaseUse;
  province: string;
  timeline: QuoteTimeline | "";
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  lookingFor: string;
  consentContact: true;
  attribution: NewExoticQuoteInput["attribution"] | null;
};

const BRAND_SLUGS = new Set<string>(NEW_EXOTIC_BRANDS.map((b) => b.slug));

function clip(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function isNewExoticBrandSlug(value: string | null | undefined): value is NewExoticBrandSlug {
  return BRAND_SLUGS.has(String(value || "").trim().toLowerCase());
}

export function brandName(slug: string | null | undefined): string {
  const hit = NEW_EXOTIC_BRANDS.find((b) => b.slug === slug);
  return hit?.name || "";
}

export function parseBrandParam(raw: string | null | undefined): NewExoticBrandSlug | "" {
  const value = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^#/, "");
  if (isNewExoticBrandSlug(value)) return value;
  return BRAND_ALIASES[value] || "";
}

export function brandFromLocation(input: {
  search?: string | URLSearchParams | Record<string, unknown>;
  hash?: string;
}): NewExoticBrandSlug | "" {
  let fromQuery = "";
  if (typeof input.search === "string") {
    const raw = input.search.startsWith("?") ? input.search.slice(1) : input.search;
    fromQuery = new URLSearchParams(raw).get("brand") || "";
  } else if (input.search instanceof URLSearchParams) {
    fromQuery = input.search.get("brand") || "";
  } else if (input.search && typeof input.search === "object") {
    fromQuery = String((input.search as { brand?: unknown }).brand || "");
  }
  return parseBrandParam(fromQuery) || parseBrandParam(input.hash);
}

export function parseNewExoticModelParam(
  raw: string | null | undefined,
  brand?: NewExoticBrandSlug | "",
): { brand: NewExoticBrandSlug; model: string } | null {
  const text = String(raw || "").trim();
  if (!text) return null;
  const hay = text.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const brands = brand
    ? NEW_EXOTIC_BRANDS.filter((item) => item.slug === brand)
    : NEW_EXOTIC_BRANDS;
  const models: Record<NewExoticBrandSlug, readonly string[]> = {
    "rolls-royce": ["Cullinan", "Ghost", "Spectre", "Phantom"],
    ferrari: ["296", "Roma", "Purosangue", "12Cilindri", "SF90"],
    lamborghini: ["Revuelto", "Temerario", "Urus"],
    mclaren: ["Artura", "750S", "GTS"],
    "aston-martin": ["DB12", "Vantage", "DBX"],
    bentley: ["Continental GT", "Flying Spur", "Bentayga"],
    porsche: ["911 GT3", "911 GT3 RS", "911 Turbo S", "911 Carrera", "718 GT4 RS", "Taycan Turbo GT"],
    "g-wagon": ["G 63 AMG", "G 580 EQ", "G 550"],
  };
  const MODEL_QUERY_ALIASES: Record<string, string[]> = {
    "911 GT3": ["gt3"],
    "911 GT3 RS": ["gt3rs", "gt3 rs"],
    "911 Turbo S": ["turbo s", "turbos"],
    "911 Carrera": ["carrera"],
    "718 GT4 RS": ["gt4rs", "gt4 rs"],
    "Taycan Turbo GT": ["taycan"],
    "G 63 AMG": ["g63", "g 63"],
    "G 580 EQ": ["g580", "g 580"],
    "G 550": ["g550", "g 550"],
  };
  let best: { brand: NewExoticBrandSlug; model: string; size: number } | null = null;
  for (const item of brands) {
    for (const model of models[item.slug]) {
      const key = model.toLowerCase().replace(/[^a-z0-9]+/g, "");
      const aliases = MODEL_QUERY_ALIASES[model] || [];
      const keys = [key, ...aliases.map((alias) => alias.toLowerCase().replace(/[^a-z0-9]+/g, ""))];
      if (keys.some((candidate) => candidate && (hay === candidate || hay.includes(candidate)))) {
        const size = Math.max(...keys.map((candidate) => candidate.length));
        if (!best || size > best.size) best = { brand: item.slug, model, size };
      }
    }
  }
  return best ? { brand: best.brand, model: best.model } : null;
}

export function parseNewExoticSearch(raw: Record<string, unknown> | undefined): NewExoticSearch {
  const src = raw || {};
  const brand = parseBrandParam(String(src.brand || ""));
  const out: NewExoticSearch = {};
  if (brand) out.brand = brand;
  const model = clip(src.model, 40);
  if (model) out.model = model;
  if (String(src.layout || "").trim().toLowerCase() === "classic") out.layout = "classic";
  for (const key of [
    "gclid",
    "gbraid",
    "wbraid",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
  ] as const) {
    const value = clip(src[key], 200);
    if (value) out[key] = value;
  }
  return out;
}

export function newExoticPath(locale: "en" | "fr"): string {
  return locale === "fr" ? NEW_EXOTIC_FR_PATH : NEW_EXOTIC_EN_PATH;
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isPhone(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

function isDownPayment(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return /^\$?\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s*%?$/.test(trimmed) || /^\d+(?:\.\d{1,2})?\s*%$/.test(trimmed);
}

export function validateNewExoticQuote(
  input: NewExoticQuoteInput,
): { ok: true; value: NewExoticQuoteRecord } | { ok: false; error: string } {
  const language = input.language === "fr" ? "fr" : "en";
  const brandRaw = clip(input.brand, 40).toLowerCase();
  const brand: NewExoticBrandValue | "" =
    brandRaw === "other" ? "other" : parseBrandParam(brandRaw);
  if (!brand) return { ok: false, error: language === "fr" ? "Choisissez une marque." : "Select a brand." };

  const modelTrim = clip(input.modelTrim, 120);
  if (!modelTrim) {
    return {
      ok: false,
      error: language === "fr" ? "Indiquez le modèle ou la version." : "Enter the model or trim.",
    };
  }

  const allocationRaw = clip(input.allocationStatus, 20);
  const allocationStatus = (ALLOCATION_STATUSES as readonly string[]).includes(allocationRaw)
    ? (allocationRaw as AllocationStatus)
    : "";
  if (allocationRaw && !allocationStatus) {
    return {
      ok: false,
      error:
        language === "fr"
          ? "Indiquez le statut de fabrication ou d’allocation."
          : "Select the build or allocation status.",
    };
  }

  const termMonths = Number(input.termMonths) as QuoteTerm;
  if (!QUOTE_TERMS.includes(termMonths)) {
    return { ok: false, error: language === "fr" ? "Choisissez une durée." : "Select a term." };
  }

  const kmPerYear = Math.round(Number(input.kmPerYear));
  if (!Number.isFinite(kmPerYear) || kmPerYear < 1000 || kmPerYear > 100000) {
    return {
      ok: false,
      error: language === "fr" ? "Indiquez les kilomètres par année." : "Enter kilometres per year.",
    };
  }

  const downPayment = clip(input.downPayment, 40);
  if (!isDownPayment(downPayment)) {
    return {
      ok: false,
      error:
        language === "fr"
          ? "Indiquez la mise de fonds en dollars ou en pourcentage."
          : "Enter a down payment in dollars or percent.",
    };
  }

  const leaseUse = clip(input.leaseUse, 20) as LeaseUse;
  if (!LEASE_USES.includes(leaseUse)) {
    return {
      ok: false,
      error:
        language === "fr"
          ? "Choisissez un crédit-bail personnel ou d’entreprise."
          : "Select a personal or business lease.",
    };
  }

  const province = normalizeShopperProvince(input.province);
  if (!isLeaseProvince(province)) {
    return {
      ok: false,
      error: language === "fr" ? "Sélectionnez votre province." : "Select your province.",
    };
  }

  const timelineRaw = clip(input.timeline, 20);
  const timeline = (QUOTE_TIMELINES as readonly string[]).includes(timelineRaw)
    ? (timelineRaw as QuoteTimeline)
    : "";
  if (timelineRaw && !timeline) {
    return { ok: false, error: language === "fr" ? "Choisissez un échéancier." : "Select a timeline." };
  }

  const firstName = clip(input.firstName, 60);
  const lastName = clip(input.lastName, 60);
  if (!firstName || !lastName) {
    return {
      ok: false,
      error: language === "fr" ? "Indiquez votre prénom et votre nom." : "Enter your first and last name.",
    };
  }

  const email = clip(input.email, 160).toLowerCase();
  if (!isEmail(email)) {
    return { ok: false, error: language === "fr" ? "Indiquez un courriel valide." : "Enter a valid email." };
  }

  const phone = clip(input.phone, 40);
  if (!isPhone(phone)) {
    return {
      ok: false,
      error: language === "fr" ? "Indiquez un numéro de téléphone valide." : "Enter a valid phone number.",
    };
  }

  if (input.consentContact !== true) {
    return {
      ok: false,
      error:
        language === "fr"
          ? "Le consentement est requis pour envoyer cette demande d’estimation."
          : "Consent is required to send this quote request.",
    };
  }

  return {
    ok: true,
    value: {
      id: "",
      language,
      brand,
      brandParam: parseBrandParam(input.brandParam) || "",
      modelTrim,
      allocationStatus,
      dealerName: clip(input.dealerName, 120),
      termMonths,
      kmPerYear,
      downPayment,
      leaseUse,
      province,
      timeline,
      firstName,
      lastName,
      email,
      phone,
      lookingFor: clip(input.lookingFor, 2000),
      consentContact: true,
      attribution: input.attribution || null,
    },
  };
}

export function quoteBrandLabel(brand: NewExoticBrandValue): string {
  return brand === "other" ? "Other" : brandName(brand);
}

export function renderNewExoticQuoteEmail(record: NewExoticQuoteRecord): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = "New exotic quote request";
  const attribution = record.attribution;
  const first = attribution?.firstTouch || {};
  const last = attribution?.lastTouch || {};
  const lines = [
    "New exotic quote request",
    "This is a quote / lead, not a credit application.",
    "",
    `Reference: ${record.id}`,
    `Language: ${record.language}`,
    `Brand: ${quoteBrandLabel(record.brand)}`,
    `Brand param: ${record.brandParam || "—"}`,
    `Model / trim: ${record.modelTrim}`,
    `Build / allocation: ${record.allocationStatus || "—"}`,
    `Dealer: ${record.dealerName || "—"}`,
    `Term: ${record.termMonths} months`,
    `Km per year: ${record.kmPerYear}`,
    `Down payment: ${record.downPayment}`,
    `Personal or business: ${record.leaseUse}`,
    `Province: ${record.province}`,
    `Timeline: ${record.timeline || "—"}`,
    `Name: ${record.firstName} ${record.lastName}`,
    `Email: ${record.email}`,
    `Phone: ${record.phone}`,
    `Looking for: ${record.lookingFor || "—"}`,
    `Contact consent: yes`,
    "",
    "Attribution",
    `First gclid: ${first.gclid || "—"} · gbraid: ${first.gbraid || "—"} · wbraid: ${first.wbraid || "—"}`,
    `First UTM: ${[first.utm_source, first.utm_medium, first.utm_campaign, first.utm_term, first.utm_content].filter(Boolean).join(" / ") || "—"}`,
    `First landing: ${first.landing_path || "—"}`,
    `Last gclid: ${last.gclid || "—"} · gbraid: ${last.gbraid || "—"} · wbraid: ${last.wbraid || "—"}`,
    `Last UTM: ${[last.utm_source, last.utm_medium, last.utm_campaign, last.utm_term, last.utm_content].filter(Boolean).join(" / ") || "—"}`,
    `Last landing: ${last.landing_path || "—"}`,
  ];
  const text = lines.join("\n");
  const html = `<!doctype html><html><body style="font-family:Inter,Arial,sans-serif;color:#1a1a1a;background:#ececec;padding:24px">
  <div style="max-width:680px;margin:0 auto;background:#fff;border:1px solid #e2e2e2;border-radius:16px;padding:24px">
    <p style="letter-spacing:.16em;text-transform:uppercase;font-size:11px;color:#9a9a9a;margin:0">Palmetto</p>
    <h1 style="font-size:20px;margin:8px 0 16px">${subject}</h1>
    <pre style="white-space:pre-wrap;font-family:Inter,Arial,sans-serif;font-size:13px;line-height:1.5;margin:0">${text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")}</pre>
  </div>
</body></html>`;
  return { subject, text, html };
}
