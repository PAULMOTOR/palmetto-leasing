/**
 * Admin Renders tab — list studio tiles and replace one at a time.
 * Never runs on page load; crawl only fills brand-new cars with no tile.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { generateVehicleThumbById } from "@/lib/imagine/batch-thumbs";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import { parsePhotos, parseSpecs } from "@/lib/leasing/types";
import { listingPhotosInDealerOrder, normalizeGalleryUrls, upgradeImageUrl } from "@/lib/leasing/gallery";
import { parseTilePicks } from "@/lib/imagine/photo-pick";
import { STUDIO_PROMPT_REV, THREE_QUARTER_PROMPT_REV } from "@/lib/imagine/thumb-prompt";
import { agreeingQcStatus } from "@/lib/imagine/tile-qc-policy";
import { studioTilePath } from "@/lib/leasing/thumb-url";
import { screeningFromVehicle, type ScreeningTier } from "@/lib/leasing/screening";

export type AdminRenderRow = {
  id: string;
  title: string;
  dealerName: string;
  dealershipId: string;
  year: number;
  make: string;
  model: string;
  priceCents: number;
  mileage: number;
  hasStudio: boolean;
  inferred: boolean;
  hasListingPhoto: boolean;
  tileUrl: string;
  updatedAt: string;
  tileRev: number;
  promptRev: string;
  stale: boolean;
  tileQc: string;
  tileQcReason: string;
  tileQcAction: string;
  tileQcAttempt: string;
  preview34Url: string;
  preview34Qc: string;
  preview34Reason: string;
  canRevertTile: boolean;
  tileNeeds: string;
  screeningTier: ScreeningTier;
  screeningReason: string;
  gallery: string[];
  picks: {
    fingerprint: string;
    spoiler: string;
    front?: { url: string; confidence: number; quality: number; band: string; source: string; reason?: string };
    rear?: { url: string; confidence: number; quality: number; band: string; source: string; spoiler?: string; reason?: string };
    seats?: { url: string; confidence: number; quality: number; band: string; source: string; reason?: string };
  } | null;
};

function previewField(raw: string | undefined, key: "qc" | "reason" | "updatedAt"): string {
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw) as { qc?: string; reason?: string; updatedAt?: string };
    return String(parsed[key] || "");
  } catch {
    return "";
  }
}

export const listAdminRenders = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ token: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    if (data.token !== "admin-ok") throw new Error("Unauthorized");
    await ensurePortalSchema();
    const sql = await getSql();
    const { sweepDeadListings } = await import("@/lib/crawler/dead-listings");
    void sweepDeadListings(sql, { limit: 40, concurrency: 6 }).catch(() => {
      /* next Renders load / cron finishes the rotation */
    });
    const rows = await sql<{
      id: string;
      year: number;
      make: string;
      model: string;
      trim: string;
      price_cents: number;
      mileage: number;
      thumbnail_url: string;
      thumbnail_source: string;
      photo_urls: string;
      updated_at: string;
      tile_rev: number | null;
      dealer_name: string;
      dealership_id: string;
      specs_json: string;
      slug: string;
      description: string;
      dealer_listing_url: string;
    }>`
      select v.id, v.year, v.make, v.model, v.trim, v.price_cents, v.mileage,
             v.thumbnail_url, coalesce(v.thumbnail_source, '') as thumbnail_source,
             v.photo_urls, v.updated_at::text as updated_at, coalesce(v.tile_rev, 1) as tile_rev,
             d.name as dealer_name,
             v.dealership_id, v.specs_json, v.slug, v.description, v.dealer_listing_url
      from vehicles v
      join dealerships d on d.id = v.dealership_id
      where v.status = 'active' and d.active = true
        and v.dealer_listing_url like 'http%'
        and coalesce(v.last_seen_at, v.updated_at) > now() - interval '7 days'
      order by v.price_cents desc
    `;
    return rows.map((r) => {
      const updatedAt = r.updated_at || "";
      const tileRev = Math.max(1, Number(r.tile_rev) || 1);
      const hasStudio = (r.thumbnail_url || "").startsWith("data:image/");
      const listingPhotos = listingPhotosInDealerOrder(parsePhotos(r.photo_urls || ""), 24);
      const dealerPhoto =
        listingPhotos.map(upgradeImageUrl).find((u) => /^https?:\/\//i.test(u)) ||
        (/^https?:\/\//i.test(r.thumbnail_url || "") ? upgradeImageUrl(r.thumbnail_url) : "");
      const hasListingPhoto = Boolean(dealerPhoto);
      const specs = parseSpecs(r.specs_json || "{}");
      const promptRev = specs.imagineRev || "";
      const screening = screeningFromVehicle(r);
      return {
        id: r.id,
        title: vehicleDisplayTitle(r),
        dealerName: r.dealer_name,
        dealershipId: r.dealership_id,
        year: Number(r.year),
        make: r.make,
        model: r.model,
        priceCents: Number(r.price_cents),
        mileage: Number(r.mileage),
        hasStudio,
        inferred: hasStudio && r.thumbnail_source === "inferred",
        hasListingPhoto,
        tileUrl: hasStudio ? studioTilePath(r.id, tileRev) : dealerPhoto,
        updatedAt,
        tileRev,
        promptRev,
        stale: hasStudio && promptRev !== STUDIO_PROMPT_REV && promptRev !== THREE_QUARTER_PROMPT_REV,
        tileQc: agreeingQcStatus(specs.tileQc || "", specs.tileQcReason || ""),
        tileQcReason: specs.tileQcReason || "",
        tileQcAction: specs.tileQcAction || "",
        tileQcAttempt: specs.tileQcAttempt || "",
        preview34Url: specs.preview34
          ? `/api/admin/preview-34?id=${encodeURIComponent(r.id)}&token=admin-ok&v=${encodeURIComponent(previewField(specs.preview34, "updatedAt"))}`
          : "",
        preview34Qc: previewField(specs.preview34, "qc"),
        preview34Reason: previewField(specs.preview34, "reason"),
        canRevertTile: Boolean(specs.previousTileJson),
        tileNeeds: specs.tileNeeds || "",
        screeningTier: screening.tier,
        screeningReason: screening.reason,
        gallery: normalizeGalleryUrls(parsePhotos(r.photo_urls || "")).slice(0, 24),
        picks: parseTilePicks(specs.tilePickJson),
      } satisfies AdminRenderRow;
    });
  });

export const rerenderVehicleThumb = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z.object({ token: z.string().min(1), vehicleId: z.string().min(1).max(160) }).parse(input),
  )
  .handler(async ({ data }) => {
    if (data.token !== "admin-ok") throw new Error("Unauthorized");
    return generateVehicleThumbById(data.vehicleId);
  });
