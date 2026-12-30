import type { InventoryPageResult } from "./shopper-inventory";

const MAX_PAGES = 8;
const cache = new Map<string, InventoryPageResult>();

export type InventoryClientKeyInput = {
  dealer?: string;
  make?: string;
  model?: string;
  year?: string;
  monthly?: string;
  price?: string;
  q?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  tier?: string;
  adSafe?: boolean;
};

export function inventoryClientKey(input: InventoryClientKeyInput): string {
  return JSON.stringify({
    dealer: input.dealer || "",
    make: input.make || "",
    model: input.model || "",
    year: input.year || "",
    monthly: input.monthly || "",
    price: input.price || "",
    q: input.q || "",
    sort: input.sort || "price_desc",
    page: input.page || 1,
    pageSize: input.pageSize || 24,
    tier: input.tier || "",
    adSafe: Boolean(input.adSafe),
  });
}

export function readInventoryClientCache(key: string): InventoryPageResult | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

export function writeInventoryClientCache(key: string, value: InventoryPageResult) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_PAGES) {
    const oldest = cache.keys().next().value;
    if (oldest == null) break;
    cache.delete(oldest);
  }
}
