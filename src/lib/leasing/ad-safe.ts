/**
 * Ad-landing inventory filter. Organic visitors still see the full shopper grid.
 * Unspecified titles use the same placeholder-model check as vehicle-label.ts.
 */
import { isPlaceholderModel, vehicleDisplayTitle } from "./vehicle-label";

export type AdSafeListing = {
  year?: number | string | null;
  make?: string | null;
  model?: string | null;
  trim?: string | null;
  slug?: string | null;
  description?: string | null;
  dealer_listing_url?: string | null;
  currency?: string | null;
  title?: string | null;
};

const USD_RE = /\b(?:priced\s+in\s+usd|price\s+in\s+usd|pricing\s+in\s+usd|usd)\b/i;

export function listingTitle(listing: AdSafeListing): string {
  const explicit = String(listing.title || "").trim();
  if (explicit) return explicit;
  return vehicleDisplayTitle(listing);
}

export function isUnspecifiedListing(listing: AdSafeListing): boolean {
  if (isPlaceholderModel(listing.model)) return true;
  const title = listingTitle(listing);
  if (/^unspecified$/i.test(title.trim())) return true;
  return /\bunspecified\b/i.test(title);
}

export function isUsdPricedListing(listing: AdSafeListing): boolean {
  const currency = String(listing.currency || "")
    .trim()
    .toUpperCase();
  if (currency === "USD") return true;
  const hay = [listingTitle(listing), listing.model, listing.trim, listing.description, listing.slug]
    .filter(Boolean)
    .join(" ");
  return USD_RE.test(hay);
}

export function isAdSafeExcluded(listing: AdSafeListing): boolean {
  return isUnspecifiedListing(listing) || isUsdPricedListing(listing);
}

export function filterAdSafeListings<T extends AdSafeListing>(listings: T[], adSafe: boolean): T[] {
  if (!adSafe) return listings;
  return listings.filter((listing) => !isAdSafeExcluded(listing));
}
