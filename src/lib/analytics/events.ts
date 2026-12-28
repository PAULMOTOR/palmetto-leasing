/**
 * Named shopper events. gtag + dataLayer. No-ops until analytics IDs are set.
 */
import { readAnalyticsConfig } from "./config";
import {
  adsConversionPayload,
  adsSendTo,
  adsTestConversionLog,
  isAdsTestMode,
  readApplyConversionValue,
  type AdsConversionKind,
} from "./conversions";
import { hashedUserData } from "./hash";
import { enqueueAdEvent } from "./beacon";
import { ensureTrackSessionId } from "@/lib/ads/session";
import { localeFromPath } from "@/lib/i18n/locale";
import { landingVariant, type LandingVariant } from "./variant";
import { isPhoneLineOpen } from "@/lib/leasing/contact";

let pendingApplyTransactionId = "";
let pendingQuoteRequestTransactionId = "";
let pendingBuyInquiryTransactionId = "";

export type ShopperEventName =
  | "quote_open"
  | "quote_request_submit"
  | "quote_adjust"
  | "province_selected"
  | "apply_start"
  | "apply_submit"
  | "buy_inquiry_submit"
  | "call_click"
  | "whatsapp_click"
  | "save_quote"
  | "save_quote_open"
  | "save_quote_submit"
  | "quote_close"
  | "gallery_thumb"
  | "gallery_swipe"
  | "content_view"
  | "view_toggle";

type EventParams = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

function pushDataLayer(payload: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(payload);
}

function gtagSafe(...args: unknown[]) {
  if (typeof window === "undefined") return;
  if (typeof window.gtag === "function") window.gtag(...args);
  else pushDataLayer({ event: args[0], args });
}

function fireAdsConversion(
  kind: AdsConversionKind,
  label: string,
  transactionId?: string | null,
) {
  const sendTo = adsSendTo(readAnalyticsConfig().gadsId, label);
  if (!sendTo) return;
  const payload = adsConversionPayload({
    sendTo,
    kind,
    applyValue:
      kind === "apply_submit" || kind === "quote_request_submit"
        ? readApplyConversionValue()
        : undefined,
    transactionId,
  });
  if (isAdsTestMode()) {
    const value = typeof payload.value === "number" ? payload.value : undefined;
    console.info(adsTestConversionLog(sendTo, value));
  }
  gtagSafe("event", "conversion", payload);
}

function eventContext(): { language: "en" | "fr"; variant: LandingVariant } {
  if (typeof window === "undefined") return { language: "en", variant: "payment" };
  return {
    language: localeFromPath(window.location.pathname),
    variant: landingVariant(window.location.pathname),
  };
}

export function trackEvent(name: ShopperEventName, params: EventParams = {}): void {
  if (typeof window === "undefined") return;
  const clean: Record<string, string | number | boolean> = { ...eventContext() };
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) clean[key] = value;
  }
  const applicantName = typeof clean.applicant_name === "string" ? clean.applicant_name : undefined;
  const applicantEmail = typeof clean.applicant_email === "string" ? clean.applicant_email : undefined;
  delete clean.applicant_name;
  delete clean.applicant_email;
  pushDataLayer({ event: name, ...clean });
  gtagSafe("event", name, clean);
  enqueueAdEvent({
    name,
    path: typeof window !== "undefined" ? window.location.pathname : "",
    vehicle_slug: typeof clean.slug === "string" ? clean.slug : undefined,
    vehicle_label: typeof clean.vehicle_label === "string" ? clean.vehicle_label : undefined,
    params: clean,
    applicant_name: applicantName,
    applicant_email: applicantEmail,
  });

  const config = readAnalyticsConfig();
  if (name === "apply_submit") {
    fireAdsConversion(
      "apply_submit",
      config.gadsLabelApplySubmit,
      pendingApplyTransactionId || ensureTrackSessionId(),
    );
    pendingApplyTransactionId = "";
  }
  if (name === "quote_open") {
    fireAdsConversion("quote_open", config.gadsLabelQuoteOpen);
  }
  if (name === "save_quote_submit" || name === "save_quote") {
    if (config.gadsLabelSaveQuote) {
      fireAdsConversion("save_quote", config.gadsLabelSaveQuote);
    }
  }
  if (name === "quote_request_submit") {
    fireAdsConversion(
      "quote_request_submit",
      config.gadsLabelNewExoticQuote || config.gadsLabelQuoteOpen,
      pendingQuoteRequestTransactionId || ensureTrackSessionId(),
    );
    pendingQuoteRequestTransactionId = "";
  }
  if (name === "buy_inquiry_submit") {
    fireAdsConversion(
      "buy_inquiry_submit",
      config.gadsLabelBuyInquiry,
      pendingBuyInquiryTransactionId || ensureTrackSessionId(),
    );
    pendingBuyInquiryTransactionId = "";
  }
  if (name === "call_click") fireAdsConversion("call_click", config.gadsLabelCall);
  if (name === "whatsapp_click") fireAdsConversion("whatsapp_click", config.gadsLabelWhatsapp);
}

export function trackQuoteOpen(extra: EventParams = {}): void {
  trackEvent("quote_open", extra);
}

export async function trackQuoteRequestSubmit(input: {
  email?: string | null;
  phone?: string | null;
  name?: string | null;
  brand?: string | null;
  language?: string | null;
  allowEnhancedConversions: boolean;
  transactionId?: string | number | null;
}): Promise<void> {
  if (input.allowEnhancedConversions) {
    const userData = await hashedUserData({ email: input.email, phone: input.phone });
    if (userData.sha256_email_address || userData.sha256_phone_number) {
      gtagSafe("set", "user_data", userData);
      pushDataLayer({ event: "user_data", user_data: userData });
    }
  }
  pendingQuoteRequestTransactionId =
    input.transactionId != null && String(input.transactionId).trim()
      ? String(input.transactionId).trim()
      : ensureTrackSessionId();
  trackEvent("quote_request_submit", {
    brand: input.brand || "",
    language: input.language || "",
    applicant_name: input.name || "",
    applicant_email: input.email || "",
  });
}

export async function trackBuyInquirySubmit(input: {
  email?: string | null;
  phone?: string | null;
  name?: string | null;
  slug?: string | null;
  vehicleLabel?: string | null;
  intent?: string | null;
  allowEnhancedConversions: boolean;
  transactionId?: string | number | null;
}): Promise<void> {
  if (input.allowEnhancedConversions) {
    const userData = await hashedUserData({ email: input.email, phone: input.phone });
    if (userData.sha256_email_address || userData.sha256_phone_number) {
      gtagSafe("set", "user_data", userData);
      pushDataLayer({ event: "user_data", user_data: userData });
    }
  }
  pendingBuyInquiryTransactionId =
    input.transactionId != null && String(input.transactionId).trim()
      ? String(input.transactionId).trim()
      : ensureTrackSessionId();
  trackEvent("buy_inquiry_submit", {
    slug: input.slug || "",
    vehicle_label: input.vehicleLabel || "",
    intent: input.intent || "",
    applicant_name: input.name || "",
    applicant_email: input.email || "",
  });
}

export type QuoteAdjustSnapshot = {
  term?: number;
  down?: number;
  down_dollars?: number;
  km?: number;
  monthly?: number;
  price?: number;
  province?: string;
  tax_included?: boolean;
};

export function trackQuoteAdjust(param: "term" | "down" | "km", snapshot: QuoteAdjustSnapshot = {}): void {
  trackEvent("quote_adjust", { param, ...snapshot });
}

export function trackProvinceSelected(province: string, extra: EventParams = {}): void {
  trackEvent("province_selected", { province, ...extra });
}

export function trackApplyStart(): void {
  trackEvent("apply_start");
}

export async function trackApplySubmit(input: {
  email?: string | null;
  phone?: string | null;
  name?: string | null;
  allowEnhancedConversions: boolean;
  transactionId?: string | number | null;
}): Promise<void> {
  if (input.allowEnhancedConversions) {
    const userData = await hashedUserData({ email: input.email, phone: input.phone });
    if (userData.sha256_email_address || userData.sha256_phone_number) {
      gtagSafe("set", "user_data", userData);
      pushDataLayer({ event: "user_data", user_data: userData });
    }
  }
  pendingApplyTransactionId =
    input.transactionId != null && String(input.transactionId).trim()
      ? String(input.transactionId).trim()
      : ensureTrackSessionId();
  trackEvent("apply_submit", {
    applicant_name: input.name || "",
    applicant_email: input.email || "",
  });
}

export function trackCallClick(): void {
  if (!isPhoneLineOpen()) return;
  trackEvent("call_click");
}

export function trackWhatsappClick(): void {
  trackEvent("whatsapp_click");
}

export function trackSaveQuote(extra: EventParams = {}): void {
  trackEvent("save_quote_submit", extra);
}

export function trackSaveQuoteOpen(extra: EventParams = {}): void {
  trackEvent("save_quote_open", extra);
}

export function trackQuoteClose(extra: EventParams = {}): void {
  trackEvent("quote_close", extra);
}

export function trackGalleryThumb(extra: EventParams = {}): void {
  trackEvent("gallery_thumb", extra);
}

export function trackGallerySwipe(extra: EventParams = {}): void {
  trackEvent("gallery_swipe", extra);
}

export function trackContentView(page: string, extra: EventParams = {}): void {
  trackEvent("content_view", { page, ...extra });
}

export function trackViewToggle(mode: "large" | "grid", extra: EventParams = {}): void {
  trackEvent("view_toggle", { mode, ...extra });
}
