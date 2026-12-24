/**
 * Which cars the live re-render job may paint.
 * Shopper-eligible cars with a studio tile, and shopper-eligible cars still
 * showing a dealer photo. No database imports.
 */
import { parsePhotos, parseSpecs } from "../leasing/types.ts";
import { isShopperEligible } from "../leasing/screening.ts";
import {
  isPhotographedStudioTile,
  isPlaceholderListing,
  listingHasActualDealerPhotos,
} from "./thumb-source.ts";

export type LiveRerenderRow = {
  year?: number | string | null;
  make?: string | null;
  model?: string | null;
  trim?: string | null;
  slug?: string | null;
  description?: string | null;
  dealer_listing_url?: string | null;
  price_cents?: number | string | null;
  photo_urls?: string | null;
  specs_json?: string | null;
  thumbnail_url?: string | null;
  thumbnail_source?: string | null;
};

function rowPhotos(row: LiveRerenderRow): string[] {
  return parsePhotos(row.photo_urls || "");
}

/** Studio tile already on the current recipe, or a dealer-photo car the job can still paint. */
export function liveRerenderInScope(row: LiveRerenderRow): boolean {
  if (!isShopperEligible(row)) return false;
  if (isPhotographedStudioTile(row)) return true;
  const photos = rowPhotos(row);
  return listingHasActualDealerPhotos(photos, {
    placeholder: isPlaceholderListing(row.specs_json),
    source: parseSpecs(row.specs_json || "{}").source,
  });
}

export function liveRerenderAlreadyCurrent(row: LiveRerenderRow, rev: string): boolean {
  if (!isPhotographedStudioTile(row)) return false;
  const specs = parseSpecs(row.specs_json || "{}");
  return specs.imagineRev === rev && specs.tileQc !== "fail";
}

export const HANDS_OFF_REQUEUE = "2";

export function liveRerenderRetryable(reason: string | undefined): boolean {
  return /cove too dark|cove extreme|needs rear|needs photos|margin /i.test(reason || "");
}

export function liveRerenderStillNeeded(row: LiveRerenderRow, rev: string): boolean {
  if (!liveRerenderInScope(row)) return false;
  if (liveRerenderAlreadyCurrent(row, rev)) return false;
  const specs = parseSpecs(row.specs_json || "{}");
  if (specs.tileRerender === "fail") {
    const reason = specs.tileQcAttempt || specs.tileQcReason || specs.tileNeeds || "";
    return specs.handsOffRev !== HANDS_OFF_REQUEUE && liveRerenderRetryable(reason);
  }
  return true;
}

export function liveRerenderNeedsPhotos(reason: string | undefined): boolean {
  return /needs photos|needs front|needs rear|no listing photos/i.test(reason || "");
}
