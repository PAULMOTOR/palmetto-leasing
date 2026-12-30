/**
 * Resize and re-encode delivery copies. No tone, colour, crop, or composite changes.
 */
import { createHash } from "node:crypto";
import sharp from "sharp";
import type { DeliveryFormat } from "./delivery";

export const TILE_AVIF_QUALITY = 70;
export const TILE_WEBP_QUALITY = 88;
export const TILE_JPEG_QUALITY = 90;
export const GALLERY_AVIF_QUALITY = 68;
export const GALLERY_WEBP_QUALITY = 84;
export const GALLERY_JPEG_QUALITY = 88;

export type EncodedImage = {
  buffer: Buffer;
  contentType: string;
  width: number;
  height: number;
  format: DeliveryFormat;
};

export function fingerprintBytes(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex").slice(0, 24);
}

export function decodeDataUri(uri: string): Buffer | null {
  const raw = (uri || "").trim();
  if (!raw.startsWith("data:image/")) return null;
  const comma = raw.indexOf(",");
  if (comma < 12) return null;
  try {
    const buf = Buffer.from(raw.slice(comma + 1).replace(/\s/g, ""), "base64");
    return buf.length >= 400 ? buf : null;
  } catch {
    return null;
  }
}

function contentTypeFor(format: DeliveryFormat): string {
  if (format === "avif") return "image/avif";
  if (format === "webp") return "image/webp";
  return "image/jpeg";
}

async function encodePipeline(
  input: Buffer,
  opts: {
    width: number;
    format: DeliveryFormat;
    square: boolean;
    avifQuality: number;
    webpQuality: number;
    jpegQuality: number;
  },
): Promise<EncodedImage | null> {
  try {
    const image = sharp(input, { failOn: "none", unlimited: false }).rotate();
    const meta = await image.metadata();
    const srcW = meta.width || 0;
    const srcH = meta.height || 0;
    if (srcW < 32 || srcH < 32) return null;

    let pipeline = sharp(input, { failOn: "none" }).rotate();
    if (opts.square) {
      const side = Math.min(opts.width, srcW, srcH);
      if (side < srcW || side < srcH) {
        pipeline = pipeline.resize(side, side, {
          fit: "fill",
          kernel: "lanczos3",
          withoutEnlargement: true,
        });
      }
    } else if (opts.width < srcW) {
      pipeline = pipeline.resize({
        width: opts.width,
        kernel: "lanczos3",
        withoutEnlargement: true,
      });
    }

    let buffer: Buffer;
    if (opts.format === "avif") {
      buffer = await pipeline
        .avif({ quality: opts.avifQuality, effort: 4, chromaSubsampling: "4:4:4" })
        .toBuffer();
    } else if (opts.format === "webp") {
      buffer = await pipeline
        .webp({ quality: opts.webpQuality, effort: 4, smartSubsample: false })
        .toBuffer();
    } else {
      buffer = await pipeline
        .jpeg({ quality: opts.jpegQuality, mozjpeg: true, chromaSubsampling: "4:4:4" })
        .toBuffer();
    }
    const outMeta = await sharp(buffer).metadata();
    return {
      buffer,
      contentType: contentTypeFor(opts.format),
      width: outMeta.width || opts.width,
      height: outMeta.height || opts.width,
      format: opts.format,
    };
  } catch {
    return null;
  }
}

export async function encodeTileDerivative(
  input: Buffer,
  width: number,
  format: DeliveryFormat,
): Promise<EncodedImage | null> {
  // Keep the original 1024 JPEG bytes as the JPEG fallback.
  if (format === "jpeg" && width >= 1024) {
    try {
      const meta = await sharp(input, { failOn: "none" }).metadata();
      if ((meta.width || 0) === 1024 && (meta.height || 0) === 1024 && meta.format === "jpeg") {
        return {
          buffer: input,
          contentType: "image/jpeg",
          width: 1024,
          height: 1024,
          format: "jpeg",
        };
      }
    } catch {
      /* re-encode below */
    }
  }
  return encodePipeline(input, {
    width,
    format,
    square: true,
    avifQuality: TILE_AVIF_QUALITY,
    webpQuality: TILE_WEBP_QUALITY,
    jpegQuality: TILE_JPEG_QUALITY,
  });
}

export async function encodeGalleryDerivative(
  input: Buffer,
  width: number,
  format: DeliveryFormat,
): Promise<EncodedImage | null> {
  return encodePipeline(input, {
    width,
    format,
    square: false,
    avifQuality: GALLERY_AVIF_QUALITY,
    webpQuality: GALLERY_WEBP_QUALITY,
    jpegQuality: GALLERY_JPEG_QUALITY,
  });
}
