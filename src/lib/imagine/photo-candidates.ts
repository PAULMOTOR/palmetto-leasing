/**
 * Candidate gallery for photo identification: de-duped, junk filtered, up to 24.
 */
import { isLikelyJunk, normalizeGalleryUrls } from "@/lib/leasing/gallery";
import { decodeJpegBuffer, encodeJpegDataUri, type Raster } from "./tile-pixels";
import { fetchListingImageDataUri } from "./listing-photo-fetch";

export type PhotoCandidate = {
  url: string;
  index: number;
  bytes: number;
  dataUri: string;
  thumb: string;
};

export function candidateUrls(photos: string[], limit = 24): string[] {
  return normalizeGalleryUrls(photos)
    .filter((u) => /^https?:\/\//i.test(u) && !isLikelyJunk(u))
    .slice(0, limit);
}

export async function loadPhotoCandidates(photos: string[]): Promise<PhotoCandidate[]> {
  const urls = candidateUrls(photos);
  const out: PhotoCandidate[] = [];
  for (const url of urls) {
    const dataUri = await fetchListingImageDataUri(url);
    if (!dataUri) continue;
    const comma = dataUri.indexOf(",");
    const bytes = comma > 0 ? Math.floor((dataUri.length - comma) * 0.75) : 0;
    if (bytes < 12_000) continue;
    const thumb = shrinkThumb(dataUri);
    if (!thumb) continue;
    out.push({ url, index: out.length, bytes, dataUri, thumb });
  }
  return out;
}

export function shrinkThumb(dataUri: string): string | null {
  const raster = decodeAnyJpeg(dataUri);
  if (!raster) return dataUri.startsWith("data:image/") ? dataUri : null;
  const edge = Math.max(raster.width, raster.height);
  const scale = edge > 384 ? 384 / edge : 1;
  const w = Math.max(32, Math.round(raster.width * scale));
  const h = Math.max(32, Math.round(raster.height * scale));
  const out: Raster = { width: w, height: h, data: new Uint8Array(w * h * 4) };
  for (let y = 0; y < h; y++) {
    const sy = Math.min(raster.height - 1, Math.floor((y / h) * raster.height));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(raster.width - 1, Math.floor((x / w) * raster.width));
      const si = (sy * raster.width + sx) * 4;
      const di = (y * w + x) * 4;
      out.data[di] = raster.data[si]!;
      out.data[di + 1] = raster.data[si + 1]!;
      out.data[di + 2] = raster.data[si + 2]!;
      out.data[di + 3] = 255;
    }
  }
  return encodeJpegDataUri(out, 70);
}

function decodeAnyJpeg(dataUri: string): Raster | null {
  if (!/^data:image\/jpe?g;base64,/i.test(dataUri)) return null;
  const comma = dataUri.indexOf(",");
  if (comma < 0) return null;
  try {
    return decodeJpegBuffer(Buffer.from(dataUri.slice(comma + 1), "base64"));
  } catch {
    return null;
  }
}
