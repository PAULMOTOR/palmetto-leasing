/**
 * Short-lived in-process cache of the screened shopper catalog.
 * Crawls run every 12 h and sweeps every 2 h; TTL is a safety net between invalidations.
 */
import type { ShopperCandidate } from "./shopper-inventory";

export const SHOPPER_CATALOG_TTL_MS = 60_000;

type CatalogCache = {
  at: number;
  candidates: ShopperCandidate[];
};

let cache: CatalogCache | null = null;
let inflight: Promise<ShopperCandidate[]> | null = null;

export function invalidateShopperCatalogCache() {
  cache = null;
  inflight = null;
}

export function peekShopperCatalogCache(now = Date.now()): ShopperCandidate[] | null {
  if (!cache) return null;
  if (now - cache.at >= SHOPPER_CATALOG_TTL_MS) return null;
  return cache.candidates;
}

export async function loadCachedShopperCandidates(
  loader: () => Promise<ShopperCandidate[]>,
  now = Date.now(),
): Promise<ShopperCandidate[]> {
  const hit = peekShopperCatalogCache(now);
  if (hit) return hit;
  if (inflight) return inflight;
  inflight = loader()
    .then((candidates) => {
      cache = { at: Date.now(), candidates };
      inflight = null;
      return candidates;
    })
    .catch((err) => {
      inflight = null;
      throw err;
    });
  return inflight;
}
