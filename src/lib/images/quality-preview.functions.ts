import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { studioTilePath } from "@/lib/leasing/thumb-url";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import {
  decodeDataUri,
  encodeGalleryDerivative,
  encodeTileDerivative,
} from "./encode.server";
import { fetchGalleryOriginal } from "./prebuild.server";

export type QualitySample = {
  id: string;
  label: string;
  note: string;
  originalBytes: number;
  avif1024Bytes: number;
  webp1024Bytes: number;
  avif600Bytes: number;
  originalSrc: string;
  avif1024Src: string;
  webp1024Src: string;
  avif600Src: string;
};

export type GalleryQualitySample = {
  label: string;
  originalBytes: number;
  thumbBytes: number;
  mainBytes: number;
  originalSrc: string;
  thumbSrc: string;
  mainSrc: string;
  originalWidth: number;
  originalHeight: number;
};

const FALLBACK_TILES: { path: string; label: string; note: string }[] = [
  {
    path: "/api/thumb/marianetti_motors_at_0cad00fe_9361_489c_8ed0_4533af03dc3e.v2",
    label: "2017 Ferrari F12 TDF",
    note: "Red paint, black stripe, cabin visible",
  },
  {
    path: "/api/thumb/ferrari_of_alberta_at_c28f515f_12be_438c_b243_4dd5f9d85f71.v4",
    label: "2011 Ferrari 599",
    note: "Light paint, black roof",
  },
  {
    path: "/api/thumb/marianetti_motors_at_8a730bfe_914d_4e95_adff_ec0fd2b3ae9d.v2",
    label: "1959 Mercedes-Benz 300 SL",
    note: "Chrome bumpers and brightwork",
  },
  {
    path: "/api/thumb/marianetti_motors_at_62b466b6_c38f_4ef3_b34b_21675e8f7877.v2",
    label: "2021 Lamborghini Aventador",
    note: "Orange paint, open cabin",
  },
  {
    path: "/api/thumb/marianetti_motors_at_23c70e0a_7d27_4a9a_88ee_94d89a07257b.v3",
    label: "2019 Ford GT Carbon Series",
    note: "Dark grey body",
  },
  {
    path: "/api/thumb/marianetti_motors_at_c6b948f0_eff6_418d_ad9b_962652470bfd.v2",
    label: "2001 Lamborghini Diablo VT",
    note: "Grey paint, chrome wheels, interior",
  },
  {
    path: "/api/thumb/segal_motorcar_co_inc_at_7de3714a_7cb1_4f2c_baac_cb4011d8377d.v2",
    label: "2007 Bentley Continental",
    note: "Dark blue, chrome grille, cream cabin",
  },
  {
    path: "/api/thumb/toyz_autoart_at_6fc60d9a_b489_4646_a36f_7e88cc11971d.v1",
    label: "2025 Lamborghini Revuelto",
    note: "White paint, mesh wheels, blue interior",
  },
];

const FALLBACK_GALLERY =
  "https://prod.pictures.autoscout24.net/listing-images/0cad00fe-9361-489c-8ed0-4533af03dc3e_a9763d72-f2c3-4fa9-b17c-a17a298708af.jpg";

function toDataUri(buf: Buffer, contentType: string): string {
  return `data:${contentType};base64,${buf.toString("base64")}`;
}

async function fetchPublicTile(path: string): Promise<Buffer | null> {
  const origins = [
    process.env.PUBLIC_SITE_URL?.replace(/\/$/, ""),
    "https://www.palmettoleasing.com",
  ].filter(Boolean) as string[];
  for (const origin of origins) {
    try {
      const res = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 400) return buf;
    } catch {
      /* try next origin */
    }
  }
  return null;
}

async function sampleFromBuffer(
  id: string,
  label: string,
  note: string,
  original: Buffer,
): Promise<QualitySample | null> {
  const avif1024 = await encodeTileDerivative(original, 1024, "avif");
  const webp1024 = await encodeTileDerivative(original, 1024, "webp");
  const avif600 = await encodeTileDerivative(original, 600, "avif");
  if (!avif1024 || !webp1024 || !avif600) return null;
  return {
    id,
    label,
    note,
    originalBytes: original.length,
    avif1024Bytes: avif1024.buffer.length,
    webp1024Bytes: webp1024.buffer.length,
    avif600Bytes: avif600.buffer.length,
    originalSrc: toDataUri(original, "image/jpeg"),
    avif1024Src: toDataUri(avif1024.buffer, "image/avif"),
    webp1024Src: toDataUri(webp1024.buffer, "image/webp"),
    avif600Src: toDataUri(avif600.buffer, "image/avif"),
  };
}

async function loadDbSamples(): Promise<QualitySample[]> {
  try {
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      year: number;
      make: string;
      model: string;
      trim: string;
      thumbnail_url: string;
      tile_rev: number | null;
    }>`
      select id, year, make, model, trim, thumbnail_url, coalesce(tile_rev, 1) as tile_rev
      from vehicles
      where status = 'active'
        and thumbnail_url like 'data:image/%'
      order by price_cents desc
      limit 24
    `;
    const picked = rows.slice(0, 8);
    const out: QualitySample[] = [];
    for (const row of picked) {
      const original = decodeDataUri(row.thumbnail_url);
      if (!original) continue;
      const sample = await sampleFromBuffer(
        row.id,
        vehicleDisplayTitle(row),
        studioTilePath(row.id, row.tile_rev),
        original,
      );
      if (sample) out.push(sample);
    }
    return out;
  } catch {
    return [];
  }
}

async function loadFallbackSamples(): Promise<QualitySample[]> {
  const out: QualitySample[] = [];
  for (const tile of FALLBACK_TILES) {
    const original = await fetchPublicTile(tile.path);
    if (!original) continue;
    const sample = await sampleFromBuffer(tile.path, tile.label, tile.note, original);
    if (sample) out.push(sample);
  }
  return out;
}

async function loadGallerySample(): Promise<GalleryQualitySample | null> {
  const original = await fetchGalleryOriginal(FALLBACK_GALLERY);
  if (!original) return null;
  const thumb = await encodeGalleryDerivative(original, 360, "avif");
  const main = await encodeGalleryDerivative(original, 1920, "avif");
  if (!thumb || !main) return null;
  const sharp = (await import("sharp")).default;
  const meta = await sharp(original).metadata();
  return {
    label: "Ferrari F12 TDF dealer gallery photo",
    originalBytes: original.length,
    thumbBytes: thumb.buffer.length,
    mainBytes: main.buffer.length,
    originalSrc: toDataUri(original, "image/jpeg"),
    thumbSrc: toDataUri(thumb.buffer, "image/avif"),
    mainSrc: toDataUri(main.buffer, "image/avif"),
    originalWidth: meta.width || 0,
    originalHeight: meta.height || 0,
  };
}

let previewCache:
  | {
      tiles: QualitySample[];
      gallery: GalleryQualitySample | null;
      source: string;
    }
  | null = null;

export const loadTileQualityPreview = createServerFn({ method: "GET" }).handler(async () => {
  if (previewCache) return previewCache;
  const dbSamples = await loadDbSamples();
  const tiles = dbSamples.length >= 8 ? dbSamples : await loadFallbackSamples();
  const gallery = await loadGallerySample();
  previewCache = { tiles, gallery, source: dbSamples.length >= 8 ? "database" : "live-public-tiles" };
  return previewCache;
});
