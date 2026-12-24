/**
 * First-party ad-session beacon. Independent of GA/Ads/Clarity IDs.
 */
import { readStoredConsent } from "@/lib/consent/storage";
import {
  currentTrackedTouch,
  ensureTrackSessionId,
  isTrackedAdTouch,
  languageFromHints,
} from "@/lib/ads/session";

export type BeaconEvent = {
  name: string;
  path?: string;
  vehicle_slug?: string;
  vehicle_label?: string;
  params?: Record<string, string | number | boolean | undefined>;
  applicant_name?: string;
  applicant_email?: string;
};

const queue: BeaconEvent[] = [];
let timer: number | null = null;
let lastField = "";

function consentPayload() {
  const stored = readStoredConsent();
  if (!stored) return { analytics: false, ads: false, decided: false };
  return { analytics: stored.analytics, ads: stored.ads, decided: true };
}

export function rememberAbandonField(name: string) {
  lastField = name;
}

export function lastAbandonField(): string {
  return lastField;
}

export function enqueueAdEvent(event: BeaconEvent) {
  if (typeof window === "undefined") return;
  const touch = currentTrackedTouch();
  if (!isTrackedAdTouch(touch)) return;
  queue.push(event);
  if (timer != null) return;
  timer = window.setTimeout(() => {
    timer = null;
    void flushAdEvents();
  }, 800);
}

export async function flushAdEvents(useBeacon = false) {
  if (typeof window === "undefined") return;
  const touch = currentTrackedTouch();
  if (!isTrackedAdTouch(touch) || !touch) return;
  const events = queue.splice(0, queue.length);
  if (!events.length) return;
  const consent = consentPayload();
  const body = JSON.stringify({
    sessionId: ensureTrackSessionId(),
    touch,
    language: languageFromHints({
      search: window.location.search,
      path: window.location.pathname,
      navigatorLanguage: navigator.language,
    }),
    consent: {
      analytics: consent.analytics,
      ads: consent.ads,
      decided: Boolean(readStoredConsent()) || consent.decided,
    },
    events,
  });
  try {
    if (useBeacon && navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/track", blob)) return;
    }
    await fetch("/api/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    });
  } catch {
    /* tracking must never break the shopper UI */
  }
}

export function startAdTrackingLifecycle() {
  if (typeof window === "undefined") return () => undefined;
  const onHide = () => {
    if (lastField) {
      enqueueAdEvent({
        name: "abandon",
        path: window.location.pathname,
        params: { field: lastField },
      });
    }
    void flushAdEvents(true);
  };
  const onVis = () => {
    if (document.visibilityState === "hidden") onHide();
  };
  window.addEventListener("pagehide", onHide);
  document.addEventListener("visibilitychange", onVis);
  return () => {
    window.removeEventListener("pagehide", onHide);
    document.removeEventListener("visibilitychange", onVis);
  };
}
