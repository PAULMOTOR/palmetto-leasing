export const CONSENT_STORAGE_KEY = "palmetto.cookieConsent";

export type ConsentChoice = {
  analytics: boolean;
  ads: boolean;
  decidedAt: string;
};

export type ConsentState = {
  analytics: boolean;
  ads: boolean;
  decided: boolean;
};

export function defaultConsentState(requiresConsent: boolean): ConsentState {
  if (requiresConsent) return { analytics: false, ads: false, decided: false };
  return { analytics: true, ads: true, decided: true };
}

export function parseConsentChoice(raw: string | null | undefined): ConsentChoice | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ConsentChoice>;
    if (typeof parsed.analytics !== "boolean" || typeof parsed.ads !== "boolean") return null;
    return {
      analytics: parsed.analytics,
      ads: parsed.ads,
      decidedAt: typeof parsed.decidedAt === "string" ? parsed.decidedAt : "",
    };
  } catch {
    return null;
  }
}

export function readStoredConsent(): ConsentChoice | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return parseConsentChoice(localStorage.getItem(CONSENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeStoredConsent(choice: Omit<ConsentChoice, "decidedAt">): ConsentChoice {
  const stored: ConsentChoice = {
    analytics: choice.analytics,
    ads: choice.ads,
    decidedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    /* private mode */
  }
  try {
    document.cookie = `${CONSENT_STORAGE_KEY}=${encodeURIComponent(JSON.stringify(stored))}; Path=/; Max-Age=${90 * 24 * 60 * 60}; SameSite=Lax`;
  } catch {
    /* ignore */
  }
  return stored;
}

export function resolveConsentState(
  requiresConsent: boolean,
  stored: ConsentChoice | null,
): ConsentState {
  if (!requiresConsent) return defaultConsentState(false);
  if (!stored) return defaultConsentState(true);
  return { analytics: stored.analytics, ads: stored.ads, decided: true };
}
