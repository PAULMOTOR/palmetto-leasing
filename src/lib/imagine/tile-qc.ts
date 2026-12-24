/**
 * New-tile QC: measure the tile, and composite onto the empty studio when required.
 * Overhead tiles are always composited. Live three-quarter v2 keeps Imagine's raw
 * floor unless the background check fails. Pixel checks reject and re-render.
 */
import type { ThumbSubject } from "./thumb-prompt";
import { reviewStudioTile, type TileQa } from "./tile-qa";
import {
  rotate180DataUri,
  decodeJpegDataUri,
  decodeJpegBuffer,
  encodeJpegDataUri,
  findCarBox,
  formatPixelFailure,
  scoreTileDataUri,
  scoreTileRaster,
  type Raster,
  type TilePixelScore,
} from "./tile-pixels";
import { TILE_QC } from "./tile-qc-config";
import { readFileSync } from "node:fs";
import { compositeStudioTileDataUri } from "./tile-matte";
import { inventedRearWing } from "./tile-wing";
import { lightingReferencePath, loadStudioTemplate34 } from "./studio-template";
import type { TilePose } from "./tile-qa";
import { stampTileQc, tileQcBlocksShopper, visionUnavailableKeepsTile } from "./tile-qc-policy";

export { stampTileQc, tileQcBlocksShopper };

export type TileQcVerdict = {
  ok: boolean;
  status: "pass" | "fail" | "pending";
  action: "pass" | "composite" | "rotate" | "regenerate";
  reason: string;
  dataUri: string;
  pixel: TilePixelScore | null;
  /** Pixel score of the raw Imagine tile, before any composite or reframe. */
  rawPixel?: TilePixelScore | null;
  vision?: TileQa;
};

async function visionOrSkip(opts: {
  dataUri: string;
  car: ThumbSubject;
  apiKey?: string;
  review?: (input: { dataUri: string; car: ThumbSubject; apiKey: string }) => Promise<TileQa>;
  pose?: TilePose;
  rearSpoiler?: "raised" | "lip" | "none" | "unclear" | "yes" | "no";
  sourcePhotos?: { front?: string; rear?: string };
  topSurfaceFacts?: string;
  topSurface?: {
    facts?: string;
    stripes?: "yes" | "none" | "unclear";
    stripeColour?: string;
    rearDeck?: "glass" | "louvres" | "unclear";
    variant?: string;
  };
}): Promise<TileQa> {
  if (opts.review) {
    return opts.review({ dataUri: opts.dataUri, car: opts.car, apiKey: opts.apiKey || "" });
  }
  if (!opts.apiKey) {
    return {
      ok: false,
      inverted: false,
      notOverhead: false,
      wrongBody: false,
      noseDown: true,
      slightFront: true,
      rearWing: false,
      unavailable: true,
      reason: "qa-unavailable",
    };
  }
  return reviewStudioTile({
    tileDataUri: opts.dataUri,
    car: opts.car,
    apiKey: opts.apiKey,
    pose: opts.pose,
    rearSpoiler: opts.rearSpoiler,
    sourcePhotos: opts.sourcePhotos,
    topSurfaceFacts: opts.topSurfaceFacts,
    topSurface: opts.topSurface,
  });
}

function measuredReason(pixel: TilePixelScore | null, prefix: string): string {
  if (!pixel) return prefix;
  return `${prefix}; fill ${pixel.fill.toFixed(3)}; margin ${pixel.minMargin.toFixed(3)}`;
}

/**
 * QC one newly generated tile. Overhead tiles are placed on the studio template, then measured.
 * Three-quarter v2 is measured raw and composited only if the background check fails.
 * Does not call Imagine. Vision runs at most twice (original, then after a 180° rotate).
 */
export async function qcNewStudioTile(opts: {
  dataUri: string;
  car: ThumbSubject;
  apiKey?: string;
  skipVision?: boolean;
  review?: (input: { dataUri: string; car: ThumbSubject; apiKey: string }) => Promise<TileQa>;
  rearDataUri?: string;
  rearSpoiler?: "raised" | "lip" | "none" | "unclear" | "yes" | "no";
  pose?: TilePose;
  sourcePhotos?: { front?: string; rear?: string };
  topSurfaceFacts?: string;
  topSurface?: {
    facts?: string;
    stripes?: "yes" | "none" | "unclear";
    stripeColour?: string;
    rearDeck?: "glass" | "louvres" | "unclear";
    variant?: string;
  };
}): Promise<TileQcVerdict> {
  let dataUri = opts.dataUri;
  let pixel = scoreTileDataUri(dataUri);
  const rawPixel = pixel;
  if (!pixel) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: "unreadable-tile",
      dataUri,
      pixel: null,
    };
  }

  const segmentationUncertain = Boolean(pixel.segmentationUncertain || pixel.fill >= 0.98);
  if ((pixel.cutoff || pixel.fill >= 0.98) && !segmentationUncertain) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: pixel.fill >= 0.98 ? `segmentation failed; ${formatPixelFailure(pixel)}` : formatPixelFailure(pixel),
      dataUri,
      pixel,
    };
  }

  // Live overhead tiles are always matted onto the studio. Background pixels come from the template.
  // Three-quarter v2 keeps Imagine's raw floor and shadow unless a background flag fails.
  let action: TileQcVerdict["action"] = "pass";
  const threeQuarter = opts.pose === "three-quarter-v2";
  const backgroundFailed =
    pixel.backgroundUniform === false || pixel.hardHorizon === true || pixel.jaggedHalo === true;
  const rawDataUri = dataUri;
  if (!threeQuarter || backgroundFailed) {
    const placed = compositeStudioTileDataUri(
      dataUri,
      threeQuarter ? "three-quarter" : "directional",
      threeQuarter ? loadStudioTemplate34() : undefined,
    );
    if (!placed) {
      if (!threeQuarter) {
        return {
          ok: false,
          status: "fail",
          action: "regenerate",
          reason: "studio-composite-failed",
          dataUri,
          pixel,
          rawPixel,
        };
      }
    } else if (!threeQuarter || compositeKeepsCar(rawDataUri, placed)) {
      action = "composite";
      dataUri = placed;
      pixel = scoreTileDataUri(dataUri);
      if (!pixel) {
        return {
          ok: false,
          status: "fail",
          action: "regenerate",
          reason: "composite-unreadable",
          dataUri,
          pixel,
          rawPixel,
        };
      }
    }
    // A three-quarter composite that drops the roof, wing, or stalks is discarded.
    // The raw attempt stays in QC.
  } else if (threeQuarter && needsReframe(pixel)) {
    const framed = reframeThreeQuarter(dataUri);
    if (framed) {
      dataUri = framed;
      pixel = scoreTileDataUri(dataUri) || pixel;
    }
  }

  if (threeQuarter && coveTooDark(dataUri)) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: "cove too dark",
      dataUri: rawDataUri,
      pixel: rawPixel,
      rawPixel,
    };
  }

  const copiedEarly = copiedLightingReference(dataUri, opts.car);
  if (copiedEarly) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: copiedEarly,
      dataUri,
      pixel,
    };
  }

  if (opts.skipVision) {
    const pixelOk = Boolean(pixel?.ok);
    return {
      ok: pixelOk,
      status: pixelOk ? "pass" : "fail",
      action: pixelOk ? action : "regenerate",
      reason: pixelOk ? measuredReason(pixel, "pixel pass") : pixel ? formatPixelFailure(pixel) : "pixel-fail",
      dataUri,
      pixel,
    };
  }

  let vision = await visionOrSkip({
    dataUri,
    car: opts.car,
    apiKey: opts.apiKey,
    review: opts.review,
    pose: opts.pose,
    rearSpoiler: opts.rearSpoiler,
    sourcePhotos: opts.sourcePhotos,
    topSurfaceFacts: opts.topSurfaceFacts,
    topSurface: opts.topSurface,
  });
  if (!vision.ok && vision.inverted && opts.pose !== "three-quarter-v2") {
    const rotated = rotate180DataUri(dataUri);
    if (rotated) {
      dataUri = rotated;
      action = "rotate";
      const replaced = compositeStudioTileDataUri(dataUri);
      if (replaced) dataUri = replaced;
      pixel = scoreTileDataUri(dataUri);
      vision = await visionOrSkip({
        dataUri,
        car: opts.car,
        apiKey: opts.apiKey,
        review: opts.review,
        pose: opts.pose,
        rearSpoiler: opts.rearSpoiler,
        sourcePhotos: opts.sourcePhotos,
        topSurfaceFacts: opts.topSurfaceFacts,
        topSurface: opts.topSurface,
      });
    }
  }

  if (vision.unavailable || vision.reason === "qa-unavailable") {
    const pixelPass = Boolean(pixel?.ok);
    const decision = visionUnavailableKeepsTile({
      unavailable: true,
      pixelCutoff: false,
      pixelPass,
    });
    const pixelOk = decision.keep;
    return {
      ok: pixelOk,
      status: decision.status === "pending" ? "pending" : "fail",
      action: pixelOk ? action : "regenerate",
      reason: pixelOk ? "qa-pending" : pixel ? formatPixelFailure(pixel) : "pixel-fail",
      dataUri,
      pixel,
      vision,
    };
  }

  const wingFail = inventedRearWing(dataUri, opts.rearDataUri, vision.rearWing, opts.rearSpoiler);
  if (wingFail) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: wingFail,
      dataUri,
      pixel,
      vision,
    };
  }

  const copied = copiedLightingReference(dataUri, opts.car);
  if (copied) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: copied,
      dataUri,
      pixel,
      vision,
    };
  }

  if (!vision.ok) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: visionFailureReason(vision),
      dataUri,
      pixel,
      vision,
    };
  }

  const threeQuarterFrameOk = Boolean(
    opts.pose === "three-quarter-v2" &&
      pixel &&
      !pixel.cutoff &&
      !pixel.segmentationUncertain &&
      pixel.backgroundUniform &&
      !pixel.hardHorizon &&
      !pixel.jaggedHalo &&
      pixel.minMargin >= TILE_QC.minMargin &&
      pixel.fill >= TILE_QC.targetFill - TILE_QC.fillTolerance &&
      pixel.fill <= TILE_QC.targetFill + TILE_QC.fillTolerance &&
      Math.abs(pixel.centroidOffset.x) <= 0.06 &&
      Math.abs(pixel.centroidOffset.y) <= 0.06,
  );
  if (!pixel?.ok && !pixel?.segmentationUncertain && !threeQuarterFrameOk) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: pixel ? formatPixelFailure(pixel) : "pixel-fail",
      dataUri,
      pixel,
      vision,
    };
  }
  if (pixel?.segmentationUncertain && !vision.ok) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: pixel ? formatPixelFailure(pixel) : "pixel-fail",
      dataUri,
      pixel,
      vision,
    };
  }

  return {
    ok: true,
    status: "pass",
    action,
    reason: measuredReason(pixel, "pixel pass"),
    dataUri,
    pixel,
    rawPixel,
    vision,
  };
}

export { inventedRearWing };

/**
 * The F430 Scuderia lighting photo is never an Imagine input.
 * If a non-F430 tile copies that car, its twin silver stripes, or its body, reject it.
 */
function copiedLightingReference(tileDataUri: string, car: ThumbSubject): string | null {
  const blob = `${car.make} ${car.model} ${car.trim || ""}`.toLowerCase();
  if (/f430|scuderia/.test(blob)) return null;
  const tile = decodeJpegDataUri(tileDataUri);
  if (!tile || !findCarBox(tile)) return null;
  if (twinSilverStripes(tile)) return "copied lighting reference stripes";
  if (looksLikeLightingReference(tile)) return "copied lighting reference car";
  return null;
}

let lightingRef: Raster | null | undefined;

function loadLightingReference(): Raster | null {
  if (lightingRef !== undefined) return lightingRef;
  try {
    lightingRef = decodeJpegBuffer(readFileSync(lightingReferencePath()));
  } catch {
    lightingRef = null;
  }
  return lightingRef;
}

/** Tight box from paint and dark trim. The reference shadow is not part of the car. */
function paintBox(tile: Raster): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = tile.width;
  let minY = tile.height;
  let maxX = 0;
  let maxY = 0;
  let n = 0;
  for (let y = 0; y < tile.height; y++) {
    for (let x = 0; x < tile.width; x++) {
      const i = (y * tile.width + x) * 4;
      const c = Math.max(tile.data[i]!, tile.data[i + 1]!, tile.data[i + 2]!) - Math.min(tile.data[i]!, tile.data[i + 1]!, tile.data[i + 2]!);
      const lum = (tile.data[i]! * 299 + tile.data[i + 1]! * 587 + tile.data[i + 2]! * 114) / 1000;
      if (c <= 18 && lum >= 70) continue;
      n += 1;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (n < 80 || maxX <= minX || maxY <= minY) return null;
  return { minX, minY, maxX, maxY };
}

function looksLikeLightingReference(tile: Raster): boolean {
  const ref = loadLightingReference();
  if (!ref) return false;
  const refBox = paintBox(ref);
  const tileBox = paintBox(tile) || findCarBox(tile);
  if (!refBox || !tileBox) return false;
  const side = 32;
  let sum = 0;
  let n = 0;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const rx = Math.round(refBox.minX + ((x + 0.5) / side) * (refBox.maxX - refBox.minX));
      const ry = Math.round(refBox.minY + ((y + 0.5) / side) * (refBox.maxY - refBox.minY));
      const tx = Math.round(tileBox.minX + ((x + 0.5) / side) * (tileBox.maxX - tileBox.minX));
      const ty = Math.round(tileBox.minY + ((y + 0.5) / side) * (tileBox.maxY - tileBox.minY));
      const ri = (Math.min(ref.height - 1, ry) * ref.width + Math.min(ref.width - 1, rx)) * 4;
      const ti = (Math.min(tile.height - 1, ty) * tile.width + Math.min(tile.width - 1, tx)) * 4;
      sum +=
        Math.abs(ref.data[ri]! - tile.data[ti]!) +
        Math.abs(ref.data[ri + 1]! - tile.data[ti + 1]!) +
        Math.abs(ref.data[ri + 2]! - tile.data[ti + 2]!);
      n += 3;
    }
  }
  // A re-composited copy of the reference measures about 21. Other cars measure 48 or more.
  return n > 0 && sum / n < 30;
}

function twinSilverStripes(tile: Raster): boolean {
  const box = findCarBox(tile);
  if (!box) return false;
  const cx = Math.round((box.minX + box.maxX) / 2);
  const y0 = Math.round(box.minY + (box.maxY - box.minY) * 0.62);
  const y1 = Math.round(box.minY + (box.maxY - box.minY) * 0.82);
  let hits = 0;
  let rows = 0;
  for (let y = y0; y <= y1; y += 2) {
    rows += 1;
    const left = stripeLum(tile, cx - 10, y);
    const right = stripeLum(tile, cx + 10, y);
    const mid = stripeLum(tile, cx, y);
    if (left > 140 && right > 140 && mid + 25 < left && mid + 25 < right) hits += 1;
  }
  return rows > 0 && hits / rows > 0.55;
}

function stripeLum(tile: Raster, x: number, y: number): number {
  const xx = Math.max(0, Math.min(tile.width - 1, x));
  const yy = Math.max(0, Math.min(tile.height - 1, y));
  const i = (yy * tile.width + xx) * 4;
  return (tile.data[i]! * 299 + tile.data[i + 1]! * 587 + tile.data[i + 2]! * 114) / 1000;
}

function visionFailureReason(vision: TileQa): string {
  const fails: string[] = [];
  if (vision.inverted || !vision.noseDown) fails.push("nose not toward bottom");
  if (vision.notOverhead || !vision.slightFront) fails.push("camera angle");
  if (vision.wrongBody) fails.push("wrong body");
  if (vision.horizonLine) fails.push("hard horizon");
  if (vision.jaggedHalo) fails.push("jagged halo");
  if (vision.photoMismatch) fails.push(vision.reason || "photo mismatch");
  if (!fails.length) fails.push(vision.reason || "vision rejected");
  return fails.join("; ");
}

function needsReframe(pixel: TilePixelScore): boolean {
  if (pixel.cutoff || !pixel.box) return false;
  if (pixel.minMargin < TILE_QC.minMargin) return true;
  if (pixel.fill > TILE_QC.targetFill + TILE_QC.fillTolerance) return true;
  if (pixel.fill < TILE_QC.targetFill - TILE_QC.fillTolerance) return true;
  return false;
}

/** Scale the whole raw frame to the margin target. This is not a matte composite. */
function reframeThreeQuarter(dataUri: string): string | null {
  const src = decodeJpegDataUri(dataUri);
  if (!src) return null;
  const score = scoreTileRaster(src);
  if (!score.box || score.cutoff) return null;
  const side = TILE_QC.outputSide;
  const box = score.box;
  const long = Math.max(box.maxX - box.minX + 1, box.maxY - box.minY + 1);
  let scale = (TILE_QC.targetFill * side) / long;
  const maxLong = side * (1 - 2 * TILE_QC.minMargin);
  if (long * scale > maxLong) scale = maxLong / long;
  const srcCx = (box.minX + box.maxX) / 2;
  const srcCy = (box.minY + box.maxY) / 2;
  const floor = cornerFloor(src);
  const out = new Uint8Array(side * side * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = floor.r;
    out[i + 1] = floor.g;
    out[i + 2] = floor.b;
    out[i + 3] = 255;
  }
  for (let y = 0; y < side; y++) {
    const sy = srcCy + (y + 0.5 - side / 2) / scale - 0.5;
    for (let x = 0; x < side; x++) {
      const sx = srcCx + (x + 0.5 - side / 2) / scale - 0.5;
      if (sx < 0 || sy < 0 || sx > src.width - 1 || sy > src.height - 1) continue;
      sampleInto(src, sx, sy, out, (y * side + x) * 4);
    }
  }
  return encodeJpegDataUri({ width: side, height: side, data: out }, 90);
}

function compositeKeepsCar(rawUri: string, placedUri: string): boolean {
  const raw = decodeJpegDataUri(rawUri);
  const placed = decodeJpegDataUri(placedUri);
  if (!raw || !placed) return false;
  const before = silhouetteStats(raw);
  const after = silhouetteStats(placed);
  if (!before || !after) return false;
  if (after.area < before.area * 0.97) return false;
  if (after.top < before.top * 0.9) return false;
  if (after.span < before.span * 0.97) return false;
  return true;
}

function silhouetteStats(src: Raster): { area: number; top: number; span: number } | null {
  const box = findCarBox(src);
  if (!box) return null;
  const floor = cornerFloor(src);
  const width = box.maxX - box.minX + 1;
  const height = box.maxY - box.minY + 1;
  if (width < 8 || height < 8) return null;
  let area = 0;
  let top = 0;
  const topLimit = box.minY + Math.round(height * 0.22);
  for (let y = box.minY; y <= box.maxY; y++) {
    for (let x = box.minX; x <= box.maxX; x++) {
      const i = (y * src.width + x) * 4;
      const lum = (src.data[i]! * 299 + src.data[i + 1]! * 587 + src.data[i + 2]! * 114) / 1000;
      const chroma = Math.max(src.data[i]!, src.data[i + 1]!, src.data[i + 2]!) - Math.min(src.data[i]!, src.data[i + 1]!, src.data[i + 2]!);
      if (chroma <= 16 && lum >= floor.lum - 36) continue;
      area += 1;
      if (y <= topLimit) top += 1;
    }
  }
  const norm = width * height;
  return { area: area / norm, top: top / Math.max(1, width * Math.round(height * 0.22)), span: width / src.width };
}

function coveTooDark(dataUri: string): boolean {
  const src = decodeJpegDataUri(dataUri);
  if (!src) return false;
  const band = Math.max(8, Math.round(src.height * 0.06));
  const vals: number[] = [];
  for (let y = 4; y < band; y += 2) {
    for (let x = 8; x < src.width - 8; x += 6) {
      const i = (y * src.width + x) * 4;
      vals.push((src.data[i]! * 299 + src.data[i + 1]! * 587 + src.data[i + 2]! * 114) / 1000);
    }
  }
  if (!vals.length) return false;
  vals.sort((a, b) => a - b);
  const median = vals[Math.floor(vals.length / 2)] || 0;
  // The lighter 812 cove sits near the studio template. A charcoal cove is a mismatch.
  return median < 150;
}

function cornerFloor(src: Raster): { r: number; g: number; b: number; lum: number } {
  const i = 0;
  const r = src.data[i]!;
  const g = src.data[i + 1]!;
  const b = src.data[i + 2]!;
  return { r, g, b, lum: (r * 299 + g * 587 + b * 114) / 1000 };
}

function sampleInto(src: Raster, x: number, y: number, out: Uint8Array, di: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(src.width - 1, x0 + 1);
  const y1 = Math.min(src.height - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  for (let c = 0; c < 3; c++) {
    const i00 = (y0 * src.width + x0) * 4 + c;
    const i10 = (y0 * src.width + x1) * 4 + c;
    const i01 = (y1 * src.width + x0) * 4 + c;
    const i11 = (y1 * src.width + x1) * 4 + c;
    const v0 = src.data[i00]! * (1 - tx) + src.data[i10]! * tx;
    const v1 = src.data[i01]! * (1 - tx) + src.data[i11]! * tx;
    out[di + c] = Math.round(v0 * (1 - ty) + v1 * ty);
  }
  out[di + 3] = 255;
}
