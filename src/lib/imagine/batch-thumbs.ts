/**
 * Generate Imagine studio tiles.
 * Default: any live car that still shows a dealer photo (not a data:image studio tile).
 */
import { getSql } from "@/lib/db";
import { generateVehicleThumbnail } from "./generate-thumb";
import { isEphemeralImagineUrl, isStudioThumbUrl } from "./persist-image";
import { parsePhotos, parseSpecs } from "@/lib/leasing/types";
import { selectImagineRefs, listingPhotosInDealerOrder } from "@/lib/leasing/gallery";
import { mergeLiveGallery } from "@/lib/leasing/fetch-listing-gallery";
import {
  isPlaceholderListing,
  listingHasActualDealerPhotos,
} from "@/lib/imagine/thumb-source";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import { STUDIO_PROMPT_REV } from "./thumb-prompt";
import { pickImagineBatch, pickOneDealerImagineBatch } from "./queue";
import { imagineMaxPerCrawl } from "./tile-queue-rank";
import { formatPixelFailure, scoreTileDataUri } from "./tile-pixels";
import { qcReasonLooksFailed, realFailureReason } from "./tile-qc-policy";
import { scheduleTilePrebuild } from "@/lib/images/prebuild.server";

async function writeStudioTile(
  sql: Awaited<ReturnType<typeof getSql>>,
  opts: { id: string; url: string; source: string; specs: string },
): Promise<number> {
  const rows = await sql<{ tile_rev: number }>`
    update vehicles
    set thumbnail_url = ${opts.url},
        thumbnail_source = ${opts.source},
        specs_json = ${opts.specs},
        tile_rev = coalesce(tile_rev, 0) + 1,
        updated_at = now()
    where id = ${opts.id}
    returning tile_rev
  `;
  const tileRev = Number(rows[0]?.tile_rev || 1);
  const incoming = parseSpecs(opts.specs);
  const specs = {
    ...incoming,
    tileQcRev: String(tileRev),
    tileQcPending: incoming.tileQc === "pending" || incoming.tileQcPending === "1" ? "1" : "",
  };
  await sql`
    update vehicles set specs_json = ${JSON.stringify(specs)} where id = ${opts.id}
  `;
  scheduleTilePrebuild(opts.id);
  return tileRev;
}

export async function generateMissingImagineThumbs(opts?: {
  limit?: number;
  force?: boolean;
  /** Case-insensitive substring against year/make/model/trim. */
  match?: string;
  /** Exact dealership id. Required when force-re-rendering existing tiles. */
  dealer?: string;
}): Promise<{
  attempted: number;
  succeeded: number;
  skipped: number;
  rejected: number;
  remaining: number;
  errors: string[];
  hasApiKey: boolean;
  dealer?: string;
  rev: string;
}> {
  const empty = {
    attempted: 0,
    succeeded: 0,
    skipped: 0,
    rejected: 0,
    remaining: 0,
    errors: [] as string[],
    hasApiKey: false,
    rev: STUDIO_PROMPT_REV,
  };
  const hasApiKey = Boolean(process.env.XAI_API_KEY?.trim());
  if (!hasApiKey) {
    return { ...empty, errors: ["XAI_API_KEY is not set on this deployment"] };
  }

  const force = Boolean(opts?.force);
  const match = opts?.match?.trim() || "";
  const dealer = (opts?.dealer || "").trim().toLowerCase();
  if (dealer && !/^[a-z0-9-]{2,64}$/i.test(dealer)) {
    return { ...empty, hasApiKey: true, errors: ["Invalid dealer"] };
  }
  if (force && !dealer && !match) {
    return {
      ...empty,
      hasApiKey: true,
      errors: ["Pick a dealer — refusing to re-render the whole catalog"],
    };
  }
  const limit = Math.min(opts?.limit ?? imagineMaxPerCrawl(), 24);

  const sql = await getSql();
  await ensurePortalSchema();
  const like = match ? `%${match}%` : "";
  const rowType = {} as {
    id: string;
    year: number;
    make: string;
    model: string;
    trim: string;
    exterior_color: string;
    interior_color: string;
    body_style: string;
    thumbnail_url: string;
    photo_urls: string;
    dealership_id: string;
    dealer_listing_url: string;
    thumbnail_source: string;
    specs_json: string;
    price_cents: number;
  };
  void rowType;
  const clauses = ["status = 'active'"];
  const params: unknown[] = [];
  if (dealer) {
    params.push(dealer);
    clauses.push(`dealership_id = $${params.length}`);
  }
  if (like) {
    params.push(like);
    const p = `$${params.length}`;
    clauses.push(
      `(make ilike ${p} or model ilike ${p} or coalesce(trim, '') ilike ${p} or (cast(year as text) || ' ' || make || ' ' || model || ' ' || coalesce(trim, '')) ilike ${p})`,
    );
  }
  const cap = dealer || match ? 80 : 800;
  params.push(cap);
  const rows = await sql.query<typeof rowType>(
    `select id, year, make, model, trim, exterior_color, interior_color, body_style,
            thumbnail_url, photo_urls, price_cents, dealership_id,
            coalesce(dealer_listing_url, '') as dealer_listing_url,
            coalesce(thumbnail_source, '') as thumbnail_source, specs_json, price_cents
     from vehicles
     where ${clauses.join(" and ")}
     order by price_cents desc
     limit $${params.length}`,
    params,
  );

  const withRefs = rows.filter((r) => {
    const photos = parsePhotos(r.photo_urls);
    return (
      photos.some((p) => /^https?:\/\//i.test(p) && !isEphemeralImagineUrl(p)) ||
      (/^https?:\/\//i.test(r.thumbnail_url || "") && !isEphemeralImagineUrl(r.thumbnail_url))
    );
  });

  // Missing tiles always render. Stale studio tiles (wrong rev) only when a
  // dealer or match is in hand — never a catalog-wide rewrite.
  const needsRender = withRefs.filter((r) => {
    const specs = parseSpecs(r.specs_json || "{}");
    if (specs.imagineSkip === "1") return false;
    const fails = Number(specs.imagineQaFails || 0);
    if (fails >= 3) return false;
    const studio = isStudioThumbUrl(r.thumbnail_url);
    const current = specs.imagineRev === STUDIO_PROMPT_REV;
    const placeholder = isPlaceholderListing(r.specs_json);
    const actual = listingHasActualDealerPhotos(parsePhotos(r.photo_urls), {
      placeholder,
      source: specs.source,
    });
    if (placeholder && !force) return false;
    if (!force && studio && current && specs.imagineQa !== "fail" && r.thumbnail_source === "photographed") {
      return false;
    }
    if (!studio) return actual || Boolean(r.dealer_listing_url);
    if (force || match || dealer) return true;
    if (r.thumbnail_source !== "inferred") return false;
    return actual;
  });

  const sorted = needsRender.slice().sort((a, b) => {
    const fa = Number(parseSpecs(a.specs_json).imagineQaFails || 0);
    const fb = Number(parseSpecs(b.specs_json).imagineQaFails || 0);
    return fa - fb;
  });
  // Explicit dealer/match stays on that set. Catalog-wide: Tier A, then price.
  const need =
    dealer || match ? sorted.slice(0, limit) : pickImagineBatch(sorted, limit);

  await Promise.all(
    need.map(async (r) => {
      const photos = parsePhotos(r.photo_urls);
      const merged = await mergeLiveGallery(photos, r.dealer_listing_url, { timeoutMs: 8_000 });
      if (merged.join("\0") === photos.join("\0")) return;
      r.photo_urls = JSON.stringify(merged);
      await sql`
        update vehicles
        set photo_urls = ${r.photo_urls}, updated_at = now()
        where id = ${r.id}
      `;
    }),
  );

  let succeeded = 0;
  let skipped = 0;
  let rejected = 0;
  const errors: string[] = [];

  for (const r of need) {
    const photos = parsePhotos(r.photo_urls);
    const placeholder = isPlaceholderListing(r.specs_json);
    const actual = listingHasActualDealerPhotos(photos, {
      placeholder,
      source: parseSpecs(r.specs_json).source,
    });
    const pool = [
      ...photos,
      ...(r.thumbnail_url?.startsWith("http") && !isEphemeralImagineUrl(r.thumbnail_url)
        ? [r.thumbnail_url]
        : []),
    ];
    if (!selectImagineRefs(pool, { limit: 1 }).length) {
      skipped += 1;
      continue;
    }
    if (!actual) {
      skipped += 1;
      continue;
    }

    try {
      const imag = await generateVehicleThumbnail({
        car: {
          year: Number(r.year),
          make: r.make,
          model: r.model,
          trim: r.trim,
          exteriorColor: r.exterior_color,
          interiorColor: r.interior_color,
          bodyStyle: r.body_style,
        },
        referencePhotoUrls: pool,
        listingPhotosArePlaceholder: false,
        storedPicks: parseSpecs(r.specs_json).tilePickJson,
        liveTileUrl: r.thumbnail_url || undefined,
      });

      if (imag.ok && imag.url && isStudioThumbUrl(imag.url)) {
        const source = imag.source || (actual && imag.mode === "edit" ? "photographed" : "inferred");
        const specs = stampImagineSpecs(r.specs_json, {
          imagineRev: STUDIO_PROMPT_REV,
          imagineQa: "pass",
          tileQc: imag.tileQc || "pass",
          tileQcReason: imag.tileQcReason || imag.qa || "pass",
          tileQcAction: imag.tileQcAction || "pass",
          tileQcPending: imag.tileQc === "pending" ? "1" : "",
          ...(imag.picks ? { tilePickJson: JSON.stringify(imag.picks) } : {}),
        });
        await writeStudioTile(sql, { id: r.id, url: imag.url, source, specs });
        succeeded += 1;
      } else if (imag.mode === "rejected") {
        rejected += 1;
        const prev = Number(parseSpecs(r.specs_json).imagineQaFails || 0) + 1;
        const specs = stampImagineSpecs(r.specs_json, {
          imagineQa: "fail",
          imagineQaFails: String(prev),
        });
        await sql`
          update vehicles set specs_json = ${specs}, updated_at = now()
          where id = ${r.id}
        `;
        errors.push(`${r.make} ${r.model}: ${imag.error || "QA rejected"}`);
      } else {
        errors.push(`${r.make} ${r.model}: ${imag.error || "no studio image"}`);
        if (imag.picks || imag.tileNeeds) {
          const specs = stampImagineSpecs(r.specs_json, {
            ...(imag.picks ? { tilePickJson: JSON.stringify(imag.picks) } : {}),
            ...(imag.tileNeeds ? { tileNeeds: imag.tileNeeds } : {}),
          });
          await sql`update vehicles set specs_json = ${specs}, updated_at = now() where id = ${r.id}`;
        }
        const httpPhotos = pool.filter((p) => /^https?:\/\//i.test(p));
        const autoscoutOnly =
          httpPhotos.length > 0 &&
          httpPhotos.every((p) => /autoscout24\.net\/listing-images/i.test(p));
        if (/download a listing photo/i.test(imag.error || "") || autoscoutOnly) {
          const specs = stampImagineSpecs(r.specs_json, { imagineSkip: "1" });
          await sql`
            update vehicles set specs_json = ${specs}, updated_at = now()
            where id = ${r.id}
          `;
        }
      }
    } catch (err) {
      errors.push(
        `${r.make} ${r.model}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 200),
      );
    }
  }

  const remaining = Math.max(0, needsRender.length - succeeded);

  return {
    attempted: need.length,
    succeeded,
    skipped,
    rejected,
    remaining,
    errors: errors.slice(0, 12),
    hasApiKey: true,
    dealer: dealer || undefined,
    rev: STUDIO_PROMPT_REV,
  };
}

/** Replace one vehicle's studio tile. Does not run on crawl or page load. */
export async function generateVehicleThumbById(vehicleId: string): Promise<{
  ok: boolean;
  hasApiKey: boolean;
  error?: string;
  updatedAt?: string;
  tileRev?: number;
  source?: "photographed" | "inferred";
  tileQc?: string;
  tileQcReason?: string;
  tileNeeds?: string;
}> {
  const hasApiKey = Boolean(process.env.XAI_API_KEY?.trim());
  if (!hasApiKey) {
    return { ok: false, hasApiKey: false, error: "XAI_API_KEY is not set on this deployment" };
  }
  const id = vehicleId.trim();
  if (!id) return { ok: false, hasApiKey: true, error: "Missing vehicle" };

  const sql = await getSql();
  await ensurePortalSchema();
  const rows = await sql<{
    id: string;
    year: number;
    make: string;
    model: string;
    trim: string;
    exterior_color: string;
    interior_color: string;
    body_style: string;
    slug: string;
    thumbnail_url: string;
    thumbnail_source: string;
    tile_rev: number | null;
    photo_urls: string;
    dealer_listing_url: string;
    specs_json: string;
    dealer_name: string;
  }>`
    select v.id, v.slug, v.year, v.make, v.model, v.trim, v.exterior_color, v.interior_color, v.body_style,
           v.thumbnail_url, coalesce(v.thumbnail_source, '') as thumbnail_source, coalesce(v.tile_rev, 1) as tile_rev,
           v.photo_urls, v.dealer_listing_url, v.specs_json, d.name as dealer_name
    from vehicles v
    join dealerships d on d.id = v.dealership_id
    where v.id = ${id} and v.status = 'active'
    limit 1
  `;
  const r = rows[0];
  if (!r) return { ok: false, hasApiKey: true, error: "Vehicle not found" };

  const stored = parsePhotos(r.photo_urls);
  const thumbHttp =
    r.thumbnail_url?.startsWith("http") && !isEphemeralImagineUrl(r.thumbnail_url)
      ? [r.thumbnail_url]
      : [];
  let photos = [...stored, ...thumbHttp];
  // Gallery prefetch runs in the crawler and sweep. The render uses the stored photos.
  const ordered = listingPhotosInDealerOrder(photos, 24);
  if (selectImagineRefs(ordered, { limit: 1 }).length === 0) {
    return {
      ok: false,
      hasApiKey: true,
      error: "No listing photos to render from (chrome/stock skipped)",
    };
  }

  if (ordered.length) {
    await sql`
      update vehicles
      set photo_urls = ${JSON.stringify(ordered)},
          updated_at = now()
      where id = ${r.id}
    `;
  }

  const imag = await generateVehicleThumbnail({
    car: {
      year: Number(r.year),
      make: r.make,
      model: r.model,
      trim: r.trim,
      exteriorColor: r.exterior_color,
      interiorColor: r.interior_color,
      bodyStyle: r.body_style,
    },
    referencePhotoUrls: ordered,
    listingPhotosArePlaceholder: false,
    storedPicks: parseSpecs(r.specs_json).tilePickJson,
    liveTileUrl: r.thumbnail_url || undefined,
    vehicle: { id: r.id, slug: r.slug, dealer: r.dealer_name, listingUrl: r.dealer_listing_url },
  });
  if (!imag.ok || !imag.url || !isStudioThumbUrl(imag.url)) {
    const reason = realFailureReason(imag.qa || imag.error || "re-render failed");
    const specs = stampFailedRerender(r.specs_json, r.thumbnail_url, reason, {
      ...(imag.picks ? { tilePickJson: JSON.stringify(imag.picks) } : {}),
      ...(imag.tileNeeds ? { tileNeeds: imag.tileNeeds } : {}),
    });
    await sql`update vehicles set specs_json = ${specs}, updated_at = now() where id = ${r.id}`;
    return {
      ok: false,
      hasApiKey: true,
      error: imag.error || "Imagine returned no studio image",
      tileQc: "fail",
      tileQcReason: reason,
      tileNeeds: imag.tileNeeds || "",
    };
  }

  const now = new Date().toISOString();
  const specs = stampImagineSpecs(r.specs_json, {
    imagineRev: STUDIO_PROMPT_REV,
    imagineQa: "pass",
    tileQc: imag.tileQc || "pass",
    tileQcReason: imag.tileQcReason || imag.qa || "pass",
    tileQcAction: imag.tileQcAction || "pass",
    tileQcPending: imag.tileQc === "pending" ? "1" : "",
    previousTileJson: snapshotPreviousTile(r),
    tileRerender: "",
    ...(imag.picks ? { tilePickJson: JSON.stringify(imag.picks) } : {}),
  });
  const tileRev = await writeStudioTile(sql, {
    id: r.id,
    url: imag.url,
    source: "photographed",
    specs,
  });
  return {
    ok: true,
    hasApiKey: true,
    updatedAt: now,
    tileRev,
    source: "photographed",
    tileQc: imag.tileQc || "pass",
    tileQcReason: imag.tileQcReason || imag.qa || "pass",
  };
}

function isJpegDataUri(s: string): boolean {
  return (
    typeof s === "string" &&
    s.length > 800 &&
    s.length < 900_000 &&
    /^data:image\/jpe?g;base64,/i.test(s)
  );
}

export async function generateVehicleThumbFromUploads(
  vehicleId: string,
  uploads: { front: string; rear: string; interior?: string },
): Promise<{
  ok: boolean;
  hasApiKey: boolean;
  error?: string;
  updatedAt?: string;
  tileRev?: number;
  source?: "photographed" | "inferred";
  tileQc?: string;
  tileQcReason?: string;
}> {
  const hasApiKey = Boolean(process.env.XAI_API_KEY?.trim());
  if (!hasApiKey) {
    return { ok: false, hasApiKey: false, error: "XAI_API_KEY is not set on this deployment" };
  }
  if (!isJpegDataUri(uploads.front) || !isJpegDataUri(uploads.rear)) {
    return { ok: false, hasApiKey: true, error: "Need JPEG uploads for Front 3/4 and Rear 3/4" };
  }
  if (uploads.interior && !isJpegDataUri(uploads.interior)) {
    return { ok: false, hasApiKey: true, error: "Seats upload must be a JPEG" };
  }

  const sql = await getSql();
  await ensurePortalSchema();
  const rows = await sql<{
    id: string;
    year: number;
    make: string;
    model: string;
    trim: string;
    exterior_color: string;
    interior_color: string;
    body_style: string;
    thumbnail_url: string;
    thumbnail_source: string;
    tile_rev: number | null;
    specs_json: string;
  }>`
    select id, year, make, model, trim, exterior_color, interior_color, body_style, thumbnail_url,
           coalesce(thumbnail_source, '') as thumbnail_source, coalesce(tile_rev, 1) as tile_rev, specs_json
    from vehicles
    where id = ${vehicleId.trim()} and status = 'active'
    limit 1
  `;
  const r = rows[0];
  if (!r) return { ok: false, hasApiKey: true, error: "Vehicle not found" };

  const imag = await generateVehicleThumbnail({
    car: {
      year: Number(r.year),
      make: r.make,
      model: r.model,
      trim: r.trim,
      exteriorColor: r.exterior_color,
      interiorColor: r.interior_color,
      bodyStyle: r.body_style,
    },
    identityDataUris: uploads,
    listingPhotosArePlaceholder: false,
  });
  if (!imag.ok || !imag.url || !isStudioThumbUrl(imag.url)) {
    const reason = realFailureReason(imag.qa || imag.error || "re-render failed");
    const specs = stampFailedRerender(r.specs_json, r.thumbnail_url, reason);
    await sql`update vehicles set specs_json = ${specs}, updated_at = now() where id = ${r.id}`;
    return { ok: false, hasApiKey: true, error: imag.error || "Imagine returned no studio image", tileQc: "fail", tileQcReason: reason };
  }

  const now = new Date().toISOString();
  const specs = stampImagineSpecs(r.specs_json, {
    imagineRev: STUDIO_PROMPT_REV,
    imagineQa: "pass",
    tileQc: imag.tileQc || "pass",
    tileQcReason: imag.tileQcReason || imag.qa || "pass",
    tileQcAction: imag.tileQcAction || "pass",
    tileQcPending: imag.tileQc === "pending" ? "1" : "",
    previousTileJson: snapshotPreviousTile(r),
    tileRerender: "",
  });
  const tileRev = await writeStudioTile(sql, {
    id: r.id,
    url: imag.url,
    source: "photographed",
    specs,
  });
  return {
    ok: true,
    hasApiKey: true,
    updatedAt: now,
    tileRev,
    source: "photographed",
    tileQc: imag.tileQc || "pass",
    tileQcReason: imag.tileQcReason || imag.qa || "pass",
  };
}

/** Keep the displayed tile's QC label and reason in agreement after a failed re-render. */
export function stampFailedRerender(
  raw: string | null | undefined,
  thumbnailUrl: string,
  attemptReason: string,
  extra: Record<string, string> = {},
): string {
  const prev = parseSpecs(raw || "{}");
  const pixel = thumbnailUrl.startsWith("data:image/") ? scoreTileDataUri(thumbnailUrl) : null;
  const keptLive = prev.tileQc === "pass" || prev.tileQc === "pending" || Boolean(pixel?.ok);
  const previousPassReason =
    prev.tileQc === "pass" && prev.tileQcReason && !qcReasonLooksFailed(prev.tileQcReason)
      ? prev.tileQcReason
      : "kept previous tile";
  const attempt = realFailureReason(attemptReason);
  return stampImagineSpecs(raw, {
    ...extra,
    tileQc: keptLive ? (prev.tileQc === "pending" ? "pending" : "pass") : "fail",
    tileQcReason: keptLive ? previousPassReason : pixel ? formatPixelFailure(pixel) : "kept tile failed QC",
    tileQcAction: keptLive ? prev.tileQcAction || "pass" : "regenerate",
    tileQcAttempt: attempt,
  });
}

function snapshotPreviousTile(row: {
  thumbnail_url: string;
  thumbnail_source?: string;
  tile_rev?: number | null;
  specs_json: string;
}): string {
  if (!isStudioThumbUrl(row.thumbnail_url)) return "";
  const prev = parseSpecs(row.specs_json || "{}");
  return JSON.stringify({
    thumbnail: row.thumbnail_url || "",
    source: row.thumbnail_source || "",
    tileRev: Math.max(1, Number(row.tile_rev) || 1),
    imagineRev: prev.imagineRev || "",
    imagineQa: prev.imagineQa || "",
    tileQc: prev.tileQc || "",
    tileQcReason: prev.tileQcReason || "",
    tileQcAction: prev.tileQcAction || "",
    tileQcRev: prev.tileQcRev || "",
    tileQcPending: prev.tileQcPending || "",
  });
}

function stampImagineSpecs(
  raw: string | null | undefined,
  patch: Record<string, string>,
): string {
  const next = { ...parseSpecs(raw || "{}") };
  for (const [k, v] of Object.entries(patch)) {
    if (v) next[k] = v;
  }
  if (patch.imagineQa === "pass") {
    delete next.imagineQaFails;
    delete next.imagineSkip;
    delete next.tileQcAttempt;
    delete next.tileRerender;
    delete next.preview34;
  }
  if (patch.tileRerender === "") delete next.tileRerender;
  if (patch.previousTileJson === "") delete next.previousTileJson;
  return JSON.stringify(next);
}
