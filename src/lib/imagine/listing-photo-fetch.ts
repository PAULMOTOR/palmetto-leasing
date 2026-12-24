/**
 * Download a dealer listing photo. AutoScout blocks Node's TLS fingerprint,
 * so those URLs use a Chrome impersonation client.
 * Failures keep the HTTP status or thrown reason so identify logs can name them.
 */
import { upgradeImageUrl } from "../leasing/gallery.ts";

let chromeClient: Promise<import("impit").Impit | null> | null = null;

export type ListingPhotoFetch = {
  dataUri: string | null;
  url: string;
  status: number | null;
  bytes: number;
  reason: string;
};

function getChromeClient() {
  if (!chromeClient) {
    chromeClient = import("impit")
      .then(({ Impit }) => new Impit({ browser: "chrome", timeout: 10_000 }))
      .catch(() => null);
  }
  return chromeClient;
}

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
  const attempts = [...new Set([upgraded, raw].filter(Boolean))];
  let last: ListingPhotoFetch = { dataUri: null, url: raw, status: null, bytes: 0, reason: "not-fetched" };
  for (const url of attempts) {
    for (let retry = 0; retry < 2; retry++) {
      last = await downloadListingPhoto(url, opts?.referer);
      if (last.dataUri) return last;
    }
  }
  return last;
}

async function downloadListingPhoto(url: string, referer?: string): Promise<ListingPhotoFetch> {
  const headers = listingPhotoHeaders(url, referer);
  const autoscout = /pictures\.autoscout24\.net/i.test(url);
  if (!autoscout) {
    const plain = await nodeFetchBytes(url, headers);
    if (plain.dataUri) return plain;
    const chrome = await chromeFetchBytes(url, headers);
    if (chrome.dataUri) return chrome;
    return {
      ...plain,
      reason: chrome.reason && chrome.reason !== plain.reason ? `${plain.reason}; chrome ${chrome.reason}` : plain.reason,
    };
  }
  return chromeFetchBytes(url, headers);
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
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000), redirect: "follow" });
    const buf = Buffer.from(await res.arrayBuffer());
    return acceptBytes(url, res.status, buf, res.headers.get("content-type") || "");
  } catch (err) {
    const message = err instanceof Error ? err.message : "fetch-failed";
    return { dataUri: null, url, status: null, bytes: 0, reason: message };
  }
}

async function chromeFetchBytes(url: string, headers: Record<string, string>): Promise<ListingPhotoFetch> {
  try {
    const client = await getChromeClient();
    if (!client) return { dataUri: null, url, status: null, bytes: 0, reason: "chrome-client-unavailable" };
    const res = await client.fetch(url, { headers });
    const buf = Buffer.from(await res.arrayBuffer());
    return acceptBytes(url, res.status, buf, "");
  } catch (err) {
    const message = err instanceof Error ? err.message : "chrome-fetch-failed";
    return { dataUri: null, url, status: null, bytes: 0, reason: message };
  }
}
