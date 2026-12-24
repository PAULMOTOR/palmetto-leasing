export const ATTRIBUTION_STORAGE_KEY = "palmetto.attribution";
export const AD_SESSION_KEY = "palmetto.adSession";
export const AD_SESSION_COOKIE = "palmetto_ad_session";
export const ATTRIBUTION_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export type AttributionTouch = {
  gclid: string;
  gbraid: string;
  wbraid: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_term: string;
  utm_content: string;
  landing_path: string;
  captured_at: string;
};

export type AttributionRecord = {
  firstTouch: AttributionTouch | null;
  lastTouch: AttributionTouch | null;
  expiresAt: string;
};

const EMPTY_TOUCH: AttributionTouch = {
  gclid: "",
  gbraid: "",
  wbraid: "",
  utm_source: "",
  utm_medium: "",
  utm_campaign: "",
  utm_term: "",
  utm_content: "",
  landing_path: "",
  captured_at: "",
};

function clip(value: string | null | undefined, max = 200): string {
  return String(value || "")
    .trim()
    .slice(0, max);
}

export function parseSearchParams(search: string | URLSearchParams): URLSearchParams {
  if (typeof search === "string") {
    const raw = search.startsWith("?") ? search.slice(1) : search;
    return new URLSearchParams(raw);
  }
  return search;
}

export function touchFromSearch(
  search: string | URLSearchParams,
  landingPath: string,
  capturedAt = new Date().toISOString(),
): AttributionTouch | null {
  const params = parseSearchParams(search);
  const touch: AttributionTouch = {
    gclid: clip(params.get("gclid"), 200),
    gbraid: clip(params.get("gbraid"), 200),
    wbraid: clip(params.get("wbraid"), 200),
    utm_source: clip(params.get("utm_source"), 120),
    utm_medium: clip(params.get("utm_medium"), 120),
    utm_campaign: clip(params.get("utm_campaign"), 180),
    utm_term: clip(params.get("utm_term"), 180),
    utm_content: clip(params.get("utm_content"), 180),
    landing_path: clip(landingPath, 300) || "/",
    captured_at: capturedAt,
  };
  const hasSignal = Boolean(
    touch.gclid ||
      touch.gbraid ||
      touch.wbraid ||
      touch.utm_source ||
      touch.utm_medium ||
      touch.utm_campaign ||
      touch.utm_term ||
      touch.utm_content,
  );
  return hasSignal ? touch : null;
}

export function isAdVisitSearch(search: string | URLSearchParams): boolean {
  const params = parseSearchParams(search);
  if (clip(params.get("gclid")) || clip(params.get("gbraid")) || clip(params.get("wbraid"))) {
    return true;
  }
  const medium = clip(params.get("utm_medium")).toLowerCase();
  return medium === "cpc" || medium === "paid";
}

export function isAdVisitTouch(touch: AttributionTouch | null | undefined): boolean {
  if (!touch) return false;
  if (touch.gclid || touch.gbraid || touch.wbraid) return true;
  const medium = touch.utm_medium.toLowerCase();
  return medium === "cpc" || medium === "paid";
}

export function mergeAttribution(
  existing: AttributionRecord | null,
  incoming: AttributionTouch | null,
  now = Date.now(),
): AttributionRecord | null {
  const freshExisting =
    existing && Date.parse(existing.expiresAt) > now
      ? existing
      : existing
        ? { firstTouch: null, lastTouch: null, expiresAt: existing.expiresAt }
        : null;
  if (!incoming && !freshExisting?.firstTouch && !freshExisting?.lastTouch) return null;
  const firstTouch = freshExisting?.firstTouch || incoming;
  const lastTouch = incoming || freshExisting?.lastTouch || firstTouch;
  if (!firstTouch && !lastTouch) return null;
  return {
    firstTouch: firstTouch || lastTouch,
    lastTouch: lastTouch || firstTouch,
    expiresAt: new Date(now + ATTRIBUTION_TTL_MS).toISOString(),
  };
}

export function parseAttributionRecord(raw: string | null | undefined): AttributionRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AttributionRecord;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      firstTouch: parsed.firstTouch ? { ...EMPTY_TOUCH, ...parsed.firstTouch } : null,
      lastTouch: parsed.lastTouch ? { ...EMPTY_TOUCH, ...parsed.lastTouch } : null,
      expiresAt: typeof parsed.expiresAt === "string" ? parsed.expiresAt : "",
    };
  } catch {
    return null;
  }
}

function readCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const parts = document.cookie.split(";").map((p) => p.trim());
  for (const part of parts) {
    if (part.startsWith(`${name}=`)) return decodeURIComponent(part.slice(name.length + 1));
  }
  return "";
}

function writeCookie(name: string, value: string, maxAgeSec: number) {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax`;
}

export function readStoredAttribution(): AttributionRecord | null {
  let raw = "";
  try {
    raw = localStorage.getItem(ATTRIBUTION_STORAGE_KEY) || "";
  } catch {
    raw = "";
  }
  if (!raw) raw = readCookie(ATTRIBUTION_STORAGE_KEY);
  const parsed = parseAttributionRecord(raw);
  if (!parsed) return null;
  if (parsed.expiresAt && Date.parse(parsed.expiresAt) <= Date.now()) return null;
  return parsed;
}

export function writeStoredAttribution(record: AttributionRecord): void {
  const raw = JSON.stringify(record);
  try {
    localStorage.setItem(ATTRIBUTION_STORAGE_KEY, raw);
  } catch {
    /* private mode */
  }
  writeCookie(ATTRIBUTION_STORAGE_KEY, raw, Math.floor(ATTRIBUTION_TTL_MS / 1000));
}

export function markAdSession(): void {
  try {
    sessionStorage.setItem(AD_SESSION_KEY, "1");
  } catch {
    /* private mode */
  }
  if (typeof document !== "undefined") {
    document.cookie = `${AD_SESSION_COOKIE}=1; Path=/; SameSite=Lax`;
  }
}

export function readAdSession(): boolean {
  try {
    if (sessionStorage.getItem(AD_SESSION_KEY) === "1") return true;
  } catch {
    /* private mode */
  }
  return readCookie(AD_SESSION_COOKIE) === "1";
}

export function captureLandingAttribution(
  href = typeof window !== "undefined" ? window.location.href : "",
): AttributionRecord | null {
  if (!href) return readStoredAttribution();
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return readStoredAttribution();
  }
  const incoming = touchFromSearch(url.search, `${url.pathname}${url.search}`);
  if (isAdVisitSearch(url.search) || isAdVisitTouch(incoming)) markAdSession();
  const merged = mergeAttribution(readStoredAttribution(), incoming);
  if (merged) writeStoredAttribution(merged);
  if (isAdVisitTouch(merged?.lastTouch) || isAdVisitTouch(merged?.firstTouch)) markAdSession();
  return merged;
}

export function attributionForLead(): AttributionRecord | null {
  return readStoredAttribution();
}

export function cookieHasAdSession(cookieHeader: string | null | undefined): boolean {
  const raw = String(cookieHeader || "");
  return /(?:^|;\s*)palmetto_ad_session=1(?:;|$)/.test(raw);
}

export function requestIsAdVisit(input: {
  url?: string;
  cookieHeader?: string | null;
}): boolean {
  if (cookieHasAdSession(input.cookieHeader)) return true;
  if (!input.url) return false;
  try {
    const url = new URL(input.url, "https://www.palmettoleasing.com");
    return isAdVisitSearch(url.search);
  } catch {
    return false;
  }
}
