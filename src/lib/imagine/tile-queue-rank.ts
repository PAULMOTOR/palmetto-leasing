/**
 * Tile-queue order: Tier A first, then highest price.
 * Uses the owner-approved screening classifier now that it is on main.
 */
import { classifyVehicle } from "@/lib/leasing/screening";

export function tileQueueTierHint(row: {
  year?: number | string | null;
  make?: string | null;
  model?: string | null;
  trim?: string | null;
  slug?: string | null;
  description?: string | null;
  dealer_listing_url?: string | null;
  specs_json?: string | null;
  price_cents?: number | string | null;
}): "A" | "other" {
  return classifyVehicle(row).tier === "A" ? "A" : "other";
}

export function compareTileQueueRows<
  T extends {
    year?: number | string | null;
    make?: string | null;
    model?: string | null;
    trim?: string | null;
    slug?: string | null;
    description?: string | null;
    dealer_listing_url?: string | null;
    specs_json?: string | null;
    price_cents?: number | string | null;
  },
>(a: T, b: T): number {
  const ta = tileQueueTierHint(a) === "A" ? 0 : 1;
  const tb = tileQueueTierHint(b) === "A" ? 0 : 1;
  if (ta !== tb) return ta - tb;
  return Number(b.price_cents || 0) - Number(a.price_cents || 0);
}

export function imagineMaxPerCrawl(): number {
  const n = Number(process.env.IMAGINE_MAX_PER_CRAWL || 8);
  if (!Number.isFinite(n)) return 8;
  return Math.max(1, Math.min(24, Math.round(n)));
}
