/**
 * Candidate gallery for photo identification: de-duped, junk filtered, up to 24.
 * Interior and seats frames stay in the set. Vision decides the role.
 * Identify sends medium public URLs to xAI. Downloads are a fallback only.
 */
import { bareAutoscoutUrl, isLikelyJunk, normalizeGalleryUrls } from "../leasing/gallery.ts";
import { decodeJpegBuffer, encodeJpegDataUri, type Raster } from "./tile-pixels.ts";
import { fetchListingImage } from "./listing-photo-fetch.ts";

export type PhotoCandidate = {
  url: string;
  index: number;
  bytes: number;
  dataUri: string;
  thumb: string;
};

export type DownloadFailure = {
  url: string;
  status: number | null;
  reason: string;
};

export type CandidateLoad = {
  urls: string[];
  candidates: PhotoCandidate[];
  downloadFailures: number;
  tooSmall: number;
  shrinkFailures: number;
  failures: DownloadFailure[];
};

export function candidateUrls(photos: string[], limit = 24): string[] {
  return normalizeGalleryUrls(photos)
    .filter((u) => /^https?:\/\//i.test(u) && !isLikelyJunk(u))
    .slice(0, limit);
}

/** AutoScout medium files. Identify uses 800x600; the render uses 1280x960. */
export function galleryImageUrl(url: string, size: "identify" | "render"): string {
  if (!url || url.startsWith("data:")) return url;
  const bare = bareAutoscoutUrl(url);
  if (/pictures\.autoscout24\.net\/listing-images\/[^/?#]+\.jpe?g$/i.test(bare)) {
    return size === "identify" ? `${bare}/800x600.jpg` : `${bare}/1280x960.jpg`;
  }
  return url;
}

/** AutoScout full files are often 5760px and fail a small JPEG decode budget. */
export function classifyFetchUrl(url: string): string {
  return galleryImageUrl(url, "render");
}

export function xaiImageFetchFailed(error: string): boolean {
  return /download|fetch|image url|could not|unable to|failed to (load|retrieve|get)|timed? ?out|invalid.?image|unsupported image|^HTTP 400\b/i.test(
    error,
  );
}

export async function loadPhotoCandidates(photos: string[]): Promise<PhotoCandidate[]> {
  return (await loadPhotoCandidatesWithStats(photos)).candidates;
}

export async function loadPhotoCandidatesWithStats(
  photos: string[],
  opts?: { referer?: string },
): Promise<CandidateLoad> {
  const urls = candidateUrls(photos);
  const candidates: PhotoCandidate[] = [];
  const failures: DownloadFailure[] = [];
  let downloadFailures = 0;
  let tooSmall = 0;
  let shrinkFailures = 0;
  for (const url of urls) {
    const sized = classifyFetchUrl(url);
    const fetched = await fetchListingImage(sized, { upgrade: sized === url, referer: opts?.referer });
    const dataUri = fetched.dataUri;
    if (!dataUri) {
      downloadFailures += 1;
      failures.push({ url: sized, status: fetched.status, reason: fetched.reason || "download-failed" });
      continue;
    }
    const comma = dataUri.indexOf(",");
    const bytes = comma > 0 ? Math.floor((dataUri.length - comma) * 0.75) : 0;
    if (bytes < 12_000) {
      tooSmall += 1;
      continue;
    }
    const thumb = shrinkThumb(dataUri);
    if (!thumb) {
      shrinkFailures += 1;
      continue;
    }
    candidates.push({ url, index: candidates.length, bytes, dataUri, thumb });
  }
  return { urls, candidates, downloadFailures, tooSmall, shrinkFailures, failures };
}

export function shrinkThumb(dataUri: string): string | null {
  const raster = decodeAnyJpeg(dataUri);
  if (!raster) return null;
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
