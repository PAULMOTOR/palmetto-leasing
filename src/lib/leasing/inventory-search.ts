import { z } from "zod";
import { MONTHLY_RANGES, type MonthlyRangeId } from "@/lib/leasing/calc";

export const SORT_OPTIONS = [
  { value: "price_desc", label: "Price: high to low" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "newest", label: "Newest" },
  { value: "monthly", label: "Monthly payment" },
] as const;

export type SortId = (typeof SORT_OPTIONS)[number]["value"];

const MONTHLY_IDS = MONTHLY_RANGES.map((r) => r.id);

export type InventorySearch = {
  dealer?: string;
  make?: string;
  model?: string;
  year?: string;
  monthly?: MonthlyRangeId;
  q?: string;
  sort?: SortId;
  page?: number;
  tier?: "A";
};

export function parseInventorySearch(search: Record<string, unknown>): InventorySearch {
  const dealer =
    typeof search.dealer === "string" && /^[a-z0-9-]{2,64}$/i.test(search.dealer)
      ? search.dealer.toLowerCase()
      : undefined;
  const make = typeof search.make === "string" && search.make.trim() ? search.make.trim() : undefined;
  const model =
    typeof search.model === "string" && search.model.trim() ? search.model.trim() : undefined;
  const year =
    typeof search.year === "string" && /^(19|20)\d{2}$/.test(search.year)
      ? search.year
      : typeof search.year === "number" && search.year >= 1980
        ? String(search.year)
        : undefined;
  const monthly =
    typeof search.monthly === "string" && MONTHLY_IDS.includes(search.monthly as MonthlyRangeId)
      ? (search.monthly as MonthlyRangeId)
      : undefined;
  const q = typeof search.q === "string" && search.q.trim() ? search.q.trim().slice(0, 80) : undefined;
  const tier = search.tier === "A" ? "A" : undefined;
  const sort =
    typeof search.sort === "string" && SORT_OPTIONS.some((s) => s.value === search.sort)
      ? (search.sort as SortId)
      : undefined;
  const pageRaw = typeof search.page === "number" ? search.page : Number(search.page);
  const page = Number.isFinite(pageRaw) && pageRaw > 1 ? Math.floor(pageRaw) : undefined;
  return z
    .object({
      dealer: z.string().optional(),
      make: z.string().optional(),
      model: z.string().optional(),
      year: z.string().optional(),
      monthly: z.enum(["under-5000", "1000-1999", "2000-2999", "3000-3999", "4000-4999", "5000+"]).optional(),
      q: z.string().optional(),
      sort: z.enum(["price_asc", "price_desc", "newest", "monthly"]).optional(),
      page: z.number().optional(),
      tier: z.literal("A").optional(),
    })
    .parse({ dealer, make, model, year, monthly, q, sort, page, tier });
}

export function inventorySearchParams(search: InventorySearch): InventorySearch {
  return {
    dealer: search.dealer || undefined,
    make: search.make || undefined,
    model: search.model || undefined,
    year: search.year || undefined,
    monthly: search.monthly || undefined,
    q: search.q || undefined,
    sort: search.sort && search.sort !== "price_desc" ? search.sort : undefined,
    page: search.page && search.page > 1 ? search.page : undefined,
    tier: search.tier === "A" ? "A" : undefined,
  };
}
