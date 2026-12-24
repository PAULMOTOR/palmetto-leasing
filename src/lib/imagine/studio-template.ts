/**
 * Canonical empty Palmetto studio. Version v2.
 * No vehicle is present — a car in a reference image gets copied.
 *
 * The empty floor is a slightly elevated front-camera view: smooth light grey,
 * camera-left a little brighter, near edge a little lighter than the far edge.
 * The F430 Scuderia photo is the lighting and camera reference for people.
 * It is never sent to Imagine.
 *
 * Asset: public/vehicles/palmetto-studio-v2.jpg (1024×1024).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeJpegBuffer, decodeJpegDataUri, encodeJpegDataUri, type Raster } from "./tile-pixels.ts";

export const STUDIO_TEMPLATE_VERSION = "v2";
export const STUDIO_TEMPLATE_FILE = "palmetto-studio-v2.jpg";
export const LIGHTING_REFERENCE_FILE = "palmetto-lighting-f430-scuderia.jpg";
/** Empty template plus text. The car photo is not an Imagine input. */
export const LIGHTING_REFERENCE_SENT_TO_IMAGINE = false;

export const STUDIO_FLOOR = {
  farLeft: { r: 226, g: 226, b: 225 },
  farRight: { r: 218, g: 218, b: 217 },
  nearLeft: { r: 236, g: 236, b: 235 },
  nearRight: { r: 228, g: 228, b: 227 },
} as const;

let cached: Raster | null = null;
let cachedUri: string | null = null;

export function studioTemplatePath(): string {
  return join(process.cwd(), "public/vehicles", STUDIO_TEMPLATE_FILE);
}

export function lightingReferencePath(): string {
  return join(process.cwd(), "public/vehicles", LIGHTING_REFERENCE_FILE);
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
    // Serverless deploys may not ship public/ beside the function. The in-memory floor matches v2.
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
  const { farLeft, farRight, nearLeft, nearRight } = STUDIO_FLOOR;
  for (let y = 0; y < side; y++) {
    const ty = side === 1 ? 0 : y / (side - 1);
    for (let x = 0; x < side; x++) {
      const tx = side === 1 ? 0 : x / (side - 1);
      const i = (y * side + x) * 4;
      data[i] = mix(farLeft.r, farRight.r, nearLeft.r, nearRight.r, tx, ty);
      data[i + 1] = mix(farLeft.g, farRight.g, nearLeft.g, nearRight.g, tx, ty);
      data[i + 2] = mix(farLeft.b, farRight.b, nearLeft.b, nearRight.b, tx, ty);
      data[i + 3] = 255;
    }
  }
  return { width: side, height: side, data };
}

function mix(fl: number, fr: number, nl: number, nr: number, tx: number, ty: number): number {
  const far = fl * (1 - tx) + fr * tx;
  const near = nl * (1 - tx) + nr * tx;
  return Math.max(0, Math.min(255, Math.round(far * (1 - ty) + near * ty)));
}
