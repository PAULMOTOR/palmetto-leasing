/**
 * Pull image URLs from a dealer VDP / inventory listing page.
 * Upgrades thumbs to full-res; blocks AutoTrader promo chrome.
 */
import {
  isInteriorPhoto,
  isLikelyJunk,
  listingPhotosInDealerOrder,
  upgradeImageUrl,
  decodeListingPhotoUrl,
  normalizeGalleryUrls,
} from "./gallery";
import { fetchLeaseSniperListingPhotos, isLeaseSniperUrl } from "@/lib/crawler/parse-leasesniper";
import { extractGclProductPhotos } from "@/lib/crawler/parse-html-cards";
import { fetchDealerPage } from "@/lib/crawler/http";
import { parseGrandTouringVdp } from "@/lib/crawler/parse-grand-touring";

export async function fetchListingGallery(
  listingUrl: string,
  opts?: { limit?: number },
): Promise<{
  photos: string[];
  interiors: number;
  source: string;
  exterior?: string;
  interior?: string;
}> {
  const limit = opts?.limit ?? 12;
  if (!listingUrl || !listingUrl.startsWith("http")) {
    return { photos: [], interiors: 0, source: "invalid-url" };
  }

  try {
    if (isLeaseSniperUrl(listingUrl)) {
      const wp = await fetchLeaseSniperListingPhotos(listingUrl);
      if (wp.length) {
        const selected = listingPhotosInDealerOrder(wp, limit);
        return {
          photos: selected,
          interiors: selected.filter((u) => isInteriorPhoto(u)).length,
          source: "leasesniper-wp",
        };
      }
    }

    const page = await fetchDealerPage(listingUrl);
    if (page.status >= 400) return { photos: [], interiors: 0, source: `http-${page.status}` };
    const html = page.text;
    if (/grandtouringautos\.com/i.test(listingUrl)) {
      const gta = parseGrandTouringVdp(html);
      if (gta.photos.length) {
        return {
          photos: normalizeGalleryUrls(gta.photos).slice(0, limit),
          interiors: 0,
          source: "gta-vdp",
          exterior: gta.exterior || undefined,
          interior: gta.interior || undefined,
        };
      }
    }
    if (/gclcars\.ca/i.test(listingUrl)) {
      const gcl = extractGclProductPhotos(html);
      if (gcl.length) {
        return {
          photos: gcl.slice(0, limit),
          interiors: 0,
          source: "gcl-vdp",
        };
      }
    }
    const found = extractImageUrls(html, listingUrl);
    const pool = isLeaseSniperUrl(listingUrl) ? keepLeaseSniperShoot(found, html) : found;
    const selected = listingPhotosInDealerOrder(pool, limit);
    const interiors = selected.filter((u) => isInteriorPhoto(u)).length;
    return {
      photos: selected,
      interiors,
      source: "dealer-listing",
    };
  } catch (err) {
    return {
      photos: [],
      interiors: 0,
      source: err instanceof Error ? err.message : "fetch-failed",
    };
  }
}

function extractImageUrls(html: string, baseUrl: string): string[] {
  const urls: string[] = [];
  const push = (raw: string) => {
    try {
      let abs = new URL(decodeListingPhotoUrl(raw).replace(/&/g, "&"), baseUrl).toString();
      abs = upgradeImageUrl(abs);
      if (!/^https?:/i.test(abs)) return;
      if (isLikelyJunk(abs)) return;
      if (/\.svg(\?|$)/i.test(abs) && !/vehicle|car|photo/i.test(abs)) return;
      // Skip non-photo extensions
      if (/\.(gif|ico|css|js)(\?|$)/i.test(abs)) return;
      urls.push(abs);
    } catch {
      /* ignore */
    }
  };

  // Prefer structured gallery JSON first (usually has full-size listing images)
  for (const m of html.matchAll(
    /"(?:image|url|src|photo|full|large|hiRes|highRes|original|imageUrl|photoUrl)"\s*:\s*"(https?:[^"]+\.(?:jpe?g|webp|png)[^"]*)"/gi,
  )) {
    push(m[1]!);
  }

  // Explicit listing-images CDN paths (AutoScout / AT)
  for (const m of html.matchAll(
    /https?:\/\/[^"'\\\s]+listing-images[^"'\\\s]+\.(?:jpe?g|webp|png)(?:\/\d+x\d+\.(?:jpe?g|webp|png))?/gi,
  )) {
    push(m[0]!);
  }

  // og:image
  for (const m of html.matchAll(
    /property=["']og:image(?::secure_url)?["'][^>]*content=["']([^"']+)["']/gi,
  )) {
    push(m[1]!);
  }
  for (const m of html.matchAll(/content=["']([^"']+)["'][^>]*property=["']og:image/gi)) {
    push(m[1]!);
  }

  // img src / data-src / data-lazy / srcset — take largest srcset candidate only
  for (const m of html.matchAll(
    /<(?:img|source)[^>]+(?:srcset)=["']([^"']+)["']/gi,
  )) {
    const candidates = m[1]!
      .split(",")
      .map((part) => {
        const bits = part.trim().split(/\s+/);
        const u = bits[0] || "";
        const w = Number((bits[1] || "").replace(/w$/i, "")) || 0;
        return { u, w };
      })
      .filter((c) => c.u);
    candidates.sort((a, b) => b.w - a.w);
    if (candidates[0]) push(candidates[0].u);
  }

  for (const m of html.matchAll(
    /<(?:img|source)[^>]+(?:src|data-src|data-lazy|data-original)=["']([^"']+)["']/gi,
  )) {
    push(m[1]!);
  }

  // JSON-LD
  for (const m of html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      walkImages(JSON.parse(m[1]!), push);
    } catch {
      /* ignore */
    }
  }

  return normalizeGalleryUrls(urls);
}

/** Same photo shoot as og:image — drops the related-inventory strip of other cars. */
function keepLeaseSniperShoot(urls: string[], html: string): string[] {
  const listing = urls.filter((u) => /leasesniper\.ca\/wp-content\/uploads\/.+\.(jpe?g|webp)/i.test(u));
  const og =
    html.match(/property=["']og:image["'][^>]*content=["']([^"']+)/i)?.[1] ||
    html.match(/content=["']([^"']+)["'][^>]*property=["']og:image/i)?.[1] ||
    "";
  const file = (og.split("/").pop() || "").split("?")[0] || "";
  const stem = file
    .replace(/-\d+-scaled\.(jpe?g|webp)$/i, "")
    .replace(/-scaled\.(jpe?g|webp)$/i, "");
  if (stem.length >= 12) {
    const same = listing.filter((u) => u.includes(stem));
    if (same.length >= 2) return same;
  }
  return listing;
}

function walkImages(node: unknown, push: (u: string) => void, depth = 0): void {
  if (depth > 10 || node == null) return;
  if (typeof node === "string") {
    if (/\.(jpe?g|webp|png)/i.test(node) || /image|photo|media|listing-images/i.test(node)) {
      push(node);
    }
    return;
  }
  if (Array.isArray(node)) {
    for (const n of node) walkImages(n, push, depth + 1);
    return;
  }
  if (typeof node === "object") {
    const o = node as Record<string, unknown>;
    if (typeof o.image === "string") push(o.image);
    if (Array.isArray(o.image)) for (const i of o.image) walkImages(i, push, depth + 1);
    if (typeof o.url === "string" && /\.(jpe?g|webp|png)/i.test(o.url)) push(o.url);
    for (const v of Object.values(o)) walkImages(v, push, depth + 1);
  }
}

/** Pull the VDP walkaround when the SRP only gave a cover shot. */
export async function mergeLiveGallery(
  photos: string[],
  listingUrl: string,
  opts?: { limit?: number; timeoutMs?: number },
): Promise<string[]> {
  const cap = opts?.limit ?? 24;
  const have = listingPhotosInDealerOrder(photos || [], 8);
  if (have.length >= 3) return listingPhotosInDealerOrder(photos || [], cap);
  if (!listingUrl?.startsWith("http")) return listingPhotosInDealerOrder(photos || [], cap);
  const live = await Promise.race([
    fetchListingGallery(listingUrl, { limit: opts?.limit ?? 12 }),
    new Promise<{ photos: string[] }>((resolve) =>
      setTimeout(() => resolve({ photos: [] }), opts?.timeoutMs ?? 8_000),
    ),
  ]);
  if (!live.photos.length) return listingPhotosInDealerOrder(photos || [], cap);
  return listingPhotosInDealerOrder([...live.photos, ...(photos || [])], cap);
}
