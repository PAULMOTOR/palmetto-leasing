/**
 * Google Ads conversion payloads. Apply and new-exotic quote submit are primary
 * conversions (value + CAD + transaction_id). quote_open and call_click are
 * secondary and send without a conversion value.
 */
import { readAnalyticsConfig } from "./config";
import { currentTrackedTouch } from "@/lib/ads/session";
import { readStoredAttribution } from "./attribution";

export const DEFAULT_APPLY_CONVERSION_VALUE = 600;
export const BUY_INQUIRY_CONVERSION_VALUE = 300;
export const APPLY_CONVERSION_CURRENCY = "CAD";
export const ADS_TEST_GCLID = "TEST-PALMETTO";

export type AdsConversionKind =
  | "apply_submit"
  | "quote_open"
  | "save_quote"
  | "quote_request_submit"
  | "buy_inquiry_submit"
  | "call_click"
  | "whatsapp_click";

export function parseApplyConversionValue(raw: string | null | undefined): number {
  const n = Number(String(raw || "").trim());
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_APPLY_CONVERSION_VALUE;
}

export function adsSendTo(gadsId: string, label: string): string | null {
  if (!gadsId || !label) return null;
  const id = gadsId.startsWith("AW-") ? gadsId : `AW-${gadsId}`;
  return `${id}/${label}`;
}

export function adsConversionPayload(input: {
  sendTo: string;
  kind: AdsConversionKind;
  applyValue?: number;
  transactionId?: string | null;
}): Record<string, string | number> {
  const payload: Record<string, string | number> = { send_to: input.sendTo };
  if (input.kind === "apply_submit" || input.kind === "quote_request_submit") {
    payload.value = parseApplyConversionValue(
      input.applyValue == null ? "" : String(input.applyValue),
    );
    payload.currency = APPLY_CONVERSION_CURRENCY;
    const transactionId = String(input.transactionId || "").trim();
    if (transactionId) payload.transaction_id = transactionId;
  }
  if (input.kind === "buy_inquiry_submit") {
    payload.value = BUY_INQUIRY_CONVERSION_VALUE;
    payload.currency = APPLY_CONVERSION_CURRENCY;
    const transactionId = String(input.transactionId || "").trim();
    if (transactionId) payload.transaction_id = transactionId;
  }
  return payload;
}

export function adsTestConversionLog(sendTo: string, value?: number): string {
  return `[palmetto-ads-test] conversion send_to=${sendTo}, value=${value ?? ""}`;
}

export function urlHasTestGclid(raw: string | null | undefined): boolean {
  const value = String(raw || "").trim();
  if (!value) return false;
  if (value.toUpperCase() === ADS_TEST_GCLID) return true;
  try {
    if (value.includes("://")) {
      return (new URL(value).searchParams.get("gclid") || "").trim().toUpperCase() === ADS_TEST_GCLID;
    }
    const query = value.includes("?") ? value.slice(value.indexOf("?")) : value.includes("=") ? `?${value}` : "";
    if (!query) return false;
    return (
      (new URL(query, "https://www.palmettoleasing.com").searchParams.get("gclid") || "")
        .trim()
        .toUpperCase() === ADS_TEST_GCLID
    );
  } catch {
    return /(?:^|[?&])gclid=TEST-PALMETTO(?:&|#|$)/i.test(value);
  }
}

export function isAdsTestMode(): boolean {
  if (typeof window === "undefined") return false;
  if (urlHasTestGclid(window.location.href) || urlHasTestGclid(window.location.search)) return true;
  try {
    const flag = new URL(window.location.href).searchParams.get("palmetto_test");
    if (flag === "1" || flag === "true" || flag === "yes") return true;
  } catch {
    /* ignore */
  }
  const touch = currentTrackedTouch();
  if (
    touch &&
    (urlHasTestGclid(touch.landing_url) || String(touch.gclid || "").trim().toUpperCase() === ADS_TEST_GCLID)
  ) {
    return true;
  }
  const stored = readStoredAttribution();
  for (const item of [stored?.firstTouch, stored?.lastTouch]) {
    if (!item) continue;
    if (String(item.gclid || "").trim().toUpperCase() === ADS_TEST_GCLID) return true;
    if (urlHasTestGclid(item.landing_path)) return true;
  }
  return false;
}

export function enhancedConversionsAllowed(input: {
  adsConsent: boolean;
  requiresConsent: boolean;
  decided: boolean;
}): boolean {
  if (!input.requiresConsent) return true;
  return Boolean(input.decided && input.adsConsent);
}

export function readApplyConversionValue(): number {
  return parseApplyConversionValue(readAnalyticsConfig().gadsApplyValue);
}
