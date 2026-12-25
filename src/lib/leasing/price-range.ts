export const PRICE_RANGES = [
  { id: "under-250000", minCents: 0, maxCents: 24_999_999 },
  { id: "250000-399999", minCents: 25_000_000, maxCents: 39_999_999 },
  { id: "400000-599999", minCents: 40_000_000, maxCents: 59_999_999 },
  { id: "600000-999999", minCents: 60_000_000, maxCents: 99_999_999 },
  { id: "1000000+", minCents: 100_000_000, maxCents: null },
] as const;

export type PriceRangeId = (typeof PRICE_RANGES)[number]["id"];

export function priceRangeBounds(
  id: PriceRangeId | undefined,
): { minPrice: number; maxPrice: number | null } | null {
  if (!id) return null;
  const range = PRICE_RANGES.find((item) => item.id === id);
  if (!range) return null;
  return { minPrice: range.minCents, maxPrice: range.maxCents };
}

export function inPriceRange(priceCents: number, id: PriceRangeId | undefined): boolean {
  const bounds = priceRangeBounds(id);
  if (!bounds) return true;
  if (priceCents < bounds.minPrice) return false;
  if (bounds.maxPrice == null) return true;
  return priceCents <= bounds.maxPrice;
}
