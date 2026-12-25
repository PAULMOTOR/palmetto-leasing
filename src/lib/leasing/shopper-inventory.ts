/**
 * Shopper inventory paging. Screening stays in JS (same rules as the grid today);
 * search, filters, sort and page cuts run in SQL against the eligible id set.
 */
import {
  MONTHLY_RANGES,
  inMonthlyRange,
  type MonthlyRangeId,
  type QuoteSettings,
} from "./calc";
import { calculatePublicLease } from "./public-quote";
import { canonicalMake, uniqueCanonicalMakes } from "./makes";
import {
  isShopperEligible,
  reportUnknownScreening,
  screeningFromVehicle,
} from "./screening";
import { parsePhotos, parseSpecs, type Vehicle, type VehicleCard } from "./types";
import {
  isPlaceholderListing,
  listingHasActualDealerPhotos,
  isPhotographedStudioTile,
} from "../imagine/thumb-source";
import { tileQcBlocksShopper } from "../imagine/tile-qc-policy";
import { inPriceRange, priceRangeBounds, type PriceRangeId } from "./price-range";
import type { SortId } from "./inventory-search";
import { filterAdSafeListings } from "./ad-safe";
import { vehicleMatchesModel, vehicleMatchesQuery } from "./inventory-query";

export const PAGE_SIZE_OPTIONS = [12, 24, 48, 96] as const;
export const DEFAULT_PAGE_SIZE = 24;
export const SHOPPER_MIN_PRICE_CENTS = 15000000;

export type SqlQuery = {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
};

export type InventoryPageInput = {
  dealer?: string;
  make?: string;
  model?: string;
  year?: string;
  monthly?: MonthlyRangeId;
  price?: PriceRangeId;
  q?: string;
  sort?: SortId;
  page?: number;
  pageSize?: number;
  tier?: "A";
  slug?: string;
  adSafe?: boolean;
};

export type InventoryFacets = {
  dealers: { value: string; label: string }[];
  years: number[];
  makes: string[];
  models: string[];
};

export type InventoryChipFlags = {
  ferrari: boolean;
  porscheGt: boolean;
  lamborghini: boolean;
  collector: boolean;
  under5000: boolean;
};

export type InventoryPageResult = {
  vehicles: VehicleCard[];
  total: number;
  catalogCount: number;
  page: number;
  pageSize: number;
  pageCount: number;
  facets: InventoryFacets;
  chips: InventoryChipFlags;
  slugPage: number | null;
  slugInCatalog: boolean;
  slugInFiltered: boolean;
};

export type ShopperCandidate = {
  id: string;
  slug: string;
  dealership_id: string;
  year: number;
  make: string;
  model: string;
  trim: string;
  exterior_color: string;
  mileage: number;
  price_cents: number;
  vin: string | null;
  description: string;
  specs_json: string;
  photo_urls: string;
  dealer_listing_url: string;
  thumbnail_source: string;
  dealer_name: string;
  currency?: string;
  screening_tier?: string;
  monthly_payment_cents?: number;
};

const CARD_COLUMNS = `
  v.id, v.dealership_id, v.external_id, v.slug, v.year, v.make, v.model, v.trim,
  v.body_style, v.exterior_color, v.interior_color, v.mileage, v.price_cents,
  v.currency, v.price_usd_cents, v.fx_rate, v.fx_date,
  v.vin, v.stock_number, v.description, v.specs_json, v.photo_urls,
  v.dealer_listing_url, v.status, v.is_premium, v.first_seen_at, v.last_seen_at,
  v.updated_at, v.removed_at, coalesce(v.thumbnail_source, '') as thumbnail_source,
  coalesce(v.tile_rev, 1) as tile_rev,
  d.name as dealer_name, d.city as dealer_city, d.province as dealer_province,
  coalesce(d.gallery_allowed, true) as gallery_allowed
`;

const CANONICAL_MAKE_SQL = `
  case
    when regexp_replace(lower(btrim(v.make)), '[^a-z0-9]', '', 'g') = 'rollsroyce' then 'Rolls-Royce'
    when regexp_replace(lower(btrim(v.make)), '[^a-z0-9]', '', 'g') in ('mercedes', 'mercedesbenz') then 'Mercedes-Benz'
    else btrim(v.make)
  end
`;

export function clampPageSize(raw: number | undefined): number {
  const n = Math.floor(Number(raw) || DEFAULT_PAGE_SIZE);
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(n) ? n : DEFAULT_PAGE_SIZE;
}

export function rowHasDealerPhotos(row: { photo_urls?: string; specs_json?: string }): boolean {
  return listingHasActualDealerPhotos(parsePhotos(row.photo_urls || ""), {
    placeholder: isPlaceholderListing(row.specs_json),
    source: parseSpecs(row.specs_json || "{}").source,
  });
}

export function rowOnShopperGrid(row: {
  id?: string;
  slug?: string;
  year?: number;
  make?: string;
  model?: string;
  trim?: string;
  description?: string;
  dealer_listing_url?: string;
  price_cents?: number;
  photo_urls?: string;
  specs_json?: string;
  thumbnail_url?: string;
  thumbnail_source?: string;
}): boolean {
  if (!isPhotographedStudioTile(row) || !rowHasDealerPhotos(row)) return false;
  if (tileQcBlocksShopper(parseSpecs(row.specs_json || "{}"))) return false;
  const screening = screeningFromVehicle(row);
  if (screening.tier === "unknown") reportUnknownScreening(row, screening);
  return isShopperEligible(row);
}

export function dedupeKey(v: {
  dealership_id: string;
  year: number;
  make: string;
  model: string;
  trim: string;
  price_cents: number;
  mileage: number;
  vin?: string | null;
}): string {
  return [v.dealership_id, v.year, v.make, v.model, v.trim, v.price_cents, v.mileage, v.vin || ""]
    .join("|")
    .toUpperCase()
    .replace(/\s+/g, "");
}

export function dedupeCandidates<T extends Parameters<typeof dedupeKey>[0]>(list: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const v of list) {
    const key = dedupeKey(v);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

function monthlyAt(priceCents: number, settings: QuoteSettings): number {
  return calculatePublicLease(priceCents, settings).monthlyPaymentCents;
}

function firstPriceWithMonthlyAtLeast(
  target: number,
  settings: QuoteSettings,
  lo: number,
  hi: number,
): number {
  let ans = hi + 1;
  let left = lo;
  let right = hi;
  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    if (monthlyAt(mid, settings) >= target) {
      ans = mid;
      right = mid - 1;
    } else {
      left = mid + 1;
    }
  }
  return ans;
}

/** Convert a monthly bucket into inclusive price_cents bounds. Monthly rises with price. */
export function monthlyPriceBounds(
  id: MonthlyRangeId,
  settings: QuoteSettings,
  maxPriceCents = 500_000_000,
): { minPrice: number; maxPrice: number } | null {
  const range = MONTHLY_RANGES.find((r) => r.id === id);
  if (!range) return null;
  const lo = SHOPPER_MIN_PRICE_CENTS + 1;
  const hi = Math.max(lo, maxPriceCents);
  let minPrice = lo;
  let maxPrice = hi;

  if (id === "1000-1999") {
    // Matches inMonthlyRange: payments under $1,000 still count when > 0.
    minPrice = lo;
  } else {
    minPrice = firstPriceWithMonthlyAtLeast(range.minCents, settings, lo, hi);
  }

  if (range.maxCents == null) {
    maxPrice = hi;
  } else {
    maxPrice = firstPriceWithMonthlyAtLeast(range.maxCents + 1, settings, lo, hi) - 1;
  }

  if (minPrice > maxPrice) return { minPrice: 1, maxPrice: 0 };
  return { minPrice, maxPrice };
}

export function vehicleMatchesMonthly(
  priceCents: number,
  monthly: MonthlyRangeId | undefined,
  settings: QuoteSettings,
): boolean {
  if (!monthly) return true;
  return inMonthlyRange(monthlyAt(priceCents, settings), monthly);
}

function sortSql(sort: SortId): string {
  switch (sort) {
    case "price_asc":
      return "v.price_cents asc, v.id asc";
    case "newest":
      return "v.year desc, v.price_cents desc, v.id asc";
    case "monthly":
      // Payment is monotonic in price; ties keep the catalog's price-desc order.
      return "v.price_cents asc, v.id asc";
    case "mileage_asc":
      return "v.mileage asc, v.price_cents desc, v.id asc";
    case "price_desc":
    default:
      return "v.price_cents desc, v.id asc";
  }
}

export function compareShopperSort(
  a: { price_cents: number; year: number; monthly_payment_cents: number; mileage?: number; id: string },
  b: { price_cents: number; year: number; monthly_payment_cents: number; mileage?: number; id: string },
  sort: SortId,
): number {
  switch (sort) {
    case "price_asc":
      return a.price_cents - b.price_cents || a.id.localeCompare(b.id);
    case "newest":
      return b.year - a.year || b.price_cents - a.price_cents || a.id.localeCompare(b.id);
    case "monthly":
      return (
        a.monthly_payment_cents - b.monthly_payment_cents ||
        b.price_cents - a.price_cents ||
        a.id.localeCompare(b.id)
      );
    case "mileage_asc":
      return (a.mileage || 0) - (b.mileage || 0) || b.price_cents - a.price_cents || a.id.localeCompare(b.id);
    default:
      return b.price_cents - a.price_cents || a.id.localeCompare(b.id);
  }
}

export function buildFacets(
  catalog: Array<{
    dealership_id: string;
    dealer_name?: string;
    year: number;
    make: string;
    model: string;
  }>,
  dealer: string,
  make: string,
): InventoryFacets {
  const dealerMap = new Map<string, string>();
  for (const v of catalog) {
    if (!v.dealership_id || dealerMap.has(v.dealership_id)) continue;
    dealerMap.set(v.dealership_id, v.dealer_name || v.dealership_id);
  }
  const dealers = [...dealerMap.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));

  const dealerPool = dealer ? catalog.filter((v) => v.dealership_id === dealer) : catalog;
  const years = [...new Set(dealerPool.map((v) => Number(v.year)))].sort((a, b) => b - a);
  const makes = uniqueCanonicalMakes(dealerPool.map((v) => v.make));
  const modelPool = make
    ? dealerPool.filter((v) => canonicalMake(v.make) === make)
    : dealerPool;
  const models = [...new Set(modelPool.map((v) => v.model))].sort();
  return { dealers, years, makes, models };
}

export function buildChipFlags(
  catalog: Array<{
    make: string;
    model: string;
    trim: string;
    year?: number;
    slug?: string;
    description?: string;
    dealer_listing_url?: string;
    specs_json?: string;
    price_cents: number;
    monthly_payment_cents: number;
  }>,
): InventoryChipFlags {
  return {
    ferrari: catalog.some((v) => canonicalMake(v.make) === "Ferrari"),
    porscheGt: catalog.some(
      (v) => canonicalMake(v.make) === "Porsche" && /gt/i.test(`${v.model} ${v.trim}`),
    ),
    lamborghini: catalog.some((v) => canonicalMake(v.make) === "Lamborghini"),
    collector: catalog.some((v) => screeningFromVehicle(v).tier === "A"),
    under5000: catalog.some((v) => inMonthlyRange(v.monthly_payment_cents, "under-5000")),
  };
}

export async function loadShopperCandidates(sql: SqlQuery): Promise<ShopperCandidate[]> {
  const selectSql = (studioPredicate: string) => `
    select
      v.id, v.slug, v.dealership_id, v.year, v.make, v.model, v.trim,
      v.exterior_color, v.mileage, v.price_cents, v.currency, v.vin, v.description,
      v.specs_json, v.photo_urls, v.dealer_listing_url,
      coalesce(v.thumbnail_source, '') as thumbnail_source,
      d.name as dealer_name
    from vehicles v
    join dealerships d on d.id = v.dealership_id
    where v.status = 'active' and d.active = true and v.price_cents > $1
      and ${studioPredicate}
    order by v.price_cents desc, v.id asc
  `;
  let rows: Array<ShopperCandidate & { thumbnail_url?: string }>;
  try {
    rows = await sql.query(selectSql("coalesce(v.has_studio_thumb, false) = true"), [
      SHOPPER_MIN_PRICE_CENTS,
    ]);
  } catch {
    rows = await sql.query(
      selectSql(
        "v.thumbnail_url like 'data:image/%' and coalesce(v.thumbnail_source, '') = 'photographed'",
      ),
      [SHOPPER_MIN_PRICE_CENTS],
    );
  }

  const eligible: ShopperCandidate[] = [];
  for (const row of rows) {
    const screened = {
      ...row,
      thumbnail_url: "data:image/jpeg;base64,",
      year: Number(row.year),
      price_cents: Number(row.price_cents),
      mileage: Number(row.mileage),
    };
    if (!rowOnShopperGrid(screened)) continue;
    eligible.push({
      ...screened,
      screening_tier: screeningFromVehicle(screened).tier,
    });
  }
  return dedupeCandidates(eligible);
}

type FilterSql = {
  text: string;
  params: unknown[];
};

function filteredIdQuery(
  eligibleIds: string[],
  input: InventoryPageInput,
  settings: QuoteSettings,
  maxPriceCents: number,
): FilterSql {
  const params: unknown[] = [eligibleIds];
  const where = ["v.id = any($1::text[])"];

  if (input.dealer) {
    params.push(input.dealer);
    where.push(`v.dealership_id = $${params.length}`);
  }
  if (input.year) {
    params.push(Number(input.year));
    where.push(`v.year = $${params.length}`);
  }
  if (input.make) {
    params.push(input.make);
    where.push(`${CANONICAL_MAKE_SQL} = $${params.length}`);
  }
  if (input.monthly) {
    const bounds = monthlyPriceBounds(input.monthly, settings, maxPriceCents);
    if (bounds) {
      params.push(bounds.minPrice);
      where.push(`v.price_cents >= $${params.length}`);
      params.push(bounds.maxPrice);
      where.push(`v.price_cents <= $${params.length}`);
    }
  }
  if (input.price) {
    const bounds = priceRangeBounds(input.price);
    if (bounds) {
      params.push(bounds.minPrice);
      where.push(`v.price_cents >= $${params.length}`);
      if (bounds.maxPrice != null) {
        params.push(bounds.maxPrice);
        where.push(`v.price_cents <= $${params.length}`);
      }
    }
  }
  return {
    text: `
      from vehicles v
      join dealerships d on d.id = v.dealership_id
      where ${where.join(" and ")}
    `,
    params,
  };
}

export async function queryFilteredIds(
  sql: SqlQuery,
  eligibleIds: string[],
  input: InventoryPageInput,
  settings: QuoteSettings,
  maxPriceCents: number,
): Promise<string[]> {
  if (!eligibleIds.length) return [];
  const sort: SortId = input.sort || "price_desc";
  const filter = filteredIdQuery(eligibleIds, input, settings, maxPriceCents);

  if (sort === "monthly") {
    const rows = await sql.query<{ id: string; price_cents: number; year: number }>(
      `select v.id, v.price_cents, v.year ${filter.text}`,
      filter.params,
    );
    return rows
      .map((r) => ({
        id: r.id,
        price_cents: Number(r.price_cents),
        year: Number(r.year),
        monthly_payment_cents: monthlyAt(Number(r.price_cents), settings),
      }))
      .sort((a, b) => compareShopperSort(a, b, "monthly"))
      .map((r) => r.id);
  }

  const rows = await sql.query<{ id: string }>(
    `select v.id ${filter.text} order by ${sortSql(sort)}`,
    filter.params,
  );
  return rows.map((r) => r.id);
}

export async function loadCardsByIds(
  sql: SqlQuery,
  ids: string[],
  toCard: (row: Vehicle & {
    dealer_name?: string;
    dealer_city?: string;
    dealer_province?: string;
    gallery_allowed?: boolean;
  }) => Promise<VehicleCard> | VehicleCard,
): Promise<VehicleCard[]> {
  if (!ids.length) return [];
  const rows = await sql.query<
    Vehicle & {
      dealer_name: string;
      dealer_city: string;
      dealer_province: string;
      gallery_allowed: boolean;
    }
  >(
    `
    select ${CARD_COLUMNS}
    from vehicles v
    join dealerships d on d.id = v.dealership_id
    where v.id = any($1::text[])
    `,
    [ids],
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  const cards: VehicleCard[] = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (!row) continue;
    cards.push(
      await toCard({
        ...row,
        thumbnail_url: "data:image/jpeg;base64,",
      }),
    );
  }
  return cards;
}

export function pageWindow(total: number, page: number, pageSize: number) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize) || 1);
  const current = Math.min(Math.max(1, page || 1), pageCount);
  const start = (current - 1) * pageSize;
  return { pageCount, page: current, start, end: start + pageSize };
}

export async function loadInventoryPage(
  sql: SqlQuery,
  input: InventoryPageInput,
  settings: QuoteSettings,
  toCard: (row: Vehicle & {
    dealer_name?: string;
    dealer_city?: string;
    dealer_province?: string;
    gallery_allowed?: boolean;
  }) => Promise<VehicleCard> | VehicleCard,
): Promise<InventoryPageResult> {
  const pageSize = clampPageSize(input.pageSize);
  const requestedPage = Math.max(1, Math.floor(Number(input.page) || 1));
  const catalog = filterAdSafeListings(await loadShopperCandidates(sql), Boolean(input.adSafe));
  for (const row of catalog) {
    row.monthly_payment_cents = monthlyAt(row.price_cents, settings);
  }

  let eligible = catalog;
  if (input.tier === "A") {
    eligible = catalog.filter((v) => v.screening_tier === "A");
  }
  if (input.model) {
    eligible = eligible.filter((v) => vehicleMatchesModel(v, input.model));
  }
  if (input.q) {
    eligible = eligible.filter((v) => vehicleMatchesQuery(v, input.q));
  }

  const maxPrice = catalog.reduce((m, v) => Math.max(m, v.price_cents), SHOPPER_MIN_PRICE_CENTS + 1);
  const filteredIds = await queryFilteredIds(
    sql,
    eligible.map((v) => v.id),
    { ...input, model: undefined, q: undefined },
    settings,
    maxPrice,
  );

  const slug = (input.slug || "").trim();
  const byId = new Map(catalog.map((v) => [v.id, v]));
  const slugInCatalog = Boolean(slug && catalog.some((v) => v.slug === slug));
  const slugIndex = slug ? filteredIds.findIndex((id) => byId.get(id)?.slug === slug) : -1;
  const slugInFiltered = slugIndex >= 0;
  const slugPage = slugInFiltered ? Math.floor(slugIndex / pageSize) + 1 : null;

  const { pageCount, page, start, end } = pageWindow(filteredIds.length, requestedPage, pageSize);
  const pageIds = filteredIds.slice(start, end);
  const vehicles = await loadCardsByIds(sql, pageIds, toCard);

  return {
    vehicles,
    total: filteredIds.length,
    catalogCount: catalog.length,
    page,
    pageSize,
    pageCount,
    facets: buildFacets(catalog, input.dealer || "", input.make || ""),
    chips: buildChipFlags(
      catalog.map((v) => ({
        ...v,
        monthly_payment_cents: v.monthly_payment_cents || 0,
      })),
    ),
    slugPage,
    slugInCatalog,
    slugInFiltered,
  };
}

export function pageCatalogFallback(
  cards: VehicleCard[],
  input: InventoryPageInput,
): InventoryPageResult {
  const pageSize = clampPageSize(input.pageSize);
  const requestedPage = Math.max(1, Math.floor(Number(input.page) || 1));
  const catalog = filterAdSafeListings(cards, Boolean(input.adSafe));
  const dealer = input.dealer || "";
  const make = input.make || "";
  let list = dealer ? catalog.filter((v) => v.dealership_id === dealer) : catalog.slice();
  if (input.year) list = list.filter((v) => String(v.year) === input.year);
  if (make) list = list.filter((v) => canonicalMake(v.make) === make);
  if (input.model) list = list.filter((v) => vehicleMatchesModel(v, input.model));
  if (input.monthly) list = list.filter((v) => inMonthlyRange(v.monthly_payment_cents, input.monthly!));
  if (input.price) list = list.filter((v) => inPriceRange(v.price_cents, input.price));
  if (input.tier === "A") list = list.filter((v) => screeningFromVehicle(v).tier === "A");
  if (input.q) list = list.filter((v) => vehicleMatchesQuery(v, input.q));
  const sort: SortId = input.sort || "price_desc";
  list = list.slice().sort((a, b) => compareShopperSort(a, b, sort));

  const slug = (input.slug || "").trim();
  const slugInCatalog = Boolean(slug && catalog.some((v) => v.slug === slug));
  const slugIndex = slug ? list.findIndex((v) => v.slug === slug) : -1;
  const slugInFiltered = slugIndex >= 0;
  const slugPage = slugInFiltered ? Math.floor(slugIndex / pageSize) + 1 : null;
  const { pageCount, page, start, end } = pageWindow(list.length, requestedPage, pageSize);

  return {
    vehicles: list.slice(start, end),
    total: list.length,
    catalogCount: catalog.length,
    page,
    pageSize,
    pageCount,
    facets: buildFacets(catalog, dealer, make),
    chips: buildChipFlags(catalog),
    slugPage,
    slugInCatalog,
    slugInFiltered,
  };
}
