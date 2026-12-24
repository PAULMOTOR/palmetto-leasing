import { consentRequiredForLocation, locationFromHeaders } from "@/lib/consent/region";

export type TrackConsent = {
  analytics: boolean;
  ads: boolean;
  decided: boolean;
};

export function isAnonymousAdSession(input: {
  headers: { get(name: string): string | null };
  consent: TrackConsent;
}): boolean {
  const location = locationFromHeaders(input.headers);
  if (!consentRequiredForLocation(location)) return false;
  if (!input.consent.decided) return true;
  return !input.consent.analytics;
}

export function geoForSession(input: {
  headers: { get(name: string): string | null };
  anonymous: boolean;
}): { city: string; province: string; country: string } {
  const country = String(input.headers.get("x-vercel-ip-country") || "")
    .trim()
    .toUpperCase();
  const province = String(input.headers.get("x-vercel-ip-country-region") || "")
    .trim()
    .toUpperCase();
  if (input.anonymous) return { city: "", province: "", country: "" };
  const city = String(input.headers.get("x-vercel-ip-city") || "")
    .trim()
    .slice(0, 80);
  return { city, province, country };
}
