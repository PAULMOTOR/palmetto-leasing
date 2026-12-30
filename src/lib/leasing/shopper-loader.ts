import { redirect } from "@tanstack/react-router";
import { DEFAULT_QUOTE_SETTINGS, type QuoteSettings } from "./calc";
import { inventorySearchParams, type InventorySearch } from "./inventory-search";
import { listVehicles } from "./queries";
import { getQuoteSettings } from "./settings";
import { DEFAULT_PAGE_SIZE, type InventoryPageResult } from "./shopper-inventory";
import type { MonthlyRangeId } from "./calc";
import type { PriceRangeId, SortId } from "./inventory-search";
import {
  TILE_LARGE_SIZES,
  isStudioTilePath,
  tileDeliveryUrl,
  tileSrcSet,
} from "@/lib/images/delivery";

export type ShopperPageData = {
  inventory: InventoryPageResult;
  quoteSettings: QuoteSettings;
  slug: string | null;
};

export function shopperSlugFromPath(pathname: string): string | undefined {
  const match = pathname.match(/\/(?:fr\/)?vehicle\/([^/?#]+)/);
  if (!match?.[1]) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function shopperVehiclePath(pathname: string, slug: string): string {
  return pathname.startsWith("/fr") ? `/fr/vehicle/${slug}` : `/vehicle/${slug}`;
}

function pageInput(search: InventorySearch, slug?: string) {
  const buy = search.view === "buy";
  const sort: SortId =
    buy && search.sort === "monthly" ? "price_desc" : search.sort || "price_desc";
  return {
    dealer: search.dealer,
    make: search.make,
    model: search.model,
    year: search.year,
    monthly: (buy ? undefined : search.monthly) as MonthlyRangeId | undefined,
    price: (buy ? search.price : undefined) as PriceRangeId | undefined,
    q: search.q,
    sort,
    page: search.page || 1,
    pageSize: DEFAULT_PAGE_SIZE,
    tier: search.tier,
    slug,
  };
}

export async function loadShopperPage(opts: {
  search: InventorySearch;
  pathname: string;
}): Promise<ShopperPageData> {
  const slug = shopperSlugFromPath(opts.pathname) || undefined;
  const [inventory, quoteSettings] = await Promise.all([
    listVehicles({ data: pageInput(opts.search, slug) }),
    getQuoteSettings().catch(() => DEFAULT_QUOTE_SETTINGS),
  ]);
  return { inventory, quoteSettings, slug: slug || null };
}

export function shopperSlugRedirect(opts: {
  search: InventorySearch;
  pathname: string;
  data: ShopperPageData;
}): ReturnType<typeof redirect> | null {
  const slug = opts.data.slug;
  if (!slug) return null;
  const inventory = opts.data.inventory;
  const buy = opts.search.view === "buy";
  const hasFilters = Boolean(
    opts.search.dealer ||
      opts.search.year ||
      opts.search.make ||
      opts.search.model ||
      opts.search.monthly ||
      opts.search.price ||
      opts.search.q ||
      opts.search.tier,
  );
  const vehicleTo = opts.pathname.startsWith("/fr") ? "/fr/vehicle/$slug" : "/vehicle/$slug";
  if (!inventory.slugInFiltered) {
    if (inventory.slugInCatalog && hasFilters) {
      return redirect({
        to: vehicleTo,
        params: { slug },
        search: inventorySearchParams({ view: buy ? "buy" : undefined }) as never,
        replace: true,
      });
    }
    return null;
  }
  const pageNeeded = inventory.slugPage || 1;
  const currentPage = opts.search.page || 1;
  if (pageNeeded !== currentPage) {
    return redirect({
      to: vehicleTo,
      params: { slug },
      search: inventorySearchParams({
        ...opts.search,
        page: pageNeeded > 1 ? pageNeeded : undefined,
      }) as never,
      replace: true,
    });
  }
  return null;
}

export function shopperPreloadHref(data: ShopperPageData | undefined): string | undefined {
  if (!data) return undefined;
  const open = data.slug
    ? data.inventory.vehicles.find((vehicle) => vehicle.slug === data.slug)
    : undefined;
  const href = open?.thumbnail_url || data.inventory.vehicles[0]?.thumbnail_url || "";
  if (!href || href.startsWith("data:")) return undefined;
  return href;
}

/** First-tile preload uses the AVIF srcset, not the original JPEG. */
export function shopperPreloadLink(data: ShopperPageData | undefined):
  | {
      rel: "preload";
      as: "image";
      href: string;
      fetchPriority: "high";
      type?: string;
      imageSrcSet?: string;
      imageSizes?: string;
    }
  | undefined {
  const href = shopperPreloadHref(data);
  if (!href) return undefined;
  if (isStudioTilePath(href)) {
    return {
      rel: "preload",
      as: "image",
      href: tileDeliveryUrl(href, 1024, "avif"),
      type: "image/avif",
      imageSrcSet: tileSrcSet(href, "avif"),
      imageSizes: TILE_LARGE_SIZES,
      fetchPriority: "high",
    };
  }
  return { rel: "preload", as: "image", href, fetchPriority: "high" };
}
