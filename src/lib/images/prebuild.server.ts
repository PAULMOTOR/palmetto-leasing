import { createHash } from "node:crypto";
import { getSql } from "@/lib/db";
import { imageIdentityKey, upgradeImageUrl } from "@/lib/leasing/gallery";
import { parsePhotos } from "@/lib/leasing/types";
import {
  GALLERY_MAIN_WIDTH,
  GALLERY_THUMB_WIDTH,
  TILE_WIDTHS,
  type DeliveryFormat,
} from "./delivery";
import {
  decodeDataUri,
  encodeGalleryDerivative,
  encodeTileDerivative,
  fingerprintBytes,
} from "./encode.server";
import {
  deleteVehicleDerivatives,
  galleryCacheKey,
  readDerivative,
  tileCacheKey,
  writeDerivative,
  type StoredDerivative,
} from "./store.server";

const FORMATS: DeliveryFormat[] = ["avif", "webp", "jpeg"];
const GALLERY_WIDTHS = [GALLERY_THUMB_WIDTH, GALLERY_MAIN_WIDTH] as const;
const MAX_GALLERY_BYTES = 20_000_000;

export function galleryPhotoKey(url: string): string {
  return createHash("sha256").update(imageIdentityKey(upgradeImageUrl(url))).digest("hex").slice(0, 16);
}

function listingPhotoHeaders(url: string): Record<string, string> {
  let referer = "https://www.palmettoleasing.com/";
  try {
    const host = new URL(url).hostname;
    if (/autoscout24|autotrader/i.test(host)) referer = "https://www.grandtouringautos.com/";
    if (/gclcars|dp-prod\.s3/i.test(host)) referer = "https://www.gclcars.ca/";
    if (/d2cmedia\.ca/i.test(host)) referer = "https://www.ferrariofalberta.com/";
  } catch {
    /* keep */
  }
  return {
    "user-agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    accept: "image/jpeg,image/webp,image/avif,image/*,*/*;q=0.8",
    referer,
  };
}

export async function fetchGalleryOriginal(url: string): Promise<Buffer | null> {
  const target = upgradeImageUrl(url);
  if (!/^https?:\/\//i.test(target)) return null;
  try {
    const res = await fetch(target, {
      headers: listingPhotoHeaders(target),
      signal: AbortSignal.timeout(20_000),
      redirect: "follow",
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 800 || buf.length > MAX_GALLERY_BYTES) return null;
    return buf;
  } catch {
    return null;
  }
}

export async function loadTileSource(vehicleId: string): Promise<{
  buffer: Buffer;
  rev: number;
  fingerprint: string;
} | null> {
  const sql = await getSql();
  const rows = await sql<{ thumbnail_url: string; tile_rev: number | null }>`
    select thumbnail_url, coalesce(tile_rev, 1) as tile_rev
    from vehicles
    where id = ${vehicleId} and status = 'active'
    limit 1
  `;
  const row = rows[0];
  const buffer = decodeDataUri(row?.thumbnail_url || "");
  if (!buffer) return null;
  return {
    buffer,
    rev: Math.max(1, Number(row?.tile_rev) || 1),
    fingerprint: fingerprintBytes(buffer),
  };
}

export async function getOrCreateTileDerivative(opts: {
  vehicleId: string;
  rev: number;
  width: number;
  format: DeliveryFormat;
  source?: Buffer;
  fingerprint?: string;
}): Promise<StoredDerivative | null> {
  const key = tileCacheKey(opts.vehicleId, opts.rev, opts.width, opts.format);
  const cached = await readDerivative(key);
  if (cached && (!opts.fingerprint || cached.sourceFingerprint === opts.fingerprint)) {
    return cached;
  }
  const source = opts.source ?? (await loadTileSource(opts.vehicleId))?.buffer;
  if (!source) return null;
  const fingerprint = opts.fingerprint || fingerprintBytes(source);
  const encoded = await encodeTileDerivative(source, opts.width, opts.format);
  if (!encoded) return null;
  await writeDerivative({
    cacheKey: key,
    kind: "tile",
    vehicleId: opts.vehicleId,
    variant: `v${opts.rev}`,
    width: opts.width,
    format: opts.format,
    contentType: encoded.contentType,
    buffer: encoded.buffer,
    sourceFingerprint: fingerprint,
  });
  return {
    buffer: encoded.buffer,
    contentType: encoded.contentType,
    byteLength: encoded.buffer.length,
    sourceFingerprint: fingerprint,
  };
}

export async function prebuildTileDerivatives(vehicleId: string): Promise<number> {
  const source = await loadTileSource(vehicleId);
  if (!source) return 0;
  await deleteVehicleDerivatives(vehicleId, "tile");
  let n = 0;
  for (const width of TILE_WIDTHS) {
    for (const format of FORMATS) {
      const made = await getOrCreateTileDerivative({
        vehicleId,
        rev: source.rev,
        width,
        format,
        source: source.buffer,
        fingerprint: source.fingerprint,
      });
      if (made) n += 1;
    }
  }
  return n;
}

export function scheduleTilePrebuild(vehicleId: string): void {
  void prebuildTileDerivatives(vehicleId).catch(() => undefined);
}

async function loadVehicleGalleryUrls(vehicleId: string): Promise<string[]> {
  const sql = await getSql();
  const rows = await sql<{ photo_urls: string }>`
    select photo_urls from vehicles where id = ${vehicleId} and status = 'active' limit 1
  `;
  return parsePhotos(rows[0]?.photo_urls || "[]")
    .map((u) => upgradeImageUrl(u))
    .filter((u) => /^https?:\/\//i.test(u));
}

export async function matchVehicleGalleryUrl(
  vehicleId: string,
  requested: string,
): Promise<string | null> {
  const want = imageIdentityKey(upgradeImageUrl(requested));
  if (!want) return null;
  const urls = await loadVehicleGalleryUrls(vehicleId);
  return urls.find((u) => imageIdentityKey(u) === want) || null;
}

export async function getOrCreateGalleryDerivative(opts: {
  vehicleId: string;
  originalUrl: string;
  width: number;
  format: DeliveryFormat;
  source?: Buffer;
}): Promise<StoredDerivative | null> {
  const photoKey = galleryPhotoKey(opts.originalUrl);
  const key = galleryCacheKey(opts.vehicleId, photoKey, opts.width, opts.format);
  const cached = await readDerivative(key);
  if (cached) return cached;
  const source = opts.source ?? (await fetchGalleryOriginal(opts.originalUrl));
  if (!source) return null;
  const fingerprint = fingerprintBytes(source);
  const encoded = await encodeGalleryDerivative(source, opts.width, opts.format);
  if (!encoded) return null;
  await writeDerivative({
    cacheKey: key,
    kind: "gallery",
    vehicleId: opts.vehicleId,
    variant: photoKey,
    width: opts.width,
    format: opts.format,
    contentType: encoded.contentType,
    buffer: encoded.buffer,
    sourceFingerprint: fingerprint,
  });
  return {
    buffer: encoded.buffer,
    contentType: encoded.contentType,
    byteLength: encoded.buffer.length,
    sourceFingerprint: fingerprint,
  };
}

export async function prebuildGalleryDerivatives(
  vehicleId: string,
  opts?: { photoLimit?: number },
): Promise<number> {
  const urls = (await loadVehicleGalleryUrls(vehicleId)).slice(0, opts?.photoLimit ?? 12);
  let n = 0;
  for (const url of urls) {
    const source = await fetchGalleryOriginal(url);
    if (!source) continue;
    for (const width of GALLERY_WIDTHS) {
      for (const format of FORMATS) {
        const made = await getOrCreateGalleryDerivative({
          vehicleId,
          originalUrl: url,
          width,
          format,
          source,
        });
        if (made) n += 1;
      }
    }
  }
  return n;
}

export async function backfillImageDerivatives(opts?: {
  tileLimit?: number;
  galleryLimit?: number;
}): Promise<{ tiles: number; galleries: number }> {
  const sql = await getSql();
  const tileLimit = opts?.tileLimit ?? 3;
  const galleryLimit = opts?.galleryLimit ?? 2;
  const tileRows = await sql<{ id: string }>`
    select v.id
    from vehicles v
    where v.status = 'active'
      and v.thumbnail_url like 'data:image/%'
      and not exists (
        select 1 from image_derivatives d
        where d.vehicle_id = v.id and d.kind = 'tile' and d.format = 'avif' and d.width = 1024
      )
    order by v.updated_at desc
    limit ${tileLimit}
  `;
  let tiles = 0;
  for (const row of tileRows) {
    tiles += (await prebuildTileDerivatives(row.id)) > 0 ? 1 : 0;
  }

  const galleryRows = await sql<{ id: string }>`
    select v.id
    from vehicles v
    where v.status = 'active'
      and v.photo_urls like 'http%'
      and not exists (
        select 1 from image_derivatives d
        where d.vehicle_id = v.id and d.kind = 'gallery' and d.format = 'webp' and d.width = 360
      )
    order by v.updated_at desc
    limit ${galleryLimit}
  `;
  let galleries = 0;
  for (const row of galleryRows) {
    galleries += (await prebuildGalleryDerivatives(row.id, { photoLimit: 4 })) > 0 ? 1 : 0;
  }
  return { tiles, galleries };
}
