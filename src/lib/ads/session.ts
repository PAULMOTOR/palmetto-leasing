/**
 * Google Ads session rules for first-party tracking.
 * Track only when gclid/gbraid/wbraid is present, or utm_source=google and utm_medium=cpc.
 */
import { parseSearchParams, readStoredAttribution } from "@/lib/analytics/attribution";

export const AD_TRACK_SESSION_KEY = "palmetto.adTrackSession";
export const AD_TRACK_SESSION_COOKIE = "palmetto_ad_track";

export type AdTrackTouch = {
  gclid: string;
  gbraid: string;
  wbraid: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_term: string;
  utm_content: string;
  keyword: string;
  matchtype: string;
  campaignid: string;
  adgroupid: string;
  variant: string;
  landing_url: string;
};

function clip(value: string | null | undefined, max = 200): string {
  return String(value || "")
    .trim()
    .slice(0, max);
}

export function isTrackedAdSearch(search: string | URLSearchParams): boolean {
  const params = parseSearchParams(search);
  if (clip(params.get("gclid")) || clip(params.get("gbraid")) || clip(params.get("wbraid"))) {
    return true;
  }
  return (
    clip(params.get("utm_source")).toLowerCase() === "google" &&
    clip(params.get("utm_medium")).toLowerCase() === "cpc"
  );
}

export function isTrackedAdTouch(touch: Partial<AdTrackTouch> | null | undefined): boolean {
  if (!touch) return false;
  if (touch.gclid || touch.gbraid || touch.wbraid) return true;
  return (
    String(touch.utm_source || "").toLowerCase() === "google" &&
    String(touch.utm_medium || "").toLowerCase() === "cpc"
  );
}

export function variantFromSearch(search: string | URLSearchParams, path = ""): string {
  const params = parseSearchParams(search);
  const raw = [params.get("variant"), params.get("ab"), params.get("utm_content"), path]
    .map((v) => String(v || "").toLowerCase())
    .join(" ");
  if (/\bheritage\b/.test(raw)) return "heritage";
  if (/\bpayment\b/.test(raw)) return "payment";
  return "";
}

export function languageFromHints(input: {
  search?: string | URLSearchParams;
  path?: string;
  navigatorLanguage?: string;
  acceptLanguage?: string;
}): "en" | "fr" {
  const params = parseSearchParams(input.search || "");
  const hinted = clip(params.get("lang") || params.get("hl") || params.get("language")).toLowerCase();
  if (hinted.startsWith("fr")) return "fr";
  if (hinted.startsWith("en")) return "en";
  if ((input.path || "").toLowerCase().startsWith("/fr")) return "fr";
  const nav = String(input.navigatorLanguage || "").toLowerCase();
  if (nav.startsWith("fr")) return "fr";
  const accept = String(input.acceptLanguage || "").toLowerCase();
  if (accept.startsWith("fr") || accept.includes(",fr")) return "fr";
  return "en";
}

export function deviceFromUserAgent(ua: string | null | undefined): "mobile" | "tablet" | "desktop" {
  const value = String(ua || "");
  if (/iPad|Tablet|PlayBook|Silk/i.test(value)) return "tablet";
  if (/Mobi|Android|iPhone|iPod/i.test(value)) return "mobile";
  return "desktop";
}

export function touchFromAdSearch(
  search: string | URLSearchParams,
  landingUrl: string,
): AdTrackTouch {
  const params = parseSearchParams(search);
  return {
    gclid: clip(params.get("gclid")),
    gbraid: clip(params.get("gbraid")),
    wbraid: clip(params.get("wbraid")),
    utm_source: clip(params.get("utm_source"), 120),
    utm_medium: clip(params.get("utm_medium"), 120),
    utm_campaign: clip(params.get("utm_campaign"), 180),
    utm_term: clip(params.get("utm_term"), 180),
    utm_content: clip(params.get("utm_content"), 180),
    keyword: clip(params.get("keyword") || params.get("utm_term"), 180),
    matchtype: clip(params.get("matchtype"), 40),
    campaignid: clip(params.get("campaignid"), 40),
    adgroupid: clip(params.get("adgroupid"), 40),
    variant: variantFromSearch(params, landingUrl),
    landing_url: clip(landingUrl, 500),
  };
}

const AD_TRACK_TOUCH_KEY = "palmetto.adTrackTouch";

export function persistTrackedTouch(touch: AdTrackTouch) {
  try {
    sessionStorage.setItem(AD_TRACK_TOUCH_KEY, JSON.stringify(touch));
  } catch {
    /* private mode */
  }
}

function readPersistedTouch(): AdTrackTouch | null {
  try {
    const raw = sessionStorage.getItem(AD_TRACK_TOUCH_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AdTrackTouch;
  } catch {
    return null;
  }
}

export function currentTrackedTouch(): AdTrackTouch | null {
  if (typeof window === "undefined") return null;
  const fromUrl = touchFromAdSearch(window.location.search, window.location.href);
  if (isTrackedAdTouch(fromUrl) || isTrackedAdSearch(window.location.search)) {
    persistTrackedTouch(fromUrl);
    return fromUrl;
  }
  const persisted = readPersistedTouch();
  if (isTrackedAdTouch(persisted)) return persisted;
  const stored = readStoredAttribution();
  const last = stored?.lastTouch || stored?.firstTouch;
  if (!last) return null;
  const touch: AdTrackTouch = {
    gclid: last.gclid,
    gbraid: last.gbraid,
    wbraid: last.wbraid,
    utm_source: last.utm_source,
    utm_medium: last.utm_medium,
    utm_campaign: last.utm_campaign,
    utm_term: last.utm_term,
    utm_content: last.utm_content,
    keyword: last.utm_term,
    matchtype: "",
    campaignid: "",
    adgroupid: "",
    variant: variantFromSearch("", last.landing_path),
    landing_url: last.landing_path,
  };
  return isTrackedAdTouch(touch) ? touch : null;
}

export function readTrackSessionId(): string {
  try {
    const existing = sessionStorage.getItem(AD_TRACK_SESSION_KEY);
    if (existing) return existing;
  } catch {
    /* private mode */
  }
  if (typeof document !== "undefined") {
    const match = document.cookie.match(/(?:^|; )palmetto_ad_track=([^;]+)/);
    if (match?.[1]) return decodeURIComponent(match[1]);
  }
  return "";
}

export function ensureTrackSessionId(): string {
  const existing = readTrackSessionId();
  if (existing) return existing;
  const id = `ads_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  try {
    sessionStorage.setItem(AD_TRACK_SESSION_KEY, id);
  } catch {
    /* private mode */
  }
  if (typeof document !== "undefined") {
    document.cookie = `${AD_TRACK_SESSION_COOKIE}=${encodeURIComponent(id)}; Path=/; SameSite=Lax`;
  }
  return id;
}

export function landingHasTestFlag(raw: string | null | undefined): boolean {
  const value = String(raw || "");
  if (!value) return false;
  try {
    const url = value.includes("://")
      ? new URL(value)
      : new URL(value.startsWith("?") ? value : `?${value}`, "https://www.palmettoleasing.com");
    const flag = (url.searchParams.get("palmetto_test") || "").trim().toLowerCase();
    return flag === "1" || flag === "true" || flag === "yes";
  } catch {
    return /(?:^|[?&])palmetto_test=(?:1|true|yes)(?:&|#|$)/i.test(value);
  }
}

export function isTestAdSession(input: {
  sessionId?: string | null;
  gclid?: string | null;
  utm_campaign?: string | null;
  landing_url?: string | null;
}): boolean {
  const id = String(input.sessionId || "");
  const gclid = String(input.gclid || "").trim().toUpperCase();
  const campaign = String(input.utm_campaign || "").trim().toLowerCase();
  return (
    gclid === "TEST-PALMETTO" ||
    campaign === "test" ||
    landingHasTestFlag(input.landing_url) ||
    /(?:^|_)TEST(?:_|$)/i.test(id)
  );
}

export function sanitizeFieldName(raw: string | null | undefined): string {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function sanitizeApplicant(input: { name?: string | null; email?: string | null }): {
  name: string;
  email: string;
} {
  const name = clip(input.name, 120);
  const email = clip(input.email, 160).toLowerCase();
  return {
    name,
    email: email.includes("@") ? email : "",
  };
}

export const ACTION_EVENTS = new Set([
  "quote_open",
  "quote_request_submit",
  "quote_adjust",
  "province_selected",
  "apply_start",
  "apply_submit",
  "call_click",
  "whatsapp_click",
  "save_quote",
  "save_quote_open",
  "save_quote_submit",
  "quote_close",
  "gallery_thumb",
  "gallery_swipe",
  "content_view",
  "view_toggle",
]);

export function furthestStep(events: string[]): string {
  const order = [
    "page_view",
    "vehicle_view",
    "quote_open",
    "quote_adjust",
    "province_selected",
    "save_quote_open",
    "save_quote_submit",
    "save_quote",
    "quote_request_submit",
    "apply_start",
    "apply_submit",
    "call_click",
    "whatsapp_click",
  ];
  let best = "";
  let bestIdx = -1;
  for (const name of events) {
    const idx = order.indexOf(name);
    if (idx > bestIdx) {
      bestIdx = idx;
      best = name;
    }
  }
  return best;
}
