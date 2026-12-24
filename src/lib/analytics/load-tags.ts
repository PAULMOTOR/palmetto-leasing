import { analyticsTagsConfigured, readAnalyticsConfig } from "./config";
import type { ConsentState } from "@/lib/consent/storage";
import { ensureTrackSessionId } from "@/lib/ads/session";

declare global {
  interface Window {
    clarity?: (...args: unknown[]) => void;
  }
}

function tagClaritySession() {
  if (typeof window === "undefined" || typeof window.clarity !== "function") return;
  const sessionId = ensureTrackSessionId();
  window.clarity("set", "palmetto_ad_session", sessionId);
  window.clarity("identify", sessionId);
}

const GTAG_SCRIPT_ID = "palmetto-gtag";
const CLARITY_SCRIPT_ID = "palmetto-clarity";

function consentFlags(consent: ConsentState) {
  return {
    ad_storage: consent.ads ? "granted" : "denied",
    ad_user_data: consent.ads ? "granted" : "denied",
    ad_personalization: consent.ads ? "granted" : "denied",
    analytics_storage: consent.analytics ? "granted" : "denied",
  } as const;
}

function ensureGtagStub() {
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
  }
}

export function applyConsentMode(consent: ConsentState, mode: "default" | "update") {
  if (typeof window === "undefined") return;
  if (!analyticsTagsConfigured()) return;
  ensureGtagStub();
  window.gtag!("consent", mode, {
    ...consentFlags(consent),
    ...(mode === "default" ? { wait_for_update: 500 } : {}),
  });
}

function loadScript(id: string, src: string) {
  if (document.getElementById(id)) return;
  const script = document.createElement("script");
  script.id = id;
  script.async = true;
  script.src = src;
  document.head.appendChild(script);
}

let tagsLoaded = false;

export function loadAnalyticsTags(consent: ConsentState) {
  if (typeof window === "undefined") return;
  const config = readAnalyticsConfig();
  if (!analyticsTagsConfigured(config)) return;

  ensureGtagStub();
  if (!tagsLoaded) applyConsentMode(consent, "default");

  const gtagId = config.ga4Id || config.gadsId;
  if (gtagId) {
    loadScript(GTAG_SCRIPT_ID, `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gtagId)}`);
    window.gtag!("js", new Date());
    if (config.ga4Id) window.gtag!("config", config.ga4Id, { anonymize_ip: true });
    if (config.gadsId) {
      const adsId = config.gadsId.startsWith("AW-") ? config.gadsId : `AW-${config.gadsId}`;
      window.gtag!("config", adsId, { allow_enhanced_conversions: true });
    }
  }

  if (config.clarityId && consent.analytics) {
    loadScript(CLARITY_SCRIPT_ID, `https://www.clarity.ms/tag/${encodeURIComponent(config.clarityId)}`);
    window.setTimeout(tagClaritySession, 1200);
  }
  tagsLoaded = true;
}

export function updateAnalyticsConsent(consent: ConsentState) {
  if (!analyticsTagsConfigured()) return;
  applyConsentMode(consent, "update");
  const config = readAnalyticsConfig();
  if (config.clarityId && consent.analytics) {
    loadScript(CLARITY_SCRIPT_ID, `https://www.clarity.ms/tag/${encodeURIComponent(config.clarityId)}`);
    window.setTimeout(tagClaritySession, 1200);
  }
}
