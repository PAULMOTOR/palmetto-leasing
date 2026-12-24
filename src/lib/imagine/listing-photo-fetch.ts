/**
 * Download a dealer listing photo. AutoScout blocks Node's TLS fingerprint,
 * so those URLs use a Chrome impersonation client.
 */
import { upgradeImageUrl } from "../leasing/gallery.ts";

let chromeClient: Promise<import("impit").Impit | null> | null = null;

function getChromeClient() {
  if (!chromeClient) {
    chromeClient = import("impit")
      .then(({ Impit }) => new Impit({ browser: "chrome", timeout: 10_000 }))
      .catch(() => null);
  }
  return chromeClient;
}

function listingPhotoHeaders(url: string): Record<string, string> {
  let referer = "https://www.palmettoleasing.com/";
  try {
    const host = new URL(url).hostname;
    if (/autoscout24|autotrader/i.test(host)) referer = "https://www.grandtouringautos.com/";
    if (/gclcars|dp-prod\.s3/i.test(host)) referer = "https://www.gclcars.ca/";
  } catch {
    /* keep */
  }
  return {
    "user-agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    accept: "image/jpeg,image/webp,image/*,*/*;q=0.8",
    "accept-language": "en-CA,en;q=0.9",
    referer,
  };
}

export async function fetchListingImageDataUri(
  imageUrl: string,
  opts?: { upgrade?: boolean },
): Promise<string | null> {
  const raw = imageUrl.trim();
  if (/^data:image\//i.test(raw)) return raw;
  const upgraded = opts?.upgrade === false ? raw : upgradeImageUrl(raw);
  for (const url of [...new Set([upgraded, raw].filter(Boolean))]) {
    const buf = await downloadListingPhoto(url);
    if (!buf) continue;
    let ctype = "image/jpeg";
    if (buf[0] === 0x89 && buf[1] === 0x50) ctype = "image/png";
    return `data:${ctype};base64,${buf.toString("base64")}`;
  }
  return null;
}

async function downloadListingPhoto(url: string): Promise<Buffer | null> {
  const headers = listingPhotoHeaders(url);
  const autoscout = /pictures\.autoscout24\.net/i.test(url);
  if (!autoscout) {
    const plain = await nodeFetchBytes(url, headers);
    if (plain) return plain;
  }
  return chromeFetchBytes(url, headers);
}

async function nodeFetchBytes(url: string, headers: Record<string, string>): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000), redirect: "follow" });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 800 || buf.length > 3_000_000) return null;
    return buf;
  } catch {
    return null;
  }
}

async function chromeFetchBytes(url: string, headers: Record<string, string>): Promise<Buffer | null> {
  try {
    const client = await getChromeClient();
    if (!client) return null;
    const res = await client.fetch(url, { headers });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 800 || buf.length > 3_000_000) return null;
    return buf;
  } catch {
    return null;
  }
}
