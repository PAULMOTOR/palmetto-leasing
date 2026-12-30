/**
 * Client-safe URLs and srcset helpers for prebuilt studio tiles and gallery photos.
 * Original JPEG tile URLs stay unchanged for CRM, Open Graph, and fallbacks.
 */

export const TILE_WIDTHS = [400, 600, 800, 1024] as const;
export const GALLERY_THUMB_WIDTH = 360;
export const GALLERY_MAIN_WIDTH = 1920;

export const TILE_LARGE_SIZES =
  "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 92vw";
export const TILE_GRID_SIZES = "(min-width: 768px) 30vw, 46vw";

export type DeliveryFormat = "avif" | "webp" | "jpeg";

export function isStudioTilePath(url: string): boolean {
  return /^\/api\/thumb\//.test(url || "");
}

export function tileDeliveryUrl(
  tilePath: string,
  width: number,
  format: DeliveryFormat,
): string {
  const base = (tilePath || "").split("?")[0] || "";
  if (!base) return "";
  const w = Math.max(1, Math.floor(width) || 1024);
  return `${base}?w=${w}&fm=${format}`;
}

export function tileSrcSet(tilePath: string, format: DeliveryFormat): string {
  return TILE_WIDTHS.map((w) => `${tileDeliveryUrl(tilePath, w, format)} ${w}w`).join(", ");
}

export function galleryDeliveryUrl(
  vehicleId: string,
  originalUrl: string,
  width: number,
  format: DeliveryFormat,
): string {
  const id = encodeURIComponent((vehicleId || "").trim());
  const u = encodeURIComponent((originalUrl || "").trim());
  const w = Math.max(1, Math.floor(width) || GALLERY_THUMB_WIDTH);
  if (!id || !u) return originalUrl;
  return `/api/gallery/${id}?u=${u}&w=${w}&fm=${format}`;
}

export function gallerySrcSet(
  vehicleId: string,
  originalUrl: string,
  widths: number[],
  format: DeliveryFormat,
): string {
  return widths
    .map((w) => `${galleryDeliveryUrl(vehicleId, originalUrl, w, format)} ${w}w`)
    .join(", ");
}

export function parseDeliveryFormat(raw: string | null | undefined): DeliveryFormat | null {
  const v = (raw || "").trim().toLowerCase();
  if (v === "avif" || v === "webp" || v === "jpeg" || v === "jpg") {
    return v === "jpg" ? "jpeg" : v;
  }
  return null;
}

export function parseDeliveryWidth(raw: string | null | undefined, allowed: readonly number[]): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  const rounded = Math.round(n);
  if ((allowed as readonly number[]).includes(rounded)) return rounded;
  const next = allowed.find((w) => w >= rounded);
  return next ?? allowed[allowed.length - 1] ?? null;
}
