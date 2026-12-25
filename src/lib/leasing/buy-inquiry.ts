/**
 * Buy-view inquiry: validation and the instant alert email.
 * This is a purchase / info request, not a credit application.
 */

export const BUY_INQUIRY_INTENTS = ["buy_outright", "interested_in_leasing"] as const;
export type BuyInquiryIntent = (typeof BUY_INQUIRY_INTENTS)[number];

export type BuyInquiryInput = {
  vehicleId?: string;
  vehicleSlug?: string;
  vehicleLabel?: string;
  dealerName?: string;
  dealerCity?: string;
  priceCents?: number;
  name?: string;
  email?: string;
  phone?: string;
  message?: string;
  intent?: string;
  language?: "en" | "fr";
  attribution?: unknown;
};

export type BuyInquiryRecord = {
  id: string;
  vehicleId: string;
  vehicleSlug: string;
  vehicleLabel: string;
  dealerName: string;
  dealerCity: string;
  priceCents: number;
  name: string;
  email: string;
  phone: string;
  message: string;
  intent: BuyInquiryIntent;
  language: "en" | "fr";
  attribution: unknown;
};

function clip(value: unknown, max: number): string {
  return String(value || "")
    .trim()
    .slice(0, max);
}

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validPhone(value: string): boolean {
  return value.replace(/\D/g, "").length >= 10;
}

export function validateBuyInquiry(
  input: BuyInquiryInput,
): { ok: true; value: Omit<BuyInquiryRecord, "id"> } | { ok: false; error: string } {
  const language = input.language === "fr" ? "fr" : "en";
  const name = clip(input.name, 120);
  const email = clip(input.email, 160).toLowerCase();
  const phone = clip(input.phone, 40);
  const message = clip(input.message, 2000);
  const intent = clip(input.intent, 40) as BuyInquiryIntent;
  const vehicleLabel = clip(input.vehicleLabel, 160);
  if (!name) {
    return { ok: false, error: language === "fr" ? "Indiquez votre nom." : "Enter your name." };
  }
  if (!validEmail(email)) {
    return { ok: false, error: language === "fr" ? "Indiquez un courriel valide." : "Enter a valid email." };
  }
  if (!validPhone(phone)) {
    return {
      ok: false,
      error: language === "fr" ? "Indiquez un numéro de téléphone." : "Enter a phone number.",
    };
  }
  if (!BUY_INQUIRY_INTENTS.includes(intent)) {
    return {
      ok: false,
      error:
        language === "fr"
          ? "Choisissez un achat ou un intérêt pour le crédit-bail."
          : "Choose buy outright or interested in leasing.",
    };
  }
  if (!vehicleLabel && !clip(input.vehicleSlug, 160) && !clip(input.vehicleId, 80)) {
    return { ok: false, error: language === "fr" ? "Véhicule manquant." : "Vehicle is required." };
  }
  return {
    ok: true,
    value: {
      vehicleId: clip(input.vehicleId, 80),
      vehicleSlug: clip(input.vehicleSlug, 160),
      vehicleLabel: vehicleLabel || clip(input.vehicleSlug, 160) || "Vehicle",
      dealerName: clip(input.dealerName, 120),
      dealerCity: clip(input.dealerCity, 80),
      priceCents: Number.isFinite(Number(input.priceCents)) ? Math.max(0, Math.round(Number(input.priceCents))) : 0,
      name,
      email,
      phone,
      message,
      intent,
      language,
      attribution: input.attribution ?? null,
    },
  };
}

export function buyInquiryEmailSubject(vehicleLabel: string): string {
  return `[Palmetto Buy] ${clip(vehicleLabel, 160) || "Vehicle"}`;
}

export function renderBuyInquiryEmail(record: BuyInquiryRecord): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = buyInquiryEmailSubject(record.vehicleLabel);
  const attribution =
    record.attribution && typeof record.attribution === "object"
      ? (record.attribution as {
          firstTouch?: Record<string, string> | null;
          lastTouch?: Record<string, string> | null;
        })
      : {};
  const first = attribution.firstTouch || {};
  const last = attribution.lastTouch || {};
  const intentLabel = record.intent === "buy_outright" ? "Buy outright" : "Interested in leasing";
  const lines = [
    "Buy inquiry",
    "This is a purchase / info request, not a credit application.",
    "Do not send this to a dealer as a credit app.",
    "",
    `Reference: ${record.id}`,
    `Language: ${record.language}`,
    `Vehicle: ${record.vehicleLabel}`,
    `Slug: ${record.vehicleSlug || "—"}`,
    `Dealer: ${record.dealerName || "—"}`,
    `City: ${record.dealerCity || "—"}`,
    `Price (cents): ${record.priceCents || "—"}`,
    `Intent: ${intentLabel}`,
    `Name: ${record.name}`,
    `Email: ${record.email}`,
    `Phone: ${record.phone}`,
    `Message: ${record.message || "—"}`,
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
    <h1 style="font-size:20px;margin:8px 0 16px">${subject
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")}</h1>
    <pre style="white-space:pre-wrap;font-family:Inter,Arial,sans-serif;font-size:13px;line-height:1.5;margin:0">${text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")}</pre>
  </div>
</body></html>`;
  return { subject, text, html };
}
