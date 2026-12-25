import { z } from "zod";
import { MONTHLY_RANGES, type MonthlyRangeId } from "@/lib/leasing/calc";
import { searchParamText } from "@/lib/leasing/inventory-query";
import { PRICE_RANGES, type PriceRangeId } from "@/lib/leasing/price-range";

export { PRICE_RANGES, inPriceRange, priceRangeBounds, type PriceRangeId } from "@/lib/leasing/price-range";

export const SORT_OPTIONS = [
  { value: "price_desc", label: "Price: high to low" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "newest", label: "Newest" },
  { value: "monthly", label: "Monthly payment" },
] as const;

export const BUY_SORT_OPTIONS = [
  { value: "price_desc", label: "Price: high to low" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "newest", label: "Newest" },
  { value: "mileage_asc", label: "Kilometres" },
] as const;

export type SortId =
  | (typeof SORT_OPTIONS)[number]["value"]
  | (typeof BUY_SORT_OPTIONS)[number]["value"];

const MONTHLY_IDS = MONTHLY_RANGES.map((r) => r.id);
const PRICE_IDS = PRICE_RANGES.map((r) => r.id);
const SORT_IDS: SortId[] = ["price_asc", "price_desc", "newest", "monthly", "mileage_asc"];

export type InventorySearch = {
  dealer?: string;
  make?: string;
  model?: string;
  year?: string;
  monthly?: MonthlyRangeId;
  price?: PriceRangeId;
  q?: string;
  sort?: SortId;
  page?: number;
  tier?: "A";
  view?: "buy";
};

export function isBuyView(search: { view?: unknown } | null | undefined): boolean {
  return search?.view === "buy";
}

export function parseInventorySearch(search: Record<string, unknown>): InventorySearch {
  const dealer =
    typeof search.dealer === "string" && /^[a-z0-9-]{2,64}$/i.test(search.dealer)
      ? search.dealer.toLowerCase()
      : undefined;
  const make = searchParamText(search.make);
  const model = searchParamText(search.model);
  const yearText = searchParamText(search.year, 4);
  const year = yearText && /^(19|20)\d{2}$/.test(yearText) ? yearText : undefined;
  const monthly =
    typeof search.monthly === "string" && MONTHLY_IDS.includes(search.monthly as MonthlyRangeId)
      ? (search.monthly as MonthlyRangeId)
      : undefined;
  const price =
    typeof search.price === "string" && PRICE_IDS.includes(search.price as PriceRangeId)
      ? (search.price as PriceRangeId)
      : undefined;
  const q = searchParamText(search.q);
  const tier = search.tier === "A" ? "A" : undefined;
  const sort =
    typeof search.sort === "string" && SORT_IDS.includes(search.sort as SortId)
      ? (search.sort as SortId)
      : undefined;
  const pageRaw = typeof search.page === "number" ? search.page : Number(search.page);
  const page = Number.isFinite(pageRaw) && pageRaw > 1 ? Math.floor(pageRaw) : undefined;
  const view = search.view === "buy" ? "buy" : undefined;
  return z
    .object({
      dealer: z.string().optional(),
      make: z.string().optional(),
      model: z.string().optional(),
      year: z.string().optional(),
      monthly: z.enum(["under-5000", "1000-1999", "2000-2999", "3000-3999", "4000-4999", "5000+"]).optional(),
      price: z.enum(["under-250000", "250000-399999", "400000-599999", "600000-999999", "1000000+"]).optional(),
      q: z.string().optional(),
      sort: z.enum(["price_asc", "price_desc", "newest", "monthly", "mileage_asc"]).optional(),
      page: z.number().optional(),
      tier: z.literal("A").optional(),
      view: z.literal("buy").optional(),
    })
    .parse({ dealer, make, model, year, monthly, price, q, sort, page, tier, view });
}

export function inventorySearchParams(search: InventorySearch): InventorySearch {
  return {
    dealer: search.dealer || undefined,
    make: search.make || undefined,
    model: search.model || undefined,
    year: search.year || undefined,
    monthly: search.monthly || undefined,
    price: search.price || undefined,
    q: search.q || undefined,
    sort: search.sort && search.sort !== "price_desc" ? search.sort : undefined,
    page: search.page && search.page > 1 ? search.page : undefined,
    tier: search.tier === "A" ? "A" : undefined,
    view: search.view === "buy" ? "buy" : undefined,
  };
}
