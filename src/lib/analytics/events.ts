/**
 * Named shopper events. gtag + dataLayer. No-ops until analytics IDs are set.
 */
import { readAnalyticsConfig } from "./config";
import { hashedUserData } from "./hash";
import { enqueueAdEvent } from "./beacon";

export type ShopperEventName =
  | "quote_open"
  | "quote_adjust"
  | "province_selected"
  | "apply_start"
  | "apply_submit"
  | "call_click"
  | "whatsapp_click"
  | "save_quote";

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

function adsSendTo(label: string): string | null {
  const config = readAnalyticsConfig();
  if (!config.gadsId || !label) return null;
  const id = config.gadsId.startsWith("AW-") ? config.gadsId : `AW-${config.gadsId}`;
  return `${id}/${label}`;
}

function fireAdsConversion(label: string) {
  const sendTo = adsSendTo(label);
  if (!sendTo) return;
  gtagSafe("event", "conversion", { send_to: sendTo });
}

export function trackEvent(name: ShopperEventName, params: EventParams = {}): void {
  if (typeof window === "undefined") return;
  const clean: Record<string, string | number | boolean> = {};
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
  if (name === "apply_submit") fireAdsConversion(config.gadsLabelApplySubmit);
  if (name === "quote_open") fireAdsConversion(config.gadsLabelQuoteOpen);
  if (name === "call_click") fireAdsConversion(config.gadsLabelCall);
  if (name === "whatsapp_click") fireAdsConversion(config.gadsLabelWhatsapp);
}

export function trackQuoteOpen(extra: EventParams = {}): void {
  trackEvent("quote_open", extra);
}

export function trackQuoteAdjust(param: "term" | "down" | "km"): void {
  trackEvent("quote_adjust", { param });
}

export function trackProvinceSelected(province: string): void {
  trackEvent("province_selected", { province });
}

export function trackApplyStart(): void {
  trackEvent("apply_start");
}

export async function trackApplySubmit(input: {
  email?: string | null;
  phone?: string | null;
  name?: string | null;
  allowEnhancedConversions: boolean;
}): Promise<void> {
  if (input.allowEnhancedConversions) {
    const userData = await hashedUserData({ email: input.email, phone: input.phone });
    if (userData.sha256_email_address || userData.sha256_phone_number) {
      gtagSafe("set", "user_data", userData);
      pushDataLayer({ event: "user_data", user_data: userData });
    }
  }
  trackEvent("apply_submit", {
    applicant_name: input.name || "",
    applicant_email: input.email || "",
  });
}

export function trackCallClick(): void {
  trackEvent("call_click");
}

export function trackWhatsappClick(): void {
  trackEvent("whatsapp_click");
}

/** Save-quote is not on the shopper UI yet. */
export function trackSaveQuote(): void {
  trackEvent("save_quote");
}
