/**
 * New-tile QC: measure the tile, and composite onto the empty studio when required.
 * Live overhead tiles are always composited. Three-quarter v2 keeps Imagine's raw
 * floor unless the background check fails. Pixel checks reject and re-render.
 */
import type { ThumbSubject } from "./thumb-prompt";
import { reviewStudioTile, type TileQa } from "./tile-qa";
import {
  rotate180DataUri,
  decodeJpegDataUri,
  decodeJpegBuffer,
  findCarBox,
  formatPixelFailure,
  rearWingLikely,
  scoreTileDataUri,
  type Raster,
  type TilePixelScore,
} from "./tile-pixels";
import { readFileSync } from "node:fs";
import { compositeStudioTileDataUri } from "./tile-matte";
import { raisedWing } from "./photo-pick";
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
  vision?: TileQa;
};

async function visionOrSkip(opts: {
  dataUri: string;
  car: ThumbSubject;
  apiKey?: string;
  review?: (input: { dataUri: string; car: ThumbSubject; apiKey: string }) => Promise<TileQa>;
  pose?: TilePose;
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
}): Promise<TileQcVerdict> {
  let dataUri = opts.dataUri;
  let pixel = scoreTileDataUri(dataUri);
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
  // Three-quarter v2 keeps Imagine's raw floor and shadow unless the background check fails.
  let action: TileQcVerdict["action"] = "pass";
  const threeQuarter = opts.pose === "three-quarter-v2";
  const backgroundFailed = pixel.backgroundUniform === false;
  if (!threeQuarter || backgroundFailed) {
    action = "composite";
    const placed = compositeStudioTileDataUri(
      dataUri,
      threeQuarter ? "three-quarter" : "directional",
      threeQuarter ? loadStudioTemplate34() : undefined,
    );
    if (!placed) {
      return {
        ok: false,
        status: "fail",
        action: "regenerate",
        reason: "studio-composite-failed",
        dataUri,
        pixel,
      };
    }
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
      };
    }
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
      pixel.minMargin >= 0.03 &&
      pixel.fill >= 0.72 &&
      pixel.fill <= 0.98 &&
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
    vision,
  };
}

function inventedRearWing(
  tileDataUri: string,
  rearDataUri: string | undefined,
  visionWing: boolean,
  rearSpoiler?: "raised" | "lip" | "none" | "unclear" | "yes" | "no",
): string | null {
  const tile = decodeJpegDataUri(tileDataUri);
  const tileWing = Boolean(tile && rearWingLikely(tile)) || visionWing;
  if (!tileWing) return null;
  if (rearSpoiler === "lip") return "invented rear wing; rear photo shows a lip, not a raised wing";
  if (rearSpoiler === "none" || rearSpoiler === "no") return "invented rear wing; rear photo shows none";
  if (raisedWing(rearSpoiler)) return null;
  if (!rearDataUri) return null;
  const rear = decodeJpegDataUri(rearDataUri);
  if (!rear || !findCarBox(rear)) return null;
  if (rearWingLikely(rear)) return null;
  return "invented rear wing; source rear photo shows none";
}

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
  if (!fails.length) fails.push("vision rejected");
  return fails.join("; ");
}
