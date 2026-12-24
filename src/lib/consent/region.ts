/**
 * Cookie-consent geography. Change CONSENT_REQUIRED_REGIONS to add or remove
 * places that must see a consent banner. Today only Quebec (Law 25) is listed.
 *
 * Detection uses Vercel request headers, read on the server:
 *   x-vercel-ip-country, x-vercel-ip-country-region
 */
export type ConsentLocation = {
  country: string;
  region: string;
};

export type ConsentRegionRule = {
  country: string;
  region: string;
};

/** Easy-to-edit list of places that require an opt-in banner. */
export const CONSENT_REQUIRED_REGIONS: ConsentRegionRule[] = [{ country: "CA", region: "QC" }];

export function normalizeGeoCode(raw: string | null | undefined): string {
  return String(raw || "")
    .trim()
    .toUpperCase();
}

export function locationFromHeaders(headers: {
  get(name: string): string | null;
}): ConsentLocation {
  return {
    country: normalizeGeoCode(headers.get("x-vercel-ip-country")),
    region: normalizeGeoCode(headers.get("x-vercel-ip-country-region")),
  };
}

export function consentRequiredForLocation(
  location: ConsentLocation,
  rules: ConsentRegionRule[] = CONSENT_REQUIRED_REGIONS,
): boolean {
  const country = normalizeGeoCode(location.country);
  const region = normalizeGeoCode(location.region);
  if (!country || !region) return false;
  return rules.some(
    (rule) => normalizeGeoCode(rule.country) === country && normalizeGeoCode(rule.region) === region,
  );
}

export type ConsentRegionPayload = ConsentLocation & {
  requiresConsent: boolean;
};

export function consentRegionFromHeaders(headers: {
  get(name: string): string | null;
}): ConsentRegionPayload {
  const location = locationFromHeaders(headers);
  return {
    ...location,
    requiresConsent: consentRequiredForLocation(location),
  };
}
