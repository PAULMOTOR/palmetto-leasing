/**
 * Canonical empty Palmetto studio. Version v1.
 * No vehicle is present — a car in a reference image gets copied.
 *
 * Documented floor (sRGB):
 *   floor  RGB 236, 236, 234
 *   The floor is uniform so every tile shares the same background.
 * Asset: public/vehicles/palmetto-studio-v1.jpg (1024×1024).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeJpegBuffer, decodeJpegDataUri, encodeJpegDataUri, type Raster } from "./tile-pixels.ts";

export const STUDIO_TEMPLATE_VERSION = "v1";
export const STUDIO_TEMPLATE_FILE = "palmetto-studio-v1.jpg";
export const STUDIO_FLOOR = {
  top: { r: 236, g: 236, b: 234 },
  bottom: { r: 236, g: 236, b: 234 },
  centreLift: 0,
} as const;

let cached: Raster | null = null;
let cachedUri: string | null = null;

export function studioTemplatePath(): string {
  return join(process.cwd(), "public/vehicles", STUDIO_TEMPLATE_FILE);
}

export function loadStudioTemplate(): Raster {
  if (cached) return cached;
  try {
    const buf = readFileSync(studioTemplatePath());
    const raster = decodeJpegBuffer(buf);
    if (raster) {
      cached = raster;
      return raster;
    }
  } catch {
    // Serverless deploys may not ship public/ beside the function. The in-memory floor matches v1.
  }
  cached = renderStudioTemplate(1024);
  return cached;
}

export function studioTemplateDataUri(): string {
  if (cachedUri) return cachedUri;
  try {
    const buf = readFileSync(studioTemplatePath());
    cachedUri = `data:image/jpeg;base64,${buf.toString("base64")}`;
    return cachedUri;
  } catch {
    const uri = encodeJpegDataUri(renderStudioTemplate(1024), 92);
    if (!uri) throw new Error("Palmetto studio template is unreadable");
    cachedUri = uri;
    const decoded = decodeJpegDataUri(uri);
    if (decoded) cached = decoded;
    return cachedUri;
  }
}

/** Build the same floor in memory so tests do not depend on JPEG noise. */
export function renderStudioTemplate(side = 1024): Raster {
  const data = new Uint8Array(side * side * 4);
  const { top, bottom, centreLift } = STUDIO_FLOOR;
  for (let y = 0; y < side; y++) {
    const t = side === 1 ? 0 : y / (side - 1);
    for (let x = 0; x < side; x++) {
      const cx = x / Math.max(1, side - 1) - 0.5;
      const cy = y / Math.max(1, side - 1) - 0.42;
      const lift = Math.max(0, 1 - Math.sqrt(cx * cx + cy * cy) * 1.35) * centreLift;
      const i = (y * side + x) * 4;
      data[i] = clampByte(top.r * (1 - t) + bottom.r * t + lift);
      data[i + 1] = clampByte(top.g * (1 - t) + bottom.g * t + lift);
      data[i + 2] = clampByte(top.b * (1 - t) + bottom.b * t + lift);
      data[i + 3] = 255;
    }
  }
  return { width: side, height: side, data };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}
