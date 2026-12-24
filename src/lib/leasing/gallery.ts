/**
 * Smart gallery selection for in-card lease quote.
 * Dealer listing photos only — hi-res preferred; never ads / brand packs / Imagine thumbs.
 */

const INTERIOR_RE =
  /interior|cabin|seat|cockpit|dash|dashboard|console|leather|steering|wheel.?int|upholst|rear.?seat|front.?seat|door.?panel|headliner|suede|alcantara/i;

const REAR_RE =
  /(?:^|[\/_-])(rear|back|behind|aft|tail|stern|engine.?cover|louver|decklid|boot|trunk)(?:[\/_.-]|$)|rear[-_]?qtr|side[-_]?rear/i;

const FRONT_RE =
  /(?:^|[\/_-])(front|grille|fascia|headlight|nose|forward)(?:[\/_.-]|$)|front[-_]?3|front[-_]?qtr|3[-_]?4[-_]?front/i;

const DETAIL_RE =
  /(?:wheel|rim|caliper|vin.?plate|engine.?bay|undercarriage|badge|emblem|exhaust.?tip|odometer|stitching)(?:[\/_.-]|$)/i;

const SKIP_RE =
  /logo|icon|sprite|pixel|1x1|favicon|badge\.svg|placeholder|data:image\/svg|spacer|blank|loading|avatar|profile|banner.?ad|feedback-dan|\/feedback\/|as24-home|\/assets\/as24|promo|advert|testimonial|reviewer|host-with|microphone|podcast|carfax|wechat|favicon/i;

/** Studio / seed / brand-pack assets that are NOT the listing car. */
function isNonListingAsset(url: string): boolean {
  if (!url) return true;
  if (url.startsWith("data:image/")) return true;
  // Our local seed files only — do NOT match dealer CDN paths like
  // `https://….r2.dev/vehicles/<uuid>/exterior-….jpg` (Winding Road).
  if (url.startsWith("/vehicles/")) return true;
  if (/imgen\.x\.ai|xai-tmp-imgen|xai-imgen/i.test(url)) return true;
  if (/palmetto-style-lock/i.test(url)) return true;
  return false;
}

/** AutoTrader / site chrome that is never a vehicle photo. */
function isPromoOrChrome(url: string): boolean {
  const u = url.toLowerCase();
  // The "man with mic" feedback ad + similar marketing
  if (/feedback-dan|\/feedback\/|as24-home|\/assets\/as24|testimonial|review-avatar/i.test(u)) {
    return true;
  }
  // AutoTrader static site assets (not listing photos)
  if (/autotrader\.ca\/assets\//i.test(u) && !/listing/i.test(u)) return true;
  // AutoTrader dealer chrome (building / logo), not the car
  if (/pictures\.autoscout24\.net\/dealer-info\//i.test(u)) return true;
  if (/\/dealer-info\//i.test(u) && /autoscout24/i.test(u)) return true;
  // Social / tracking / app store badges
  if (/apple-touch|android-chrome|mstile|opengraph-default|share-default/i.test(u)) return true;
  // PNGs on marketing paths with alpha (ads) — ban non-listing pngs from AT
  if (/autotrader\.ca/i.test(u) && /\.png(\?|$)/i.test(u) && !/listing-images/i.test(u)) {
    return true;
  }
  if (isGclChrome(u)) return true;
  if (isLeaseSniperChrome(u)) return true;
  if (isGtaChrome(u)) return true;
  return false;
}

/**
 * GCL (gclcars.ca) pages start with a Canadian flag + generic white body-style
 * icons (BMW convertible / Mustang coupe silhouettes). Those are not the car.
 * Only `/img/tmp/products/…` shots are listing photography.
 */
function isGclChrome(url: string): boolean {
  const u = url.toLowerCase();
  const fromGclCdn = /dp-prod\.s3|gclcars\.ca/i.test(u);
  if (!fromGclCdn) return false;
  if (/\/img\/tmp\/products\//i.test(u)) return false;
  if (/\/languages\/|\/en\.png|\/zh\.png|flag|maple/i.test(u)) return true;
  if (/\/car_style\/|style_convertible|style_coupe|style_sedan|style_suv|style_truck|style_wagon|style_van|style_hatch|style_minivan/i.test(u))
    return true;
  if (/logo-gcl|gclcanada|\/user\.png|card-[1-4]\.(png|jpe?g)|gcl-wechat/i.test(u)) return true;
  // Any other GCL site chrome (header, cards, icons)
  if (/\.png(\?|$)/i.test(u)) return true;
  return true;
}

/**
 * Grand Touring VDPs lead with brand logos on gta-prod S3, then the real
 * shoot on files.dlsaccelerator.com/…/carimages/. Related-inventory tiles
 * for OTHER brands also live on that S3 bucket — never listing photos.
 */
export function isGtaChrome(url: string): boolean {
  const u = url.toLowerCase();
  if (/gta-prod\.s3([.-][a-z0-9-]+)?\.amazonaws\.com/i.test(u)) return true;
  if (/grandtouringautos\.com\/static\//i.test(u)) return true;
  if (/gta_logo|certifiedpreowned|spin-icon|texture-menu/i.test(u)) return true;
  return false;
}

/**
 * Lease Sniper VDPs mix the car with theme icons (dollar / transmission / seat)
 * and a "related inventory" strip of OTHER cars. Only `/wp-content/uploads/…jpg`
 * attached to this listing are the real photos.
 */
function isLeaseSniperChrome(url: string): boolean {
  const u = url.toLowerCase();
  if (!/leasesniper\.ca|cloudwaysapps\.com/i.test(u)) return false;
  if (/\/wp-content\/themes\//i.test(u)) return true;
  if (/\/(fav|logo|c1|cx\d+|dollar|cross\d+|fl)\.png/i.test(u)) return true;
  if (/\/img\/cf\d+\.png/i.test(u)) return true;
  if (/porsche-logo|logo\.png/i.test(u)) return true;
  // Old PNG icons in the media library — listing photos are jpeg/webp
  if (/\.png(\?|$)/i.test(u)) return true;
  return false;
}

/**
 * AutoTrader JSON often stores slashes as `\u002F`. If we don't decode before
 * `new URL(..., autotrader.ca)`, we get
 * `https://www.autotrader.ca/u002F/u002Fprod.pictures.autoscout24.net/...`
 */
export function decodeListingPhotoUrl(raw: string): string {
  if (!raw) return raw;
  let s = raw.trim().replace(/&/gi, "&");
  try {
    if (/\\u00|\\\//.test(s)) s = JSON.parse(`"${s.replace(/"/g, '\\"')}"`) as string;
  } catch {
    /* keep */
  }
  s = s.replace(/\\u002[fF]/gi, "/").replace(/u002[fF]/g, "/");
  s = s.replace(/\\u003[aA]/gi, ":").replace(/\\\//g, "/");
  s = s.replace(
    /^https?:\/\/(?:www\.)?autotrader\.ca\/+(?:https?:\/+)?(prod\.pictures\.autoscout24\.net\/.*)$/i,
    "https://$1",
  );
  if (s.startsWith("//")) s = `https:${s}`;
  s = s.replace(/^(https?:\/)\/+/, "$1/");
  s = s.replace(/([^:])\/{2,}/g, "$1/");
  return s;
}

/**
 * Upgrade thumbnail / low-res CDN URLs to full dealer photography size.
 * AutoScout listing-images 404 with a size crop — use the bare file.
 */
export function bareAutoscoutUrl(url: string): string {
  if (!url || !/autoscout24\.net\/listing-images\//i.test(url)) return url;
  return url.replace(
    /(\/listing-images\/[0-9a-f-]+_[0-9a-f-]+\.(?:jpe?g|png|webp))\/\d+x\d+\.(?:jpe?g|png|webp)(\?.*)?$/i,
    "$1$2",
  );
}

export function upgradeImageUrl(url: string): string {
  if (!url || url.startsWith("data:")) return url;
  let out = decodeListingPhotoUrl(url);
  out = bareAutoscoutUrl(out);
  if (/autoscout24\.net\/listing-images\//i.test(out)) return out;

  // D2C dealer CDN: mb/s8 are tiny thumbs. cb is the listing photograph.
  // Live Ferrari sites serve img1–img5.d2cmedia.ca, not only imagescdn.
  out = out.replace(
    /((?:imagescdn|img\d)\.d2cmedia\.ca\/)(?:mb|s8)([0-9a-f]+)/i,
    "$1cb$2",
  );

  // AutoScout / AutoTrader CA listing CDN size segments
  // e.g. /120x90.jpg, /320x240.webp, /640x480.jpg → 1920x1080
  out = out.replace(/\/(\d{2,4})x(\d{2,4})\.(jpe?g|webp|png)(\?|$)/i, (_m, w, h, ext, end) => {
    const ww = Number(w);
    const hh = Number(h);
    // Only upscale obvious thumbs / mid sizes; leave already-large alone
    if (ww >= 1600 || hh >= 1000) return `/${w}x${h}.${ext}${end}`;
    return `/1920x1080.${ext}${end}`;
  });

  // Common query params
  out = out
    .replace(/([?&])(w|width)=\d+/gi, "$1$2=1920")
    .replace(/([?&])(h|height)=\d+/gi, "$1$2=1080")
    .replace(/([?&])quality=\d+/gi, "$1quality=90")
    .replace(/([?&])(size|sz)=(?:thumb|small|tiny|xs|s|m)\b/gi, "$1$2=large");

  // Path tokens
  out = out
    .replace(/\/thumbs?\//gi, "/")
    .replace(/\/small\//gi, "/large/")
    .replace(/_thumb(?=\.|$|\?)/gi, "")
    .replace(/_small(?=\.|$|\?)/gi, "")
    .replace(/-thumb(?=\.|$|\?)/gi, "");

  return out;
}

/** Stable key so 120x90 and 1920x1080 of same photo collapse. */
export function imageIdentityKey(url: string): string {
  try {
    const u = new URL(url);
    // Strip size segment for autoscout: /listing-images/ID_UUID.ext/SIZE.ext
    let path = u.pathname
      .replace(/\/\d{2,4}x\d{2,4}\.(jpe?g|webp|png)$/i, "")
      .replace(/\/(?:cbc|cb|mb|s8)([0-9a-f]{16,})/i, "/d2c$1")
      .replace(/_(?:thumb|small|medium|large|hires)/gi, "")
      .toLowerCase();
    return `${u.hostname}${path}`;
  } catch {
    return url.split("?")[0]!.toLowerCase();
  }
}

export function isInteriorPhoto(url: string, alt = ""): boolean {
  const s = `${url} ${alt}`;
  return INTERIOR_RE.test(s);
}

export function isFrontOrFrontThreeQuarter(url: string, alt = ""): boolean {
  const s = `${url} ${alt}`;
  if (isInteriorPhoto(url, alt)) return false;
  return FRONT_RE.test(s);
}

export function isRearOrThreeQuarterPhoto(url: string, alt = ""): boolean {
  return REAR_RE.test(`${url} ${alt}`) && !isInteriorPhoto(url, alt);
}

export function isLikelyJunk(url: string): boolean {
  return (
    SKIP_RE.test(url) ||
    url.length < 8 ||
    isNonListingAsset(url) ||
    isPromoOrChrome(url)
  );
}

/**
 * Dealer-page order: first real exterior is the money shot (livery/stripes).
 * Interiors come after. Never lead with a cabin or a random mid-gallery crop.
 */
export function listingPhotosInDealerOrder(photos: string[], limit = 12): string[] {
  const cleaned = normalizeGalleryUrls(photos).filter((u) => /^https?:\/\//i.test(u));
  const exteriors = cleaned.filter((u) => !isInteriorPhoto(u));
  const interiors = cleaned.filter((u) => isInteriorPhoto(u));
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (u?: string) => {
    if (!u || seen.has(u) || out.length >= limit) return;
    seen.add(u);
    out.push(u);
  };
  push(exteriors[0]);
  for (const u of exteriors.slice(1)) push(u);
  for (const u of interiors) push(u);
  return out;
}

export function listingMainShot(photos: string[]): string | undefined {
  return listingPhotosInDealerOrder(photos, 1)[0];
}

export type IdentityViews = {
  front?: string;
  rear?: string;
  interior?: string;
};

/**
 * Always keep the dealer main shot. Pair it with a later rear/3/4 when we can
 * tell them apart. Catalog tiles use the front photo + camera plate only.
 */
export function selectIdentityViews(photos: string[]): IdentityViews {
  const ordered = listingPhotosInDealerOrder(photos, 24);
  const exteriors = ordered.filter((u) => !isInteriorPhoto(u) && !DETAIL_RE.test(u));
  const namedInteriors = ordered.filter((u) => isInteriorPhoto(u));
  if (!exteriors.length) {
    const any = ordered.filter((u) => !isInteriorPhoto(u));
    if (!any.length) return {};
    return { front: any[0] };
  }

  const front = exteriors[0];
  const namedRear = exteriors.filter(
    (u) =>
      u !== front &&
      /rear|back|aft|tail|stern|decklid|boot|trunk|louver|side[-_]?rear/i.test(u),
  );
  let rear = namedRear[0];
  if (!rear) {
    for (const i of [4, 3, 2, exteriors.length - 1]) {
      const u = exteriors[i];
      if (u && u !== front) {
        rear = u;
        break;
      }
    }
  }

  let interior = namedInteriors[0];
  if (!interior && ordered.length >= 5) {
    const tail = [...ordered].reverse().find((u) => u !== front && u !== rear);
    if (tail) interior = tail;
  }

  return { front, rear, interior };
}

/** Flat list of identity URLs (front, rear, interior) for download/stitch. */
export function selectImagineRefs(photos: string[], opts?: { limit?: number }): string[] {
  const limit = opts?.limit ?? 3;
  const v = selectIdentityViews(photos);
  const out = [v.front, v.rear, v.interior].filter((u): u is string => Boolean(u));
  const seen = new Set(out);
  if (out.length < limit) {
    for (const u of listingPhotosInDealerOrder(photos, 24)) {
      if (seen.has(u)) continue;
      out.push(u);
      seen.add(u);
      if (out.length >= limit) break;
    }
  }
  return out.slice(0, Math.max(1, limit));
}

/**
 * Normalize a raw URL list: upgrade res, drop junk, de-dupe by photo identity
 * (prefer already-hi-res when both thumb + full appear).
 */
export function normalizeGalleryUrls(photos: string[]): string[] {
  const best = new Map<string, string>();
  for (const raw of photos) {
    if (!raw || isLikelyJunk(raw)) continue;
    const upgraded = upgradeImageUrl(raw);
    if (isLikelyJunk(upgraded)) continue;
    const key = imageIdentityKey(upgraded);
    const prev = best.get(key);
    if (!prev) {
      best.set(key, upgraded);
      continue;
    }
    // Prefer the one that already looks larger / full
    best.set(key, scoreRes(upgraded) >= scoreRes(prev) ? upgraded : prev);
  }
  return [...best.values()];
}

function scoreRes(url: string): number {
  if (/autoscout24\.net\/listing-images\//i.test(url) && !/\/\d+x\d+\./.test(url)) {
    return 1920 * 1080;
  }
  const m = url.match(/\/(\d{2,4})x(\d{2,4})\./);
  if (m) return Number(m[1]) * Number(m[2]);
  if (/1920|1600|1280|large|hires|original/i.test(url)) return 1920 * 1080;
  if (/d2cmedia\.ca\/(?:cb|cbc)[0-9a-f]/i.test(url)) return 1600 * 1200;
  if (/d2cmedia\.ca\/(?:mb|s8)[0-9a-f]/i.test(url)) return 320 * 240;
  if (/thumb|small|120x|320x/i.test(url)) return 100;
  return 500;
}

/**
 * Pick up to `limit` photos from a pool.
 * Prefer interiors when labeled; space samples so mid/late shots aren't ignored.
 */
export function selectGalleryPhotos(
  photos: string[],
  opts?: { limit?: number; preferInteriorShare?: number },
): string[] {
  const limit = opts?.limit ?? 12;
  const preferShare = opts?.preferInteriorShare ?? 0.35;
  const cleaned = normalizeGalleryUrls(photos);
  if (cleaned.length <= limit) return cleaned;

  const interiors = cleaned.filter((u) => isInteriorPhoto(u));
  const exteriors = cleaned.filter((u) => !isInteriorPhoto(u));

  const interiorTarget = Math.min(interiors.length, Math.max(2, Math.round(limit * preferShare)));
  const picked = new Set<string>();

  for (const u of spaceSample(interiors, interiorTarget)) picked.add(u);
  for (const u of spaceSample(cleaned, limit)) {
    if (picked.size >= limit) break;
    picked.add(u);
  }
  for (const u of spaceSample(exteriors, limit)) {
    if (picked.size >= limit) break;
    picked.add(u);
  }

  return [...picked].slice(0, limit);
}

export function spaceSample<T>(arr: T[], n: number): T[] {
  if (n <= 0 || arr.length === 0) return [];
  if (arr.length <= n) return [...arr];
  const out: T[] = [];
  if (n === 1) return [arr[Math.floor(arr.length / 2)]!];
  for (let i = 0; i < n; i++) {
    const idx = Math.round((i * (arr.length - 1)) / (n - 1));
    out.push(arr[idx]!);
  }
  return [...new Set(out)];
}

/**
 * Listing gallery pool: real photos only.
 * Do NOT inject brand-pack / Imagine / local seed images — those are wrong cars.
 */
export function buildVehicleGalleryPool(vehicle: {
  thumbnail_url?: string | null;
  photos?: string[];
  make: string;
  model: string;
}): string[] {
  const base = [
    ...(vehicle.photos || []),
    vehicle.thumbnail_url || "",
  ].filter((u) => u && !isNonListingAsset(u) && !isLikelyJunk(u));
  return normalizeGalleryUrls(base);
}

/** @deprecated */
export function brandPhotoPack(_make: string, _model: string): string[] {
  return [];
}
