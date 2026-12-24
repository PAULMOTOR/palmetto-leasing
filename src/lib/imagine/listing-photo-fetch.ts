/**
 * Fallback download of a dealer listing photo.
 * The primary path sends the public URL to xAI, which fetches it.
 * This download runs only when xAI reports that it could not fetch a URL.
 * The first attempt's HTTP status or thrown error is kept for the identify log.
 */
import { upgradeImageUrl } from "../leasing/gallery.ts";

export type ListingPhotoFetch = {
  dataUri: string | null;
  url: string;
  status: number | null;
  bytes: number;
  reason: string;
};

function listingPhotoHeaders(url: string, referer?: string): Record<string, string> {
  let nextReferer = referer?.trim() || "https://www.palmettoleasing.com/";
  try {
    const host = new URL(url).hostname;
    if (!referer && /autoscout24|autotrader/i.test(host)) nextReferer = "https://www.grandtouringautos.com/";
    if (!referer && /gclcars|dp-prod\.s3/i.test(host)) nextReferer = "https://www.gclcars.ca/";
    if (!referer && /d2cmedia\.ca/i.test(host)) nextReferer = "https://www.ferrariofalberta.com/";
  } catch {
    /* keep */
  }
  return {
    "user-agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    accept: "image/jpeg,image/webp,image/*,*/*;q=0.8",
    "accept-language": "en-CA,en;q=0.9",
    referer: nextReferer,
  };
}

export async function fetchListingImageDataUri(
  imageUrl: string,
  opts?: { upgrade?: boolean; referer?: string },
): Promise<string | null> {
  return (await fetchListingImage(imageUrl, opts)).dataUri;
}

export async function fetchListingImage(
  imageUrl: string,
  opts?: { upgrade?: boolean; referer?: string },
): Promise<ListingPhotoFetch> {
  const raw = imageUrl.trim();
  if (/^data:image\//i.test(raw)) {
    return { dataUri: raw, url: raw, status: null, bytes: raw.length, reason: "" };
  }
  const upgraded = opts?.upgrade === false ? raw : upgradeImageUrl(raw);
  const attempts = [...new Set([upgraded, raw, smallerAutoscoutUrl(raw)].filter(Boolean))];
  let first: ListingPhotoFetch | null = null;
  let last: ListingPhotoFetch = { dataUri: null, url: raw, status: null, bytes: 0, reason: "not-fetched" };
  for (const url of attempts) {
    const headed = await nodeFetchBytes(url, listingPhotoHeaders(url, opts?.referer));
    if (!first) first = headed;
    if (headed.dataUri) return headed;
    const plain = await nodeFetchBytes(url, {});
    if (plain.dataUri) return plain;
    last = {
      ...headed,
      reason: plain.reason && plain.reason !== headed.reason ? `${headed.reason}; plain ${plain.reason}` : headed.reason,
    };
  }
  if (first && (first.status != null || first.reason)) {
    return {
      ...last,
      status: first.status,
      reason: last.reason === first.reason ? first.reason : `first ${first.reason}; ${last.reason}`,
    };
  }
  return last;
}

function smallerAutoscoutUrl(url: string): string {
  if (!/pictures\.autoscout24\.net\/listing-images\//i.test(url)) return "";
  if (/\/800x600\.jpe?g$/i.test(url)) return "";
  return url.replace(/\/\d+x\d+\.jpe?g$/i, "") + "/800x600.jpg";
}

function acceptBytes(url: string, status: number, buf: Buffer, contentType: string): ListingPhotoFetch {
  if (status < 200 || status >= 300) {
    return { dataUri: null, url, status, bytes: buf.length, reason: `HTTP ${status}` };
  }
  if (buf.length < 800) return { dataUri: null, url, status, bytes: buf.length, reason: `too-small ${buf.length}` };
  if (buf.length > 3_000_000) return { dataUri: null, url, status, bytes: buf.length, reason: `too-large ${buf.length}` };
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const png = buf[0] === 0x89 && buf[1] === 0x50;
  const webp = buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP";
  if (!jpeg && !png && !webp) {
    return {
      dataUri: null,
      url,
      status,
      bytes: buf.length,
      reason: `not-image ${contentType || "unknown"}`,
    };
  }
  const ctype = png ? "image/png" : webp ? "image/webp" : "image/jpeg";
  return {
    dataUri: `data:${ctype};base64,${buf.toString("base64")}`,
    url,
    status,
    bytes: buf.length,
    reason: "",
  };
}

async function nodeFetchBytes(url: string, headers: Record<string, string>): Promise<ListingPhotoFetch> {
  try {
    const res = await fetch(url, {
      headers: Object.keys(headers).length ? headers : undefined,
      signal: AbortSignal.timeout(10_000),
      redirect: "follow",
    });
    const buf = Buffer.from(await res.arrayBuffer());
    return acceptBytes(url, res.status, buf, res.headers.get("content-type") || "");
  } catch (err) {
    const message = err instanceof Error ? err.message : "fetch-failed";
    return { dataUri: null, url, status: null, bytes: 0, reason: message };
  }
}
