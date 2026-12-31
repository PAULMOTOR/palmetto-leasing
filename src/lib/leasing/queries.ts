/**
 * Inventory API — Neon when DATABASE_URL set, else PGLite / static catalog fallback.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { calculatePublicLease } from "./public-quote";
import {
  getCatalogVehicleById,
  getCatalogVehicleBySlug,
  listCatalogDealerSummaries,
  listCatalogVehicles,
} from "./catalog";
import { loadQuoteSettingsAsync } from "./quote-config";
import { handoffLeaseToCrm } from "@/lib/crm/handoff";
import { sendApplyLeadAlert } from "@/lib/leasing/apply-alert.server";
import { inventoryTileHandoffUrl, publicTileUrl, slimPhotoUrls } from "@/lib/leasing/thumb-url";
import { ensureSeededInventory, runInventoryCrawl } from "@/lib/crawler/run";
import { getSql, dbSource } from "@/lib/db";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import { applyUsdCadPrices, isoDate } from "@/lib/leasing/usd-cad";
import type { Vehicle, VehicleCard } from "./types";
import { parsePhotos } from "./types";
import { publicSpecsFromJson, toPublicVehicleCard } from "./public-card";
import { ensureShopperReady } from "./shopper-ready";
import { invalidateShopperCatalogCache, loadCachedShopperCandidates } from "./shopper-cache";
import { buildVehicleGalleryPool, listingPhotosInDealerOrder } from "./gallery";
import { fetchListingGallery } from "./fetch-listing-gallery";
import { generateMissingImagineThumbs } from "@/lib/imagine/batch-thumbs";
import { normalizeDealerListingUrl } from "./seed";
import { isPhotographedStudioTile } from "@/lib/imagine/thumb-source";
import { isLeaseProvince, normalizeShopperProvince } from "./shopper-province";
import {
  CARD_COLUMNS,
  loadInventoryPage,
  loadShopperCandidates,
  pageCatalogFallback,
  rowOnShopperGrid,
  type InventoryPageInput,
  type InventoryPageResult,
} from "./shopper-inventory";
import type { MonthlyRangeId } from "./calc";
import type { SortId } from "./inventory-search";
import {
  selectNewExoticLanding,
  type NewExoticLandingSelection,
} from "./new-exotic-inventory";
import { parseBrandParam, parseNewExoticModelParam } from "./new-exotic";

async function toCard(
  row: Vehicle & {
    dealer_name?: string;
    dealer_city?: string;
    dealer_province?: string;
    gallery_allowed?: boolean;
  },
  settings?: Awaited<ReturnType<typeof loadQuoteSettingsAsync>>,
): Promise<VehicleCard> {
  const qs = settings ?? (await loadQuoteSettingsAsync());
  const quote = calculatePublicLease(Number(row.price_cents), qs);
  const galleryAllowed = row.gallery_allowed !== false;
  const photos = galleryAllowed && parsePhotos(row.photo_urls).length
    ? parsePhotos(row.photo_urls)
    : [];
  const photographed =
    isPhotographedStudioTile(row) ||
    ((row.thumbnail_source || "") === "photographed" && !row.thumbnail_url);
  const thumb = photographed ? row.thumbnail_url || "data:image/jpeg;base64," : "";
  const httpPhotos = slimPhotoUrls(photos);
  return toPublicVehicleCard({
    ...row,
    gallery_allowed: galleryAllowed,
    thumbnail_url: publicTileUrl(row.id, thumb, row.tile_rev),
    price_cents: Number(row.price_cents),
    price_usd_cents: row.price_usd_cents == null ? null : Number(row.price_usd_cents),
    fx_rate: row.fx_rate == null ? null : Number(row.fx_rate),
    fx_date: isoDate(row.fx_date as string | Date | null | undefined) || null,
    mileage: Number(row.mileage),
    year: Number(row.year),
    is_premium: Boolean(row.is_premium),
    dealer_listing_url: normalizeDealerListingUrl(row.dealer_listing_url || ""),
    monthly_payment_cents: quote.monthlyPaymentCents,
    specs: publicSpecsFromJson(row.specs_json),
    photos: httpPhotos,
    specs_json: "",
    photo_urls: "",
  });
}

export const bootstrapInventory = createServerFn({ method: "POST" }).handler(async () => {
  try {
    return { ...(await ensureSeededInventory()), mode: dbSource };
  } catch (err) {
    return {
      seeded: false as const,
      mode: "static" as const,
      error: err instanceof Error ? err.message : String(err),
    };
  }
});

const optionalSearchText = z.preprocess((value) => {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return value;
}, z.string().optional());

const inventoryPageInput = z
  .object({
    q: optionalSearchText,
    make: optionalSearchText,
    model: optionalSearchText,
    year: optionalSearchText,
    monthly: z
      .enum(["under-5000", "1000-1999", "2000-2999", "3000-3999", "4000-4999", "5000+"])
      .optional(),
    price: z.enum(["under-250000", "250000-399999", "400000-599999", "600000-999999", "1000000+"]).optional(),
    dealer: z.string().optional(),
    dealerId: z.string().optional(),
    minPrice: z.number().optional(),
    maxPrice: z.number().optional(),
    bodyStyle: z.string().optional(),
    premiumOnly: z.boolean().optional(),
    sort: z.enum(["price_asc", "price_desc", "newest", "monthly", "mileage_asc"]).optional(),
    page: z.number().optional(),
    pageSize: z.number().optional(),
    tier: z.literal("A").optional(),
    slug: z.string().optional(),
    adSafe: z.boolean().optional(),
  })
  .optional();

function toPageInput(data: z.infer<typeof inventoryPageInput>): InventoryPageInput {
  const filters = data ?? {};
  return {
    q: filters.q,
    make: filters.make,
    model: filters.model,
    year: filters.year,
    monthly: filters.monthly as MonthlyRangeId | undefined,
    price: filters.price,
    dealer: filters.dealer || filters.dealerId,
    sort: (filters.sort as SortId | undefined) || "price_desc",
    page: filters.page,
    pageSize: filters.pageSize,
    tier: filters.tier,
    slug: filters.slug,
    adSafe: filters.adSafe,
  };
}

async function requestAdSafe(clientFlag?: boolean): Promise<boolean> {
  if (clientFlag) return true;
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { requestIsAdVisit } = await import("@/lib/analytics/attribution");
    const request = getRequest();
    if (!request) return false;
    const cookieHeader = request.headers.get("cookie");
    return (
      requestIsAdVisit({ url: request.url, cookieHeader }) ||
      requestIsAdVisit({ url: request.headers.get("referer") || "", cookieHeader })
    );
  } catch {
    return false;
  }
}

export const listVehicles = createServerFn({ method: "GET" })
  .validator((input: unknown) => inventoryPageInput.parse(input ?? {}))
  .handler(async ({ data }): Promise<InventoryPageResult> => {
    const input = toPageInput(data);
    input.adSafe = await requestAdSafe(input.adSafe);
    try {
      const [quoteSettings] = await Promise.all([loadQuoteSettingsAsync(), ensureShopperReady()]);
      const sql = await getSql();
      const candidates = await loadCachedShopperCandidates(() => loadShopperCandidates(sql));
      return await loadInventoryPage(
        sql,
        input,
        quoteSettings,
        (row) => toCard(row, quoteSettings),
        candidates,
      );
    } catch (err) {
      console.warn("[listVehicles] DB unavailable, static catalog:", err);
      const quoteSettings = await loadQuoteSettingsAsync();
      return pageCatalogFallback(listCatalogVehicles(quoteSettings), input);
    }
  });

export const getVehicleBySlug = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ slug: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    try {
      await ensureShopperReady();
      const sql = await getSql();
      const vehicleSelect = (studioPredicate: string) => `
        select ${CARD_COLUMNS}
        from vehicles v
        join dealerships d on d.id = v.dealership_id
        where v.slug = $1
          and v.status = 'active' and d.active = true and v.price_cents > 15000000
          and ${studioPredicate}
        limit 1
      `;
      let rows: Array<
        Vehicle & {
          dealer_name: string;
          dealer_city: string;
          dealer_province: string;
          gallery_allowed: boolean;
        }
      >;
      try {
        rows = await sql.query(vehicleSelect("coalesce(v.has_studio_thumb, false) = true"), [data.slug]);
      } catch {
        rows = await sql.query(
          vehicleSelect(
            "v.thumbnail_url like 'data:image/%' and coalesce(v.thumbnail_source, '') = 'photographed'",
          ),
          [data.slug],
        );
      }
      if (rows[0] && rowOnShopperGrid({ ...rows[0], thumbnail_url: "data:image/jpeg;base64," })) {
        return toCard({ ...rows[0], thumbnail_url: "data:image/jpeg;base64," });
      }
      return null;
    } catch {
      /* fall through */
    }
    return getCatalogVehicleBySlug(data.slug, await loadQuoteSettingsAsync());
  });

export const getAdSafeVehicleGate = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ slug: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    const adSafe = await requestAdSafe();
    if (!adSafe) return { adSafe: false as const, excluded: false as const };
    const vehicle = await getVehicleBySlug({ data: { slug: data.slug } });
    if (!vehicle) return { adSafe: true as const, excluded: false as const };
    const { isAdSafeExcluded } = await import("@/lib/leasing/ad-safe");
    return { adSafe: true as const, excluded: isAdSafeExcluded(vehicle) };
  });

/** Direct DB read for sitemap.xml — do not wrap this in a server-fn HTTP hop. */
export async function loadShopperVehicleSlugs(): Promise<string[]> {
  try {
    const sql = await getSql();
    await applyUsdCadPrices(sql);
    const rows = await sql<
      Vehicle & { dealer_name: string; dealer_city: string; dealer_province: string }
    >`
      select v.*, d.name as dealer_name, d.city as dealer_city, d.province as dealer_province
      from vehicles v
      join dealerships d on d.id = v.dealership_id
      where v.status = 'active' and d.active = true and v.price_cents > 15000000
        and v.thumbnail_url like 'data:image/%'
        and coalesce(v.thumbnail_source, '') = 'photographed'
      order by v.price_cents desc
    `;
    const seen = new Set<string>();
    const slugs: string[] = [];
    for (const row of rows.filter(rowOnShopperGrid)) {
      const slug = (row.slug || "").trim();
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      slugs.push(slug);
    }
    return slugs;
  } catch {
    return listCatalogVehicles(await loadQuoteSettingsAsync()).map((v) => v.slug);
  }
}

export const listShopperVehicleSlugs = createServerFn({ method: "GET" }).handler(async () => {
  return loadShopperVehicleSlugs();
});

export const listDealers = createServerFn({ method: "GET" }).handler(async () => {
  try {
    await ensureSeededInventory();
    const sql = await getSql();
    const dealers = await sql<{
      id: string;
      name: string;
      city: string;
      province: string;
      brands: string;
    }>`
      select d.id, d.name, d.city, d.province, d.brands
      from dealerships d
      where d.active = true
      order by d.name
    `;
    const vehicles = await sql<
      Vehicle & { dealer_name: string; dealer_city: string; dealer_province: string }
    >`
      select v.*, d.name as dealer_name, d.city as dealer_city, d.province as dealer_province
      from vehicles v
      join dealerships d on d.id = v.dealership_id
      where v.status = 'active' and d.active = true and v.price_cents > 15000000
        and v.thumbnail_url like 'data:image/%'
        and coalesce(v.thumbnail_source, '') = 'photographed'
    `;
    const counts = new Map<string, number>();
    for (const row of vehicles.filter(rowOnShopperGrid)) {
      counts.set(row.dealership_id, (counts.get(row.dealership_id) || 0) + 1);
    }
    return dealers
      .map((d) => ({ ...d, count: counts.get(d.id) || 0 }))
      .filter((d) => d.count > 0);
  } catch {
    return listCatalogDealerSummaries();
  }
});

export const getInventoryStats = createServerFn({ method: "GET" }).handler(async () => {
  try {
    await ensureSeededInventory();
    const sql = await getSql();
    await applyUsdCadPrices(sql);
    const shopperRows = await sql<
      Vehicle & { dealer_name: string; dealer_city: string; dealer_province: string }
    >`
      select v.*, d.name as dealer_name, d.city as dealer_city, d.province as dealer_province
      from vehicles v
      join dealerships d on d.id = v.dealership_id
      where v.status = 'active' and d.active = true and v.price_cents > 15000000
        and v.thumbnail_url like 'data:image/%'
        and coalesce(v.thumbnail_source, '') = 'photographed'
    `;
    const visible = shopperRows.filter(rowOnShopperGrid);
    const prices = visible.map((v) => Number(v.price_cents)).filter((n) => Number.isFinite(n));
    const dealerCount = await sql<{ dealers: number }>`
      select count(*)::int as dealers from dealerships where active = true
    `;
    const stats = [
      {
        total: visible.length,
        premium: visible.filter((v) => Boolean(v.is_premium)).length,
        dealers: Number(dealerCount[0]?.dealers ?? 0),
        min_price: prices.length ? Math.min(...prices) : 0,
        max_price: prices.length ? Math.max(...prices) : 0,
      },
    ];
    const last = await sql<{ value: string }>`
      select value from app_meta where key = 'last_crawl_at' limit 1
    `;
    const thumb = await sql<{ imagined: number; missing: number }>`
      select
        (select count(*)::int from vehicles where status = 'active'
          and thumbnail_url like 'data:image/%') as imagined,
        (select count(*)::int from vehicles where status = 'active'
          and (thumbnail_url is null
            or thumbnail_url = ''
            or thumbnail_url ~* 'imgen\\.x\\.ai|xai-tmp-imgen'
            or thumbnail_url not like 'data:image/%')) as missing
    `;
    const s = stats[0]!;
    return {
      total: Number(s.total),
      premium: Number(s.premium),
      dealers: Number(s.dealers),
      minPrice: Number(s.min_price),
      maxPrice: Number(s.max_price),
      lastCrawlAt: last[0]?.value ?? null,
      backend: dbSource,
      hasImagineKey: Boolean(process.env.XAI_API_KEY?.trim()),
      imaginedThumbs: Number(thumb[0]?.imagined ?? 0),
      missingThumbs: Number(thumb[0]?.missing ?? 0),
    };
  } catch {
    const list = listCatalogVehicles(await loadQuoteSettingsAsync());
    return {
      total: list.length,
      premium: list.filter((v) => v.is_premium).length,
      dealers: listCatalogDealerSummaries().length,
      minPrice: list.length ? Math.min(...list.map((v) => v.price_cents)) : 0,
      maxPrice: list.length ? Math.max(...list.map((v) => v.price_cents)) : 0,
      lastCrawlAt: null as string | null,
      backend: "static" as const,
      hasImagineKey: Boolean(process.env.XAI_API_KEY?.trim()),
      imaginedThumbs: 0,
      missingThumbs: list.length,
    };
  }
});

export const getVehicleGallery = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z
      .object({
        vehicleId: z.string().min(1),
        listingUrl: z.string().optional(),
        make: z.string().optional(),
        model: z.string().optional(),
        existingPhotos: z.array(z.string()).optional(),
        thumbnail: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    // Listing-only pool (no brand packs / Imagine data URIs / local seed art)
    const localPool = buildVehicleGalleryPool({
      thumbnail_url: data.thumbnail,
      photos: data.existingPhotos,
      make: data.make || "",
      model: data.model || "",
    });

    let live: string[] = [];
    let source = "local";
    let exterior = "";
    let interior = "";
    if (data.vehicleId) {
      try {
        await ensurePortalSchema();
        const sql = await getSql();
        const flag = await sql<{ gallery_allowed: boolean }>`
          select coalesce(d.gallery_allowed, true) as gallery_allowed
          from vehicles v
          join dealerships d on d.id = v.dealership_id
          where v.id = ${data.vehicleId}
          limit 1
        `;
        if (flag[0] && !flag[0].gallery_allowed) {
          return { photos: [], source: "gallery-gated", count: 0, vehicleId: data.vehicleId };
        }
      } catch {
        /* fall through to listing scrape */
      }
    }
    if (data.listingUrl?.startsWith("http")) {
      const scraped = await fetchListingGallery(data.listingUrl, { limit: 36 });
      if (scraped.photos.length) {
        live = scraped.photos;
        source = scraped.source;
        exterior = scraped.exterior || "";
        interior = scraped.interior || "";
      } else if (/^http-(404|410|451)$/.test(scraped.source) && data.vehicleId) {
        try {
          const { deleteVehicleIfListingDead } = await import("@/lib/crawler/dead-listings");
          const sql = await getSql();
          await deleteVehicleIfListingDead(sql, data.vehicleId, data.listingUrl, scraped.source);
        } catch {
          /* keep quote open; next crawl drops it */
        }
      }
    }

    // Live dealer VDP first — main shot stays index 0 (livery / stripes).
    const pool = live.length > 0 ? [...live, ...localPool] : localPool;
    const merged = listingPhotosInDealerOrder(pool, 12);

    if (live.length && merged.length && data.vehicleId) {
      try {
        const sql = await getSql();
        await sql`
          update vehicles
          set photo_urls = ${JSON.stringify(merged)},
              exterior_color = case when ${exterior} <> '' then ${exterior} else exterior_color end,
              interior_color = case when ${interior} <> '' then ${interior} else interior_color end,
              updated_at = now()
          where id = ${data.vehicleId}
        `;
        invalidateShopperCatalogCache();
      } catch {
        /* gallery persist is best-effort */
      }
    }

    return {
      photos: merged,
      source: live.length > 0 ? source : localPool.length ? "listing-photos" : "empty",
      count: merged.length,
      vehicleId: data.vehicleId,
    };
  });

export const submitLeaseQuote = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        vehicleId: z.string().min(1),
        customerName: z.string().min(1).max(120),
        firstName: z.string().max(60).optional(),
        lastName: z.string().max(60).optional(),
        customerEmail: z.string().email(),
        customerPhone: z.string().max(40).optional(),
        notes: z.string().max(1000).optional(),
        source: z.enum(["lease_quote", "apply_now", "dealer_application"]).optional(),
        termMonths: z.number().int().min(12).max(72).optional(),
        downPaymentRate: z.number().min(0).max(0.5).optional(),
        kmPerYear: z.number().int().min(6000).max(200000).optional(),
        application: z
          .object({
            firstName: z.string().max(60).optional(),
            lastName: z.string().max(60).optional(),
            address: z.string().max(200).optional(),
            city: z.string().max(80).optional(),
            province: z.string().max(40).optional(),
            postalCode: z.string().max(20).optional(),
            employer: z.string().max(120).optional(),
            occupation: z.string().max(120).optional(),
            annualIncome: z.string().max(40).optional(),
            sinLast4: z.string().max(4).optional(),
            consentCredit: z.boolean().optional(),
          })
          .optional(),
        attribution: z
          .object({
            firstTouch: z.record(z.string(), z.string()).nullable().optional(),
            lastTouch: z.record(z.string(), z.string()).nullable().optional(),
            expiresAt: z.string().optional(),
          })
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const source = data.source || "apply_now";
    const firstName = (data.firstName || data.application?.firstName || "").trim();
    const lastName = (data.lastName || data.application?.lastName || "").trim();
    const province = normalizeShopperProvince(data.application?.province);
    const publicSource = source === "apply_now" || source === "lease_quote";
    if (source === "apply_now") {
      if (!firstName || !lastName) {
        throw new Error("Legal first and last name are required");
      }
    }
    if (publicSource && !isLeaseProvince(province)) {
      throw new Error("Select your province");
    }
    const customerName =
      firstName && lastName ? `${firstName} ${lastName}` : data.customerName.trim();
    const application = data.application
      ? {
          ...data.application,
          ...(firstName ? { firstName } : {}),
          ...(lastName ? { lastName } : {}),
          ...(province ? { province } : {}),
        }
      : firstName || lastName || province
        ? {
            ...(firstName ? { firstName } : {}),
            ...(lastName ? { lastName } : {}),
            ...(province ? { province } : {}),
          }
        : undefined;
    const settings = {
      ...(await loadQuoteSettingsAsync()),
      ...(data.termMonths ? { termMonths: data.termMonths } : {}),
      ...(typeof data.downPaymentRate === "number"
        ? { downPaymentRate: data.downPaymentRate }
        : {}),
      ...(typeof data.kmPerYear === "number" ? { kmPerYear: data.kmPerYear } : {}),
    };
    let vehicleLabel = "";
    let dealerName = "";
    let dealerSlug = "";
    let dealerEmail = "";
    let dealerCity = "";
    let dealerProvince = "";
    let priceCents = 0;
    let year = "";
    let make = "";
    let model = "";
    let trim = "";
    let vin = "";
    let stock = "";
    let image = "";

    try {
      await ensurePortalSchema();
      const sql = await getSql();
      await applyUsdCadPrices(sql);
      const rows = await sql<
        Vehicle & {
          dealer_name: string;
          dealer_city: string;
          dealer_province: string;
          dealer_email: string;
        }
      >`
        select v.*, d.name as dealer_name, d.city as dealer_city, d.province as dealer_province,
               coalesce(d.contact_email, '') as dealer_email
        from vehicles v
        join dealerships d on d.id = v.dealership_id
        where v.id = ${data.vehicleId}
        limit 1
      `;
      if (rows[0]) {
        const v = rows[0];
        priceCents = Number(v.price_cents);
        vehicleLabel = [v.year, v.make, v.model, v.trim].filter(Boolean).join(" ");
        dealerName = v.dealer_name;
        dealerSlug = v.dealership_id;
        dealerEmail = v.dealer_email || "";
        dealerCity = v.dealer_city || "";
        dealerProvince = v.dealer_province || "";
        year = String(v.year || "");
        make = v.make || "";
        model = v.model || "";
        trim = v.trim || "";
        vin = v.vin || "";
        stock = v.stock_number || "";
        image = inventoryTileHandoffUrl(v.id, undefined, v.tile_rev);
      }
    } catch {
      /* static */
    }

    if (!priceCents) {
      const v = getCatalogVehicleById(data.vehicleId, settings);
      if (!v) throw new Error("Vehicle not found");
      priceCents = v.price_cents;
      vehicleLabel = [v.year, v.make, v.model, v.trim].filter(Boolean).join(" ");
      dealerName = v.dealer_name || "";
      dealerSlug = v.dealership_id || "";
      dealerCity = v.dealer_city || "";
      dealerProvince = v.dealer_province || "";
      year = String(v.year || "");
      make = v.make || "";
      model = v.model || "";
      trim = v.trim || "";
      vin = v.vin || "";
      stock = v.stock_number || "";
      image = inventoryTileHandoffUrl(v.id);
    }

    const quote = calculatePublicLease(priceCents, settings);
    if (!image) image = inventoryTileHandoffUrl(data.vehicleId);
    const handoff = await handoffLeaseToCrm({
      vehicleId: data.vehicleId,
      vehicleLabel,
      dealerName,
      dealerSlug,
      dealerEmail: "",
      dealerCity,
      dealerProvince,
      quote,
      customerName,
      firstName: firstName || undefined,
      lastName: lastName || undefined,
      customerEmail: data.customerEmail,
      customerPhone: data.customerPhone,
      notes: data.notes,
      source,
      application,
      year,
      make,
      model,
      trim,
      vin,
      stock,
      image,
      attribution: data.attribution,
    });

    try {
      await sendApplyLeadAlert({
        referenceId: handoff.referenceId,
        source,
        customerName,
        customerEmail: data.customerEmail,
        customerPhone: data.customerPhone || "",
        vehicleLabel,
        dealerName,
        stock,
        vin,
        province: province || "",
        priceCents,
        termMonths: quote.termMonths,
        kmPerYear: quote.kmPerYear,
        downPaymentCents: quote.downPaymentCents,
        monthlyCents: quote.monthlyPaymentCents,
        notes: data.notes || "",
        crmOk: handoff.ok,
        crmQueued: handoff.queued,
        attribution: data.attribution,
      });
    } catch (err) {
      console.warn("[apply-alert] staff email failed", err);
    }

    return {
      leadId: handoff.referenceId,
      quote,
      vehicleLabel,
      handoff,
    };
  });

export const getCrmLeads = createServerFn({ method: "GET" }).handler(async () => {
  return [] as const;
});

export const setLeadStatus = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        id: z.number().int().positive(),
        status: z.enum(["new", "contacted", "qualified", "won", "lost"]),
      })
      .parse(input),
  )
  .handler(async () => {
    return { ok: false as const, message: "CRM lives in a separate project." };
  });

export const triggerCrawl = createServerFn({ method: "POST" }).handler(async () => {
  return runInventoryCrawl({ forceIncludeAll: false, generateThumbs: true });
});

export const triggerImagineThumbs = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        limit: z.number().int().min(1).max(24).optional(),
        force: z.boolean().optional(),
        match: z.string().min(2).max(80).optional(),
        dealer: z.string().min(2).max(64).optional(),
      })
      .optional()
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    return generateMissingImagineThumbs({
      limit: data?.limit ?? 3,
      force: data?.force ?? false,
      match: data?.match,
      dealer: data?.dealer,
    });
  });

export type NewExoticLandingPayload = NewExoticLandingSelection<VehicleCard> & {
  quoteSettings: Awaited<ReturnType<typeof loadQuoteSettingsAsync>>;
};

export const getNewExoticLanding = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z
      .object({
        brand: z.string().optional(),
        model: z.string().optional(),
        utm_term: z.string().optional(),
        adSafe: z.boolean().optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }): Promise<NewExoticLandingPayload> => {
    const quoteSettings = await loadQuoteSettingsAsync();
    const brand = parseBrandParam(data.brand || "");
    const modelHit = parseNewExoticModelParam(data.model || data.utm_term || "", brand);
    const resolvedBrand = brand || modelHit?.brand || "";
    const empty = selectNewExoticLanding<VehicleCard>({
      cars: [],
      brand: resolvedBrand,
      model: modelHit?.model || "",
    });
    try {
      await ensureShopperReady();
      const sql = await getSql();
      const adSafe = await requestAdSafe(data.adSafe);
      const { loadShopperCandidates, loadCardsByIds } = await import("./shopper-inventory");
      const { loadCachedShopperCandidates } = await import("./shopper-cache");
      const { filterAdSafeListings } = await import("./ad-safe");
      let catalog = filterAdSafeListings(
        await loadCachedShopperCandidates(() => loadShopperCandidates(sql)),
        adSafe,
      );
      // Local preview can crawl listings before studio tiles exist. Production
      // already has a studio catalog, so this path stays off there.
      let photoFallback = false;
      if (!catalog.length) {
        const { isShopperEligible } = await import("./screening");
        const { listingHasActualDealerPhotos, isPlaceholderListing } = await import("@/lib/imagine/thumb-source");
        const rows = await sql.query<{
          id: string;
          year: number;
          make: string;
          model: string;
          trim: string;
          mileage: number;
          price_cents: number;
          currency: string;
          description: string;
          specs_json: string;
          photo_urls: string;
          dealer_listing_url: string;
          slug: string;
        }>(
          `select v.id, v.year, v.make, v.model, v.trim, v.mileage, v.price_cents, v.currency,
                  v.description, v.specs_json, v.photo_urls, v.dealer_listing_url, v.slug
           from vehicles v
           join dealerships d on d.id = v.dealership_id
           where v.status = 'active' and d.active = true and v.price_cents > $1`,
          [15000000],
        );
        catalog = filterAdSafeListings(
          rows.filter((row) => {
            if (!isShopperEligible(row)) return false;
            return listingHasActualDealerPhotos(parsePhotos(row.photo_urls || ""), {
              placeholder: isPlaceholderListing(row.specs_json),
            });
          }),
          adSafe,
        ) as typeof catalog;
        photoFallback = catalog.length > 0;
      }
      const cards = (
        await loadCardsByIds(
          sql,
          catalog.map((row) => row.id),
          (row) => toCard(row, quoteSettings),
        )
      ).map((card) =>
        photoFallback && !card.thumbnail_url && card.photos[0]
          ? { ...card, thumbnail_url: card.photos[0] }
          : card,
      );
      return {
        ...selectNewExoticLanding({
          cars: cards,
          brand: resolvedBrand,
          model: modelHit?.model || "",
        }),
        quoteSettings,
      };
    } catch (err) {
      console.warn("[getNewExoticLanding] DB unavailable:", err);
      return { ...empty, quoteSettings };
    }
  });

export const getRecentCrawlRuns = createServerFn({ method: "GET" }).handler(async () => {
  try {
    await ensureSeededInventory();
    const sql = await getSql();
    return sql<{
      id: number;
      started_at: string;
      finished_at: string | null;
      status: string;
      dealers_scanned: number;
      listings_found: number;
      added: number;
      updated: number;
      removed: number;
      error_message: string | null;
    }>`
      select * from crawl_runs order by id desc limit 10
    `;
  } catch {
    return [] as const;
  }
});
