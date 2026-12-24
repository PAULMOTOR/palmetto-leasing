#!/usr/bin/env node
/**
 * Dry-run the live three-quarter tile pipeline. Does not write production tiles or the database.
 *
 *   XAI_API_KEY=... node scripts/tile-render-test.mjs \
 *     --slug mclaren-of-toronto-2019-mclaren-senna-url-14427490 \
 *     --out /tmp/tile-render
 *
 *   XAI_API_KEY=... node scripts/tile-render-test.mjs \
 *     --slug marianetti-motors-2019-ford-gt-carbon-series-1-of-50-priced-in-usd-at-23c70e0a-7d27-4a9a-88ee-94d8 \
 *     --out /tmp/tile-render-gt
 *
 *   XAI_API_KEY=... node scripts/tile-render-test.mjs \
 *     --slug ferrari-of-alberta-2022-ferrari-812-delivery-mileage-full-ppf-giallo-triplo-strato-at-44e25bd3-cf20 \
 *     --out /tmp/tile-render-812
 *
 *   XAI_API_KEY=... node scripts/tile-render-test.mjs \
 *     --photos "https://example.com/front.jpg,https://example.com/rear.jpg" \
 *     --year 2019 --make McLaren --model Senna \
 *     --out /tmp/tile-render
 *
 * A slug is read from the public vehicle page. No database connection is used.
 */
import { register } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const loader = `
import { existsSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = ${JSON.stringify(root)};

function existing(abs) {
  if (extname(abs) && existsSync(abs)) return abs;
  for (const file of [abs, abs + ".ts", abs + ".tsx", abs + ".js", abs + ".mjs", join(abs, "index.ts"), join(abs, "index.js")]) {
    if (existsSync(file)) return file;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const file = existing(join(root, "src", specifier.slice(2)));
    if (file) return nextResolve(pathToFileURL(file).href, context);
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const parent = fileURLToPath(context.parentURL);
    const file = existing(join(dirname(parent), specifier));
    if (file) return nextResolve(pathToFileURL(file).href, context);
  }
  return nextResolve(specifier, context);
}
`;

register(`data:text/javascript;charset=utf-8,${encodeURIComponent(loader)}`, import.meta.url);

const { generateVehicleThumbnail } = await import(pathToFileURL(join(root, "src/lib/imagine/generate-thumb.ts")).href);

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] || "" : "";
};

const key = process.env.XAI_API_KEY?.trim();
const slug = flag("--slug");
const outDir = flag("--out") || "/tmp/tile-render";
const photoArg = flag("--photos");

if (!key) {
  console.error("XAI_API_KEY is not set. This script does not render without it.");
  process.exit(1);
}

await mkdir(outDir, { recursive: true });

const listing = slug ? await loadPublicVehicle(slug) : listingFromFlags();
if (!listing.photos.length) {
  console.error("No listing photo URLs. Pass --slug or --photos.");
  process.exit(1);
}

const attempts = [];
const result = await generateVehicleThumbnail({
  car: {
    year: listing.year,
    make: listing.make,
    model: listing.model,
    trim: listing.trim,
  },
  referencePhotoUrls: listing.photos,
  forcePicks: true,
  vehicle: { slug: listing.slug, dealer: listing.dealer },
  onAttempt: ({ attempt, rawDataUri, qc }) => {
    attempts.push({
      attempt,
      rawDataUri,
      status: qc.status,
      ok: qc.ok,
      action: qc.action,
      reason: qc.reason,
      pixel: qc.pixel
        ? {
            ok: qc.pixel.ok,
            fill: qc.pixel.fill,
            minMargin: qc.pixel.minMargin,
            hardHorizon: qc.pixel.hardHorizon,
            jaggedHalo: qc.pixel.jaggedHalo,
            backgroundUniform: qc.pixel.backgroundUniform,
            reasons: qc.pixel.reasons,
          }
        : null,
      rawPixel: qc.rawPixel
        ? {
            ok: qc.rawPixel.ok,
            fill: qc.rawPixel.fill,
            minMargin: qc.rawPixel.minMargin,
            hardHorizon: qc.rawPixel.hardHorizon,
            jaggedHalo: qc.rawPixel.jaggedHalo,
            backgroundUniform: qc.rawPixel.backgroundUniform,
            reasons: qc.rawPixel.reasons,
          }
        : null,
      vision: qc.vision || null,
      finalDataUri: qc.dataUri,
    });
  },
});

for (const attempt of attempts) {
  await writeJpeg(join(outDir, `raw-attempt-${attempt.attempt}.jpg`), attempt.rawDataUri);
  if (attempt.finalDataUri) {
    await writeJpeg(join(outDir, `qc-attempt-${attempt.attempt}.jpg`), attempt.finalDataUri);
  }
}
if (result.ok && result.url) await writeJpeg(join(outDir, "final.jpg"), result.url);

const report = {
  ok: result.ok,
  slug: listing.slug,
  year: listing.year,
  make: listing.make,
  model: listing.model,
  photos: listing.photos,
  mode: result.mode,
  error: result.error || "",
  tileQc: result.tileQc || "",
  tileQcReason: result.tileQcReason || result.qa || "",
  tileQcAction: result.tileQcAction || "",
  keptLiveTile: !result.ok,
  picks: result.picks || null,
  attempts: attempts.map(({ rawDataUri, finalDataUri, ...rest }) => rest),
};
await writeFile(join(outDir, "qc.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ok: result.ok, outDir, attempts: attempts.length, error: result.error || "" }, null, 2));
if (!result.ok) process.exit(2);

function listingFromFlags() {
  const photos = photoArg
    .split(",")
    .map((url) => url.trim())
    .filter((url) => /^https?:\/\//i.test(url));
  return {
    slug: slug || "manual",
    dealer: flag("--dealer"),
    year: Number(flag("--year") || 0),
    make: flag("--make") || "Unknown",
    model: flag("--model") || "Unknown",
    trim: flag("--trim"),
    photos,
  };
}

async function loadPublicVehicle(vehicleSlug) {
  const url = `https://www.palmettoleasing.com/vehicle/${encodeURIComponent(vehicleSlug)}`;
  const res = await fetch(url, { headers: { "user-agent": "palmetto-tile-render-test" } });
  if (!res.ok) throw new Error(`Vehicle page returned ${res.status}`);
  const html = await res.text();
  const photos = extractPhotos(html);
  const title = html.match(/<title>([^<]+)<\/title>/i)?.[1] || "";
  const year = Number(html.match(/year:(\d{4})/)?.[1] || title.match(/\b(19|20)\d{2}\b/)?.[0] || 0);
  const make = html.match(/make:"([^"]+)"/)?.[1] || flag("--make") || "Unknown";
  const model = html.match(/model:"([^"]+)"/)?.[1] || flag("--model") || "Unknown";
  const trim = html.match(/trim:"([^"]*)"/)?.[1] || "";
  const dealer = html.match(/dealer_name:"([^"]+)"/)?.[1] || "";
  return { slug: vehicleSlug, dealer, year, make, model, trim, photos };
}

function extractPhotos(html) {
  const marker = html.indexOf("photos:$R[");
  const start = marker >= 0 ? html.indexOf("=[", marker) + 1 : -1;
  if (start <= 0) return [];
  const end = html.indexOf("]", start);
  if (end < 0) return [];
  const slice = html.slice(start, end + 1).replace(/\\"/g, '"');
  try {
    const parsed = JSON.parse(slice);
    return Array.isArray(parsed) ? parsed.filter((url) => typeof url === "string" && /^https?:\/\//i.test(url)) : [];
  } catch {
    return [...slice.matchAll(/https?:[^"\\]+/g)].map((match) => match[0]);
  }
}

async function writeJpeg(path, dataUri) {
  if (!dataUri?.startsWith("data:image/")) return;
  const comma = dataUri.indexOf(",");
  if (comma < 0) return;
  await writeFile(path, Buffer.from(dataUri.slice(comma + 1), "base64"));
}
