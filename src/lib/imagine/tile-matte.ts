/**
 * Soft-matte a generated studio car and composite it onto the empty
 * Palmetto template. Background pixels of the output come from the template.
 */
import { TILE_QC } from "./tile-qc-config.ts";
import {
  decodeJpegDataUri,
  encodeJpegDataUri,
  scoreTileRaster,
  type CarBox,
  type Raster,
} from "./tile-pixels.ts";
import { loadStudioTemplate, renderStudioTemplate } from "./studio-template.ts";

export type MatteResult = {
  raster: Raster;
  box: CarBox;
  fill: number;
  minMargin: number;
};

/** directional paints a left-key shadow. generated keeps Imagine's own shadow and nearby floor. */
export type ShadowMode = "directional" | "generated" | "three-quarter";

export function compositeStudioTileDataUri(
  dataUri: string,
  mode: ShadowMode = "directional",
  template?: Raster,
): string | null {
  const src = decodeJpegDataUri(dataUri);
  if (!src) return null;
  const placed = compositeStudioTile(src, template, mode);
  if (!placed) return null;
  return encodeJpegDataUri(placed.raster, 90);
}

export function compositeStudioTile(src: Raster, template?: Raster, mode: ShadowMode = "directional"): MatteResult | null {
  const studio = template || safeTemplate(src.width);
  const alpha = matteCar(src);
  if (!alpha) return null;
  const box = alphaBox(alpha, src.width, src.height, 0.45);
  if (!box) return null;
  const side = TILE_QC.outputSide;
  const long = Math.max(box.maxX - box.minX + 1, box.maxY - box.minY + 1);
  let scale = (TILE_QC.targetFill * side) / long;
  const maxLong = side * (1 - 2 * TILE_QC.minMargin);
  if (long * scale > maxLong) scale = maxLong / long;
  const srcCx = (box.minX + box.maxX) / 2;
  const srcCy = (box.minY + box.maxY) / 2;
  const out = scaleTemplate(studio, side);
  paintGround(out, src, alpha, srcCx, srcCy, scale, mode);
  blitMattedCar(out, src, alpha, srcCx, srcCy, scale);
  if (mode === "three-quarter") {
    paintTyreReflection(out, alpha, src.width, src.height, srcCx, srcCy, scale);
    scrubLightFringe(out, alpha, src.width, src.height, srcCx, srcCy, scale);
    decontaminateLightRim(out, alpha, src.width, src.height, srcCx, srcCy, scale);
  }
  const measured = scoreTileRaster(out);
  if (measured.minMargin < TILE_QC.minMargin + 0.004 || measured.fill > TILE_QC.targetFill + TILE_QC.fillTolerance) {
    const shrink = Math.min(
      TILE_QC.targetFill / Math.max(0.01, measured.fill),
      (1 - 2 * TILE_QC.minMargin) / Math.max(0.01, measured.fill),
    );
    if (shrink < 0.999) {
      scale *= shrink;
      const retry = scaleTemplate(studio, side);
      paintGround(retry, src, alpha, srcCx, srcCy, scale, mode);
      blitMattedCar(retry, src, alpha, srcCx, srcCy, scale);
      if (mode === "three-quarter") {
        paintTyreReflection(retry, alpha, src.width, src.height, srcCx, srcCy, scale);
        scrubLightFringe(retry, alpha, src.width, src.height, srcCx, srcCy, scale);
        decontaminateLightRim(retry, alpha, src.width, src.height, srcCx, srcCy, scale);
      }
      return finishPlaced(retry);
    }
  }
  return finishPlaced(out);
}

function finishPlaced(out: Raster): MatteResult | null {
  const score = scoreTileRaster(out);
  if (!score.box) return null;
  return { raster: out, box: score.box, fill: score.fill, minMargin: score.minMargin };
}

/**
 * Soft alpha in 0..1.
 * Coloured cars are grown from paint and dark trim, then the dealer-floor
 * halo is peeled. Pale cars keep a closed outline so white bodywork stays.
 */
export function matteCar(src: Raster): Float32Array | null {
  const studio = studioSilhouette(src);
  if (studio) return studio;
  const { width: w, height: h, data } = src;
  const model = localFloorModel(src);
  const res = residualMap(src, model);
  const grad = gradientMag(src);
  let chromaSeeds = 0;
  for (let p = 0; p < w * h; p++) {
    if (chromaAt(data, p * 4) > floorChroma(model, p) + 22) chromaSeeds += 1;
  }
  // White and silver paint sits close to the floor. The outline has to stay closed
  // or the flood leaks through the roof.
  const pale = chromaSeeds < w * h * 0.035;
  const fg = pale ? paleBodyMask(src, model, grad) : colourBodyMask(src, model, res, grad);
  peelFringe(fg, src, model, res, grad, pale);
  peelContactShadow(fg, src, model);
  if (!pale) {
    fillMaskHoles(fg, w, h);
    growBrightPanels(fg, src, model);
    peelDarkHalo(fg, src, model);
  }
  keepLargestMask(fg, w, h);
  fillMaskHoles(fg, w, h);
  recoverEdge(fg, src, model, pale);
  defringeHalo(fg, src, model);
  keepLargestMask(fg, w, h);
  fillMaskHoles(fg, w, h);
  defringeHalo(fg, src, model);
  peelGreyShelf(fg, src, model);

  let kept = 0;
  for (let p = 0; p < fg.length; p++) if (fg[p]) kept += 1;
  // A wall/floor line can seal the lower studio and fillMaskHoles then claims the floor.
  if (kept > w * h * 0.48) {
    const salvage = salvageBodyMask(src);
    if (!salvage) return null;
    fg.set(salvage);
    kept = 0;
    for (let p = 0; p < fg.length; p++) if (fg[p]) kept += 1;
  }
  if (kept < w * h * 0.02) return null;
  // A matte that claims nearly the whole frame is a failed segmentation, not a car.
  if (kept > w * h * 0.92) return null;

  return featherAlpha(softAlpha(fg, src, model, res, pale), w, h);
}

/**
 * Studio tiles sit on a light floor. Flood that floor, keep the closed body,
 * and leave the cast shadow behind so the composite can paint a soft one.
 */
function studioSilhouette(src: Raster): Float32Array | null {
  const { width: w, height: h, data } = src;
  const bg = floodLightFloor(src);
  let floor = 0;
  for (let p = 0; p < bg.length; p++) if (bg[p]) floor += 1;
  if (floor < w * h * 0.28) return null;

  const grad = gradientMag(src);
  const edge = new Uint8Array(w * h);
  for (let p = 0; p < edge.length; p++) {
    if (bg[p]) continue;
    const i = p * 4;
    if (grad[p]! > 14 || chromaAt(data, i) > 18 || lumAt(data, i) < 28) edge[p] = 1;
  }
  const closed = dilate(edge, w, h, 2);
  for (let p = 0; p < closed.length; p++) if (bg[p]) closed[p] = 0;

  const outside = new Uint8Array(bg);
  const stack: number[] = [];
  for (let p = 0; p < bg.length; p++) if (bg[p]) stack.push(p);
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = yy * w + xx;
      if (outside[q] || closed[q]) continue;
      outside[q] = 1;
      stack.push(q);
    }
  }

  const fg = new Uint8Array(w * h);
  for (let p = 0; p < fg.length; p++) fg[p] = outside[p] ? 0 : 1;
  fillMaskHoles(fg, w, h);
  peelShadowRing(fg, src);
  peelLightFringe(fg, src);
  peelMixedFringe(fg, src);
  restoreBodyEdge(fg, src);
  keepLargestMask(fg, w, h);
  fillMaskHoles(fg, w, h);
  peelLightFringe(fg, src);
  peelMixedFringe(fg, src);
  restoreBodyEdge(fg, src);
  keepLargestMask(fg, w, h);
  peelFloorShadow(fg, src);
  peelLightFringe(fg, src);
  peelMixedFringe(fg, src);
  keepLargestMask(fg, w, h);

  let kept = 0;
  for (let p = 0; p < fg.length; p++) if (fg[p]) kept += 1;
  if (kept < w * h * 0.03 || kept > w * h * 0.48) return null;

  // Pull the matte in by one pixel so a light or dark fringe stays outside the car.
  const tight = erodeOnce(fg, w, h);
  restoreDarkEdge(tight, fg, src);
  peelShadowRing(tight, src);
  peelFloorShadow(tight, src);
  dropLooseCrumbs(tight, src);
  restoreBodyEdge(tight, src);
  keepLargestMask(tight, w, h);
  fillMaskHoles(tight, w, h);
  peelGlassFringe(tight, src);
  peelDarkFringe(tight, src);
  restoreBodyEdge(tight, src);
  recoverNearbyParts(tight, src);
  peelGlassFringe(tight, src);
  peelDarkFringe(tight, src);
  fillEdgeBites(tight, src);
  peelLightRim(tight, src);
  peelGlassFringe(tight, src);
  closeDarkBites(tight, src);
  keepLargestMask(tight, w, h);
  // A short feather smooths the silhouette without growing a halo back over the floor.
  const soft = blurMask(tight, w, h, 2);
  const alpha = new Float32Array(w * h);
  for (let p = 0; p < alpha.length; p++) {
    if (tight[p] && soft[p]! >= 0.55) alpha[p] = 1;
    else if (tight[p]) alpha[p] = Math.max(soft[p]!, 0.62);
    else {
      const i = p * 4;
      // A light floor pixel outside the matte must not paint a halo around the body.
      if (lumAt(data, i) > 155 && chromaAt(data, i) < 22) alpha[p] = 0;
      else alpha[p] = Math.min(0.32, soft[p]! * 0.4);
    }
  }
  return alpha;
}

/** Drop shadow crumbs the flood left beside the sill. */
function dropLooseCrumbs(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  const drop: number[] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (!fg[p]) continue;
      const i = p * 4;
      // Keep paint, even on a thin mirror stalk.
      if (chromaAt(data, i) > 16 || lumAt(data, i) < 28) continue;
      let n = 0;
      if (fg[p - 1]) n += 1;
      if (fg[p + 1]) n += 1;
      if (fg[p - w]) n += 1;
      if (fg[p + w]) n += 1;
      if (n <= 1) drop.push(p);
    }
  }
  for (const p of drop) fg[p] = 0;
}

/**
 * Flood the cast shadow off a light studio floor.
 * The flood stops at paint, a sharp body edge, or a tyre that goes darker.
 */
function peelFloorShadow(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  const floor = lightFloorLum(src);
  if (floor < 176) return;
  const grad = gradientMag(src);
  let minY = h;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!fg[y * w + x]) continue;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  // Glass and the roof sit high. The cast shadow sits beside and below the body.
  const shadowTop = minY + Math.round((maxY - minY) * 0.34);
  const stack: number[] = [];
  for (let p = 0; p < fg.length; p++) if (!fg[p]) stack.push(p);
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 2 || yy < 2 || xx >= w - 2 || yy >= h - 2) continue;
      if (yy < shadowTop) continue;
      const q = yy * w + xx;
      if (!fg[q]) continue;
      const i = q * 4;
      const lum = lumAt(data, i);
      if (chromaAt(data, i) > 12 || lum < 30 || lum > floor - 42 || grad[q]! > 11) continue;
      // A body edge jumps to the floor within a few pixels. A cast shadow stays dark.
      const ox = Math.max(0, Math.min(w - 1, xx - dx * 5));
      const oy = Math.max(0, Math.min(h - 1, yy - dy * 5));
      const outward = lumAt(data, (oy * w + ox) * 4);
      if (outward > floor - 36 || Math.abs(outward - lum) > 20) continue;
      let blocked = false;
      for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const n = (yy + sy) * w + (xx + sx);
        if (!fg[n]) continue;
        const ni = n * 4;
        if (chromaAt(data, ni) > 16 || lumAt(data, ni) < 26) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      fg[q] = 0;
      stack.push(q);
    }
  }
}

/** Fill a one-pixel bite in a dark splitter or sill. Light floor stays outside. */
function closeDarkBites(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  const add: number[] = [];
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const p = y * w + x;
      if (fg[p]) continue;
      const i = p * 4;
      if (lumAt(data, i) > 92 || chromaAt(data, i) > 20) continue;
      let n = 0;
      if (fg[p - 1]) n += 1;
      if (fg[p + 1]) n += 1;
      if (fg[p - w]) n += 1;
      if (fg[p + w]) n += 1;
      if (n >= 3) add.push(p);
    }
  }
  for (const p of add) fg[p] = 1;
}

/**
 * Drop a light rim that sits one or two pixels inside the silhouette.
 * Glass, pillars, and dark paint stay. A pale panel stays when the inward body is also pale.
 */
function peelLightRim(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  const dist = outsideDistance(fg, w, h);
  for (let iter = 0; iter < 3; iter++) {
    const drop: number[] = [];
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const p = y * w + x;
        if (!fg[p] || dist[p]! > 2) continue;
        const i = p * 4;
        const lum = lumAt(data, i);
        if (lum < 118 || chromaAt(data, i) > 26) continue;
        if (paleInteriorNeighbour(fg, src, x, y)) continue;
        let floorNear = false;
        let darkIn = false;
        let bodyLum = 0;
        let bodyN = 0;
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= h - 1) continue;
            const q = yy * w + xx;
            const ql = lumAt(data, q * 4);
            if (!fg[q] && ql > 165) floorNear = true;
            if (fg[q] && dist[q]! > dist[p]! && ql < lum - 26) darkIn = true;
            if (fg[q] && dist[q]! >= 3) {
              bodyLum += ql;
              bodyN += 1;
            }
          }
        }
        if (!floorNear || !darkIn) continue;
        if (bodyN && lum < bodyLum / bodyN + 18) continue;
        drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
}

function outsideDistance(fg: Uint8Array, w: number, h: number): Uint8Array {
  const dist = new Uint8Array(w * h);
  dist.fill(255);
  const queue: number[] = [];
  for (let p = 0; p < fg.length; p++) {
    if (fg[p]) continue;
    dist[p] = 0;
    queue.push(p);
  }
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!;
    const d = dist[p]!;
    if (d >= 4) continue;
    const x = p % w;
    const y = (p - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = yy * w + xx;
      if (dist[q]! <= d + 1) continue;
      dist[q] = d + 1;
      queue.push(q);
    }
  }
  return dist;
}

/** Drop a bright glass or wall fringe. Pale stripes stay because an interior neighbour is pale. */
function peelGlassFringe(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  let minY = h;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!fg[y * w + x]) continue;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  // Glass and the A-pillar sit in the upper body. Headlights stay.
  const glassBottom = minY + Math.round((maxY - minY) * 0.48);
  for (let iter = 0; iter < 4; iter++) {
    const drop: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (y > glassBottom) continue;
        if (!fg[p]) continue;
        if (fg[p - 1] && fg[p + 1] && fg[p - w] && fg[p + w]) continue;
        const i = p * 4;
        if (lumAt(data, i) < 128 || chromaAt(data, i) > 24) continue;
        if (paleInteriorNeighbour(fg, src, x, y)) continue;
        let lightOutside = false;
        let darkInside = false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const q = (y + dy) * w + (x + dx);
          if (!fg[q] && lumAt(data, q * 4) > 170) lightOutside = true;
          if (fg[q] && lumAt(data, q * 4) < lumAt(data, i) - 28) darkInside = true;
        }
        if (lightOutside && darkInside) drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
}

/** Fill small bites in the silhouette. Light floor stays outside. */
function fillEdgeBites(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  for (let iter = 0; iter < 3; iter++) {
    const add: number[] = [];
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const p = y * w + x;
        if (fg[p]) continue;
        const i = p * 4;
        if (lumAt(data, i) > 150 && chromaAt(data, i) < 18) continue;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            if (fg[(y + dy) * w + (x + dx)]) n += 1;
          }
        }
        if (n >= 5) add.push(p);
      }
    }
    if (!add.length) break;
    for (const p of add) fg[p] = 1;
  }
}

/** Drop a dark floor-shadow lip. Near-black tyres and splitters stay. */
function peelDarkFringe(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  const floor = lightFloorLum(src);
  for (let iter = 0; iter < 4; iter++) {
    const drop: number[] = [];
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const p = y * w + x;
        if (!fg[p]) continue;
        if (fg[p - 1] && fg[p + 1] && fg[p - w] && fg[p + w]) continue;
        const i = p * 4;
        const lum = lumAt(data, i);
        if (chromaAt(data, i) > 18 || lum < 46 || lum > Math.min(120, floor - 40)) continue;
        let outLum = 0;
        let outN = 0;
        let inLum = 0;
        let inN = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const q = (y + dy) * w + (x + dx);
            if (!fg[q]) {
              outLum += lumAt(data, q * 4);
              outN += 1;
            } else if (fg[q - 1] && fg[q + 1] && fg[q - w] && fg[q + w]) {
              inLum += lumAt(data, q * 4);
              inN += 1;
            }
          }
        }
        if (outN < 2 || inN < 1) continue;
        const outside = outLum / outN;
        const inside = inLum / inN;
        // Shadow sits between the body and the lit floor. Body paint is closer to the interior.
        if (outside > lum + 18 && Math.abs(lum - outside) + 6 < Math.abs(lum - inside)) drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
}

/**
 * Put back a mirror or stalk that a peel disconnected from the body.
 * A floor-shadow blob stays out: it is large, low-chroma, and not a thin part.
 */
function recoverNearbyParts(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  const floor = lightFloorLum(src);
  const near = dilate(fg, w, h, 36);
  const seen = new Uint8Array(w * h);
  const part = (p: number) => {
    const i = p * 4;
    const lum = lumAt(data, i);
    const chroma = chromaAt(data, i);
    if (chroma > 16) return true;
    return lum < 96 && lum < floor - 48;
  };
  for (let start = 0; start < fg.length; start++) {
    if (seen[start] || fg[start] || !near[start] || !part(start)) continue;
    const blob: number[] = [];
    const stack = [start];
    seen[start] = 1;
    let chroma = false;
    let touches = false;
    while (stack.length) {
      const p = stack.pop()!;
      blob.push(p);
      if (chromaAt(data, p * 4) > 16) chroma = true;
      const x = p % w;
      const y = (p - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= h - 1) continue;
        const q = yy * w + xx;
        if (fg[q]) {
          touches = true;
          continue;
        }
        if (seen[q] || !near[q] || !part(q)) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    if (blob.length > 4800) continue;
    if (!chroma && blob.length > 700) continue;
    if (!touches) {
      // Bridge a one-pixel gap between a mirror stalk and the body.
      let bridged = false;
      for (const p of blob) {
        const x = p % w;
        const y = (p - x) / w;
        for (let dy = -3; dy <= 3 && !bridged; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= h - 1) continue;
            if (fg[yy * w + xx]) {
              bridged = true;
              break;
            }
          }
        }
      }
      if (!bridged) continue;
      for (const p of blob) {
        const x = p % w;
        const y = (p - x) / w;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const q = (y + dy) * w + (x + dx);
            if (fg[q]) continue;
            const lum = lumAt(data, q * 4);
            if (lum < 110 && chromaAt(data, q * 4) < 28) fg[q] = 1;
          }
        }
      }
    }
    for (const p of blob) fg[p] = 1;
  }
}

/** Lit studio floor, ignoring a dark wall in the top corners. */
function lightFloorLum(src: Raster): number {
  const { width: w, height: h, data } = src;
  const vals: number[] = [];
  const band = Math.max(4, Math.round(h * 0.04));
  for (let y = h - band; y < h; y++) {
    for (let x = 0; x < w; x += 3) {
      const i = (y * w + x) * 4;
      if (chromaAt(data, i) > 18) continue;
      const lum = lumAt(data, i);
      if (lum >= 160) vals.push(lum);
    }
  }
  if (vals.length < 8) return cornerFloorLum(src);
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)] || cornerFloorLum(src);
}

function cornerFloorLum(src: Raster): number {
  const floor = cornerFloor(src);
  return (floor.r * 299 + floor.g * 587 + floor.b * 114) / 1000;
}

function erodeOnce(fg: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(fg);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (!fg[p]) continue;
      if (!fg[p - 1] || !fg[p + 1] || !fg[p - w] || !fg[p + w]) out[p] = 0;
    }
  }
  return out;
}

/** Keep a dark tyre, splitter, or sill pixel that the one-pixel erosion clipped. */
function restoreDarkEdge(tight: Uint8Array, original: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (tight[p] || !original[p]) continue;
      const i = p * 4;
      // Only near-black rubber or paint. A mid-dark floor shadow stays out.
      if (lumAt(data, i) > 36 && chromaAt(data, i) < 22) continue;
      if (tight[p - 1] || tight[p + 1] || tight[p - w] || tight[p + w]) tight[p] = 1;
    }
  }
}

function floodLightFloor(src: Raster): Uint8Array {
  const { width: w, height: h, data } = src;
  const bg = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (bg[p]) return;
    const i = p * 4;
    if (lumAt(data, i) < 150 || chromaAt(data, i) > 22) return;
    bg[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    const i = p * 4;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = yy * w + xx;
      if (bg[q]) continue;
      const j = q * 4;
      if (chromaAt(data, j) > 22 || lumAt(data, j) < 148) continue;
      const jump = Math.hypot(data[i]! - data[j]!, data[i + 1]! - data[j + 1]!, data[i + 2]! - data[j + 2]!);
      if (jump > 28 && Math.abs(lumAt(data, i) - lumAt(data, j)) > 18) continue;
      bg[q] = 1;
      stack.push(q);
    }
  }
  return bg;
}

/** Peel a low-chroma shadow rim that the closed edge trapped around the body. */
function peelShadowRing(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  for (let iter = 0; iter < 10; iter++) {
    const drop: number[] = [];
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const p = y * w + x;
        if (!fg[p]) continue;
        if (fg[p - 1] && fg[p + 1] && fg[p - w] && fg[p + w]) continue;
        const i = p * 4;
        if (chromaAt(data, i) > 20) continue;
        let fr = 0;
        let fgC = 0;
        let fb = 0;
        let fn = 0;
        let br = 0;
        let bgC = 0;
        let bb = 0;
        let bn = 0;
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= h - 1) continue;
            const q = yy * w + xx;
            const qi = q * 4;
            if (!fg[q]) {
              fr += data[qi]!;
              fgC += data[qi + 1]!;
              fb += data[qi + 2]!;
              fn += 1;
            } else if (fg[q - 1] && fg[q + 1] && fg[q - w] && fg[q + w]) {
              br += data[qi]!;
              bgC += data[qi + 1]!;
              bb += data[qi + 2]!;
              bn += 1;
            }
          }
        }
        if (fn < 2 || bn < 2) {
          drop.push(p);
          continue;
        }
        const toOut = Math.hypot(data[i]! - fr / fn, data[i + 1]! - fgC / fn, data[i + 2]! - fb / fn);
        const toIn = Math.hypot(data[i]! - br / bn, data[i + 1]! - bgC / bn, data[i + 2]! - bb / bn);
        const floorLum = (fr / fn) * 0.299 + (fgC / fn) * 0.587 + (fb / fn) * 0.114;
        if (toOut + 8 < toIn) drop.push(p);
        else if (lumAt(data, i) < floorLum - 18 && toIn > 22 && chromaAt(data, i) < 16) drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
}

/** Drop a bright dealer-floor fringe. A white splitter stays when it continues a pale panel. */
function peelLightFringe(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  for (let iter = 0; iter < 6; iter++) {
    const drop: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!fg[p]) continue;
        if (fg[p - 1] && fg[p + 1] && fg[p - w] && fg[p + w]) continue;
        const i = p * 4;
        if (lumAt(data, i) < 188 || chromaAt(data, i) > 26) continue;
        if (paleInteriorNeighbour(fg, src, x, y)) continue;
        drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
}

/** Restore a splitter lip or mirror edge the peel clipped. Soft floor shadow stays out. */
function restoreBodyEdge(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  for (let iter = 0; iter < 4; iter++) {
    const add: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (fg[p]) continue;
        const i = p * 4;
        const lum = lumAt(data, i);
        const chroma = chromaAt(data, i);
        if (lum > 78 && chroma < 20) continue;
        let touch = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          if (fg[(y + dy) * w + (x + dx)]) touch += 1;
        }
        if (touch >= 1 && (lum < 70 || chroma > 18)) add.push(p);
      }
    }
    if (!add.length) break;
    for (const p of add) fg[p] = 1;
  }
}

/** Peel a mixed edge pixel that matches the nearby floor more than the body. */
function peelMixedFringe(fg: Uint8Array, src: Raster) {
  const { width: w, height: h, data } = src;
  for (let iter = 0; iter < 5; iter++) {
    const drop: number[] = [];
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const p = y * w + x;
        if (!fg[p]) continue;
        if (fg[p - 1] && fg[p + 1] && fg[p - w] && fg[p + w]) continue;
        const i = p * 4;
        if (chromaAt(data, i) > 24) continue;
        let outR = 0;
        let outG = 0;
        let outB = 0;
        let outN = 0;
        let inR = 0;
        let inG = 0;
        let inB = 0;
        let inN = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= h - 1) continue;
            const q = yy * w + xx;
            const qi = q * 4;
            if (!fg[q]) {
              outR += data[qi]!;
              outG += data[qi + 1]!;
              outB += data[qi + 2]!;
              outN += 1;
            } else if (fg[q - 1] && fg[q + 1] && fg[q - w] && fg[q + w]) {
              inR += data[qi]!;
              inG += data[qi + 1]!;
              inB += data[qi + 2]!;
              inN += 1;
            }
          }
        }
        if (outN < 2 || inN < 1) continue;
        const toOut = Math.hypot(data[i]! - outR / outN, data[i + 1]! - outG / outN, data[i + 2]! - outB / outN);
        const toIn = Math.hypot(data[i]! - inR / inN, data[i + 1]! - inG / inN, data[i + 2]! - inB / inN);
        if (toOut + 10 < toIn && lumAt(data, i) > 120) drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
}

/** Drop a flat mid-grey shelf stuck to the silhouette. Soft contact shadow stays out of the matte. */
function peelGreyShelf(fg: Uint8Array, src: Raster, model: Float32Array) {
  const { width: w, height: h, data } = src;
  for (let iter = 0; iter < 8; iter++) {
    const drop: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!fg[p]) continue;
        if (fg[p - 1] && fg[p + 1] && fg[p - w] && fg[p + w]) continue;
        const i = p * 4;
        if (chromaAt(data, i) > floorChroma(model, p) + 12) continue;
        const L = lumAt(data, i);
        if (L < 112 || L > 168) continue;
        drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
  keepLargestMask(fg, w, h);
}

/** Rebuild a car mask from paint and dark trim when a horizon line fooled the flood fill. */
function salvageBodyMask(src: Raster): Uint8Array | null {
  const { width: w, height: h, data } = src;
  const seed = new Uint8Array(w * h);
  for (let p = 0; p < seed.length; p++) {
    const i = p * 4;
    if (chromaAt(data, i) > 18 || lumAt(data, i) < 72) seed[p] = 1;
  }
  const fg = dilate(seed, w, h, 2);
  keepLargestMask(fg, w, h);
  fillSmallHoles(fg, w, h, Math.round(w * h * 0.04));
  peelGreyShelf(fg, src, localFloorModel(src));
  let kept = 0;
  for (let p = 0; p < fg.length; p++) if (fg[p]) kept += 1;
  if (kept < w * h * 0.02 || kept > w * h * 0.48) return null;
  return fg;
}

function fillSmallHoles(fg: Uint8Array, w: number, h: number, maxHole: number) {
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (outside[p] || fg[p]) return;
    outside[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  const seen = new Uint8Array(w * h);
  for (let start = 0; start < fg.length; start++) {
    if (seen[start] || fg[start] || outside[start]) continue;
    const blob: number[] = [];
    const walk = [start];
    seen[start] = 1;
    while (walk.length) {
      const p = walk.pop()!;
      blob.push(p);
      const x = p % w;
      const y = (p - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx;
        if (seen[q] || fg[q] || outside[q]) continue;
        seen[q] = 1;
        walk.push(q);
      }
    }
    if (blob.length <= maxHole) for (const p of blob) fg[p] = 1;
  }
}

/** Paint and dark glass/tyres seed the car. The grey cut-out halo is not a seed. */
function colourBodyMask(src: Raster, model: Float32Array, res: Float32Array, grad: Float32Array): Uint8Array {
  const { width: w, height: h, data } = src;
  const seed = new Uint8Array(w * h);
  for (let p = 0; p < seed.length; p++) {
    const i = p * 4;
    const floorLum = lumAt(model, p * 3);
    // Mid-grey contact shadow is not a seed. Glass and tyres are darker, or sit next to paint.
    if (chromaAt(data, i) > floorChroma(model, p) + 16 || lumAt(data, i) < Math.min(78, floorLum - 90)) seed[p] = 1;
  }
  const fg = dilate(seed, w, h, 1);
  for (let p = 0; p < fg.length; p++) {
    if (!fg[p]) continue;
    const i = p * 4;
    if (res[p]! < 14 && chromaAt(data, i) <= floorChroma(model, p) + 10 && grad[p]! < 8) fg[p] = 0;
  }
  fillMaskHoles(fg, w, h);
  keepLargestMask(fg, w, h);
  // Dark trim that touches paint belongs to the car. Mid-grey contact shadow stays out.
  const dark = new Uint8Array(w * h);
  for (let p = 0; p < dark.length; p++) {
    if (lumAt(data, p * 4) < Math.min(78, lumAt(model, p * 3) - 90)) dark[p] = 1;
  }
  for (let iter = 0; iter < 10; iter++) {
    const add: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (fg[p] || !dark[p]) continue;
        if (fg[p - 1] || fg[p + 1] || fg[p - w] || fg[p + w]) add.push(p);
      }
    }
    if (!add.length) break;
    for (const p of add) fg[p] = 1;
  }
  keepLargestMask(fg, w, h);
  fillMaskHoles(fg, w, h);
  return fg;
}

/**
 * Close the dark body outline and fill the pale panels.
 * Soft contact shadow stays walkable so it is not treated as bodywork.
 */
function paleBodyMask(src: Raster, model: Float32Array, grad: Float32Array): Uint8Array {
  const { width: w, height: h, data } = src;
  const barrier = new Uint8Array(w * h);
  for (let p = 0; p < barrier.length; p++) {
    const i = p * 4;
    if (grad[p]! > 5.5 || lumAt(data, i) < 110 || chromaAt(data, i) > floorChroma(model, p) + 16) barrier[p] = 1;
  }
  const closed = dilate(barrier, w, h, 3);
  const bg = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (bg[p] || closed[p]) return;
    bg[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  const fg = new Uint8Array(w * h);
  for (let p = 0; p < fg.length; p++) fg[p] = bg[p] ? 0 : 1;
  fillMaskHoles(fg, w, h);
  keepLargestMask(fg, w, h);
  return fg;
}

function recoverEdge(fg: Uint8Array, src: Raster, model: Float32Array, pale: boolean) {
  const { width: w, height: h, data } = src;
  const add: number[] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (fg[p]) continue;
      if (!fg[p - 1] && !fg[p + 1] && !fg[p - w] && !fg[p + w]) continue;
      const i = p * 4;
      if (pale) {
        const floorLum = lumAt(model, p * 3);
        const L = lumAt(data, i);
        // Recover a pale panel edge. Soft floor shadow stays out.
        const edge =
          Math.abs(lumAt(data, i) - lumAt(data, i + 4)) + Math.abs(lumAt(data, i) - lumAt(data, i + w * 4));
        if (L < floorLum - 8 && edge > 8) add.push(p);
        else if (L > floorLum + 8) add.push(p);
        continue;
      }
      if (chromaAt(data, i) > floorChroma(model, p) + 12) {
        add.push(p);
        continue;
      }
      // A bright pixel is bodywork only when it continues a pale panel or stripe.
      // A bright ring around coloured paint is the cut-out halo.
      if (lumAt(data, i) > lumAt(model, p * 3) + 10 && paleInteriorNeighbour(fg, src, x, y)) add.push(p);
    }
  }
  for (const p of add) fg[p] = 1;
}

function softAlpha(
  fg: Uint8Array,
  src: Raster,
  model: Float32Array,
  res: Float32Array,
  pale: boolean,
): Float32Array {
  const { width: w, height: h, data } = src;
  const blurred = blurMask(fg, w, h, 2);
  const alpha = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const i = p * 4;
      const floorLike =
        res[p]! < 13 &&
        chromaAt(data, i) <= floorChroma(model, p) + 8 &&
        lumAt(data, i) > lumAt(model, p * 3) - 16;
      if (floorLike && !fg[p]) continue;
      const edge = blurred[p]! < 0.92;
      const paleFringe =
        edge && lumAt(data, i) > 198 && chromaAt(data, i) < 28 && !paleInteriorNeighbour(fg, src, x, y);
      const glassOrCabin = lumAt(data, i) < 92 || (fg[p] && lumAt(data, i) > lumAt(model, p * 3) + 18 && !paleFringe);
      if (fg[p] && (blurred[p]! >= 0.92 || glassOrCabin)) {
        alpha[p] = 1;
        continue;
      }
      if (paleFringe) continue;
      const cover = blurred[p]!;
      if (cover <= 0.05 && !fg[p]) continue;
      if (!pale && !floorLike) {
        const estimated = colourAlpha(src, model, fg, x, y);
        if (estimated != null) {
          alpha[p] = estimated;
          continue;
        }
      }
      if (floorLike) continue;
      alpha[p] = fg[p] ? Math.max(cover, 0.78) : cover * 0.8;
    }
  }
  return alpha;
}

/** Partial coverage from the local floor and the nearest solid body colour. */
function colourAlpha(src: Raster, model: Float32Array, fg: Uint8Array, x: number, y: number): number | null {
  const { width: w, height: h, data } = src;
  const p = y * w + x;
  let fr = 0;
  let fgC = 0;
  let fb = 0;
  let fn = 0;
  let br = 0;
  let bg = 0;
  let bb = 0;
  let bn = 0;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = yy * w + xx;
      const qi = q * 4;
      if (!fg[q]) {
        fr += data[qi]!;
        fgC += data[qi + 1]!;
        fb += data[qi + 2]!;
        fn += 1;
      } else if (chromaAt(data, qi) > floorChroma(model, q) + 18 || lumAt(data, qi) < lumAt(model, q * 3) - 50) {
        br += data[qi]!;
        bg += data[qi + 1]!;
        bb += data[qi + 2]!;
        bn += 1;
      }
    }
  }
  if (fn < 3 || bn < 3) return null;
  const Br = fr / fn;
  const Bg = fgC / fn;
  const Bb = fb / fn;
  const Fr = br / bn;
  const Fg = bg / bn;
  const Fb = bb / bn;
  const i = p * 4;
  const vr = Fr - Br;
  const vg = Fg - Bg;
  const vb = Fb - Bb;
  const denom = vr * vr + vg * vg + vb * vb;
  if (denom < 80) return null;
  const alpha = ((data[i]! - Br) * vr + (data[i + 1]! - Bg) * vg + (data[i + 2]! - Bb) * vb) / denom;
  return Math.max(0, Math.min(1, alpha));
}

function fillMaskHoles(fg: Uint8Array, w: number, h: number) {
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (outside[p] || fg[p]) return;
    outside[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  for (let p = 0; p < fg.length; p++) if (!outside[p]) fg[p] = 1;
}

function keepLargestMask(fg: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(w * h);
  let best: number[] = [];
  for (let start = 0; start < fg.length; start++) {
    if (seen[start] || !fg[start]) continue;
    const stack = [start];
    const blob: number[] = [];
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      blob.push(p);
      const x = p % w;
      const y = (p - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx;
        if (seen[q] || !fg[q]) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    if (blob.length > best.length) best = blob;
  }
  fg.fill(0);
  for (const p of best) fg[p] = 1;
}

/** Drop a mid-grey contact-shadow fringe. Our own shadow is painted after the matte. */
function peelContactShadow(fg: Uint8Array, src: Raster, model: Float32Array) {
  const { width: w, height: h, data } = src;
  for (let iter = 0; iter < 10; iter++) {
    const drop: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!fg[p]) continue;
        if (fg[p - 1] && fg[p + 1] && fg[p - w] && fg[p + w]) continue;
        const i = p * 4;
        if (chromaAt(data, i) > floorChroma(model, p) + 12) continue;
        const L = lumAt(data, i);
        const floorLum = lumAt(model, p * 3);
        if (L < 78 || L > floorLum - 18) continue;
        drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
}

/** White splitters and pale badges touch the painted body but are not chroma seeds. */
function growBrightPanels(fg: Uint8Array, src: Raster, model: Float32Array) {
  const { width: w, height: h, data } = src;
  for (let pass = 0; pass < 18; pass++) {
    const add: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (fg[p]) continue;
        if (!fg[p - 1] && !fg[p + 1] && !fg[p - w] && !fg[p + w]) continue;
        const i = p * 4;
        const floorLum = lumAt(model, p * 3);
        if (lumAt(data, i) <= floorLum + 12 || chromaAt(data, i) >= 24) continue;
        // Grow a stripe or pale panel from pixels that are already pale bodywork.
        // Do not grow a bright ring off coloured paint.
        if (paleInteriorNeighbour(fg, src, x, y)) add.push(p);
      }
    }
    if (!add.length) break;
    for (const p of add) fg[p] = 1;
  }
}

function paleNeighbour(fg: Uint8Array, src: Raster, x: number, y: number): boolean {
  return paleMatch(fg, src, x, y, false);
}

/** A pale neighbour that is itself inside the body, not another halo pixel on the silhouette. */
function paleInteriorNeighbour(fg: Uint8Array, src: Raster, x: number, y: number): boolean {
  return paleMatch(fg, src, x, y, true);
}

function paleMatch(fg: Uint8Array, src: Raster, x: number, y: number, interiorOnly: boolean): boolean {
  const { width: w, height: h, data } = src;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const xx = x + dx;
    const yy = y + dy;
    if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= h - 1) continue;
    const q = yy * w + xx;
    if (!fg[q]) continue;
    if (interiorOnly && !(fg[q - 1] && fg[q + 1] && fg[q - w] && fg[q + w])) continue;
    const qi = q * 4;
    if (lumAt(data, qi) > 190 && chromaAt(data, qi) < 30) return true;
  }
  return false;
}

/**
 * Peel a mid-grey cut-out fringe that sits directly outside a bright panel.
 * A black splitter stays: its inward neighbour is more black trim, not a white panel.
 */
function peelDarkHalo(fg: Uint8Array, src: Raster, model: Float32Array) {
  const { width: w, height: h, data } = src;
  for (let iter = 0; iter < 12; iter++) {
    const drop: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!fg[p]) continue;
        if (fg[p - 1] && fg[p + 1] && fg[p - w] && fg[p + w]) continue;
        const i = p * 4;
        if (chromaAt(data, i) > floorChroma(model, p) + 14) continue;
        const L = lumAt(data, i);
        if (L < 56 || L > 175) continue;
        let againstBrightPanel = false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (!fg[q]) continue;
          const qi = q * 4;
          if (lumAt(data, qi) > 200 && chromaAt(data, qi) < 30) {
            againstBrightPanel = true;
            break;
          }
        }
        if (againstBrightPanel) drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
  // The white panel can sit one pixel outside the black lip. Put that edge back.
  for (let pass = 0; pass < 4; pass++) {
    const add: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (fg[p]) continue;
        if (!fg[p - 1] && !fg[p + 1] && !fg[p - w] && !fg[p + w]) continue;
        const i = p * 4;
        if (lumAt(data, i) > 200 && chromaAt(data, i) < 30 && paleInteriorNeighbour(fg, src, x, y)) add.push(p);
      }
    }
    if (!add.length) break;
    for (const p of add) fg[p] = 1;
  }
}

/** Erode a light fringe that sits on the silhouette, including mirrors, wings, and splitters. */
function defringeHalo(fg: Uint8Array, src: Raster, model: Float32Array) {
  const { width: w, height: h, data } = src;
  for (let iter = 0; iter < 5; iter++) {
    const drop: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!fg[p]) continue;
        if (fg[p - 1] && fg[p + 1] && fg[p - w] && fg[p + w]) continue;
        const i = p * 4;
        const floorLum = lumAt(model, p * 3);
        const L = lumAt(data, i);
        const c = chromaAt(data, i);
        if (c > floorChroma(model, p) + 22) continue;
        if (L < floorLum - 36) continue;
        // A pale fringe on a dark or coloured edge is not bodywork. A white panel stays
        // because an interior neighbour is also pale. Neighbouring halo pixels do not count.
        if (L > 198 && c < 28) {
          if (!paleInteriorNeighbour(fg, src, x, y)) {
            drop.push(p);
            continue;
          }
        }
        let bodyR = 0;
        let bodyG = 0;
        let bodyB = 0;
        let bodyN = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (!fg[q]) continue;
          const qi = q * 4;
          if (lumAt(data, qi) > floorLum - 18 && chromaAt(data, qi) < 20) continue;
          bodyR += data[qi]!;
          bodyG += data[qi + 1]!;
          bodyB += data[qi + 2]!;
          bodyN += 1;
        }
        if (!bodyN) {
          if (L > floorLum - 16) drop.push(p);
          continue;
        }
        const toBody = Math.hypot(data[i]! - bodyR / bodyN, data[i + 1]! - bodyG / bodyN, data[i + 2]! - bodyB / bodyN);
        const toFloor = Math.hypot(data[i]! - model[p * 3]!, data[i + 1]! - model[p * 3 + 1]!, data[i + 2]! - model[p * 3 + 2]!);
        if (toFloor + 6 < toBody) drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
}

/** Remove a low-chroma cut-out fringe. Pale bodywork stays because it is enclosed, not a floor fringe. */
function peelFringe(
  fg: Uint8Array,
  src: Raster,
  model: Float32Array,
  res: Float32Array,
  grad: Float32Array,
  pale: boolean,
) {
  const { width: w, height: h, data } = src;
  for (let iter = 0; iter < 18; iter++) {
    const drop: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!fg[p]) continue;
        if (fg[p - 1] && fg[p + 1] && fg[p - w] && fg[p + w]) continue;
        const i = p * 4;
        const c = chromaAt(data, i);
        const L = lumAt(data, i);
        if (c > floorChroma(model, p) + 14) continue;
        if (L < 70) continue;
        if (pale) {
          // Lift only dealer floor and soft shadow. White paint stays.
          const floorLum = lumAt(model, p * 3);
          const softShadow = L > 140 && L < floorLum - 8 && grad[p]! < 6;
          if (!softShadow && (L < floorLum - 10 || res[p]! > 16 || grad[p]! > 7)) continue;
          drop.push(p);
          continue;
        }
        let br = 0;
        let bg = 0;
        let bb = 0;
        let bn = 0;
        for (let dy = -6; dy <= 6; dy++) {
          for (let dx = -6; dx <= 6; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const q = yy * w + xx;
            if (!fg[q]) continue;
            const qi = q * 4;
            if (chromaAt(data, qi) < floorChroma(model, q) + 18 && lumAt(data, qi) > 72) continue;
            br += data[qi]!;
            bg += data[qi + 1]!;
            bb += data[qi + 2]!;
            bn += 1;
          }
        }
        if (!bn) {
          drop.push(p);
          continue;
        }
        const toBody = Math.hypot(data[i]! - br / bn, data[i + 1]! - bg / bn, data[i + 2]! - bb / bn);
        const floorLum = lumAt(model, p * 3);
        const greyFringe = c <= floorChroma(model, p) + 12 && L < floorLum - 18 && L > 90;
        if (res[p]! + 2 < toBody || greyFringe) drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) fg[p] = 0;
  }
}

function smoothMask(fg: Uint8Array, src: Raster, model: Float32Array, pale: boolean) {
  const { width: w, height: h, data } = src;
  const blurred = blurMask(fg, w, h, 1);
  const next = new Uint8Array(w * h);
  for (let p = 0; p < fg.length; p++) {
    const i = p * 4;
    const seed =
      chromaAt(data, i) > floorChroma(model, p) + 20 || lumAt(data, i) < lumAt(model, p * 3) - 70;
    if (blurred[p]! >= 0.5 || (seed && fg[p] && !pale)) next[p] = 1;
    else if (pale && blurred[p]! >= 0.46) next[p] = 1;
  }
  fg.set(next);
  keepLargestMask(fg, w, h);
  fillMaskHoles(fg, w, h);
}

function blurMask(fg: Uint8Array, w: number, h: number, radius: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          sum += fg[yy * w + xx]!;
          n += 1;
        }
      }
      out[y * w + x] = n ? sum / n : 0;
    }
  }
  return out;
}

const floorCache = new WeakMap<Raster, { r: number; g: number; b: number }>();

/** A solid edge pixel can still carry floor colour. Replace it with the interior body. */
function decontaminateSolidEdge(sample: number[], src: Raster, alpha: Float32Array, sx: number, sy: number) {
  const x = Math.round(sx);
  const y = Math.round(sy);
  if (x < 2 || y < 2 || x >= src.width - 2 || y >= src.height - 2) return;
  const p = y * src.width + x;
  if (alpha[p]! < 0.995) return;
  let edge = false;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (alpha[(y + dy) * src.width + (x + dx)]! < 0.45) edge = true;
  }
  if (!edge) return;
  let ir = 0;
  let ig = 0;
  let ib = 0;
  let n = 0;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const q = (y + dy) * src.width + (x + dx);
      if (alpha[q]! < 0.98) continue;
      const i = q * 4;
      ir += src.data[i]!;
      ig += src.data[i + 1]!;
      ib += src.data[i + 2]!;
      n += 1;
    }
  }
  if (n < 2) return;
  const body = [ir / n, ig / n, ib / n];
  const floor = cornerFloor(src);
  const toBody = Math.hypot(sample[0]! - body[0]!, sample[1]! - body[1]!, sample[2]! - body[2]!);
  const toFloor = Math.hypot(sample[0]! - floor.r, sample[1]! - floor.g, sample[2]! - floor.b);
  const sampleLum = (sample[0]! * 299 + sample[1]! * 587 + sample[2]! * 114) / 1000;
  const bodyLum = (body[0]! * 299 + body[1]! * 587 + body[2]! * 114) / 1000;
  if (sampleLum > 150 && (toFloor + 8 < toBody || sampleLum > bodyLum + 28)) {
    sample[0] = body[0]!;
    sample[1] = body[1]!;
    sample[2] = body[2]!;
  }
}

function despill(sample: number[], alpha: number, src: Raster, sx: number, sy: number) {
  let floor = floorCache.get(src);
  if (!floor) {
    floor = cornerFloor(src);
    floorCache.set(src, floor);
  }
  // Pull the dealer floor back out of a partial edge pixel.
  const x = Math.min(src.width - 1, Math.max(0, Math.round(sx)));
  const y = Math.min(src.height - 1, Math.max(0, Math.round(sy)));
  const i = (y * src.width + x) * 4;
  const local = {
    r: src.data[i]!,
    g: src.data[i + 1]!,
    b: src.data[i + 2]!,
  };
  const floorDist = Math.hypot(local.r - floor.r, local.g - floor.g, local.b - floor.b);
  if (floorDist > 64) return;
  for (let c = 0; c < 3; c++) {
    const observed = sample[c]!;
    const bg = c === 0 ? floor.r : c === 1 ? floor.g : floor.b;
    const fg = (observed - (1 - alpha) * bg) / Math.max(alpha, 0.2);
    sample[c] = Math.max(0, Math.min(255, fg));
  }
}

function cornerFloor(src: Raster): { r: number; g: number; b: number } {
  const { width: w, height: h, data } = src;
  const patch = Math.max(4, Math.round(Math.min(w, h) * 0.03));
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const take = (x0: number, y0: number) => {
    for (let y = y0; y < y0 + patch && y < h; y++) {
      for (let x = x0; x < x0 + patch && x < w; x++) {
        const i = (y * w + x) * 4;
        rs.push(data[i]!);
        gs.push(data[i + 1]!);
        bs.push(data[i + 2]!);
      }
    }
  };
  take(0, 0);
  take(Math.max(0, w - patch), 0);
  take(0, Math.max(0, h - patch));
  take(Math.max(0, w - patch), Math.max(0, h - patch));
  return { r: median(rs), g: median(gs), b: median(bs) };
}

function safeTemplate(side: number): Raster {
  try {
    return loadStudioTemplate();
  } catch {
    return renderStudioTemplate(side >= 64 ? 1024 : side);
  }
}

function scaleTemplate(src: Raster, side: number): Raster {
  if (src.width === side && src.height === side) {
    return { width: side, height: side, data: new Uint8Array(src.data) };
  }
  const out = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    const sy = ((y + 0.5) / side) * src.height - 0.5;
    for (let x = 0; x < side; x++) {
      const sx = ((x + 0.5) / side) * src.width - 0.5;
      sampleBilinear(src, sx, sy, out, (y * side + x) * 4);
    }
  }
  return { width: side, height: side, data: out };
}

/**
 * Left-key studio shadow. Contact darkening hugs the body.
 * The soft cast falls to the right and slightly toward the bottom. No symmetric halo.
 */
function paintGround(
  out: Raster,
  src: Raster,
  alpha: Float32Array,
  srcCx: number,
  srcCy: number,
  scale: number,
  mode: ShadowMode,
) {
  if (mode === "generated") {
    blitGeneratedGround(out, src, alpha, srcCx, srcCy, scale);
    return;
  }
  if (mode === "three-quarter") {
    paintSoftContactShadow(out, alpha, src.width, src.height, srcCx, srcCy, scale);
    return;
  }
  paintDirectionalShadow(out, alpha, src.width, src.height, srcCx, srcCy, scale, false);
}

/** Anti-aliased matte: keep the solid body, feather only the silhouette. */
function featherAlpha(alpha: Float32Array, w: number, h: number): Float32Array {
  const blurred = blurAlphaRect(alpha, w, h, 3);
  const out = new Float32Array(alpha.length);
  for (let p = 0; p < alpha.length; p++) {
    const a = alpha[p]!;
    if (a >= 0.995) {
      out[p] = 1;
      continue;
    }
    if (a <= 0.01 && blurred[p]! < 0.03) {
      out[p] = 0;
      continue;
    }
    out[p] = Math.max(0, Math.min(1, blurred[p]! * 0.82 + a * 0.18));
  }
  return out;
}

/**
 * Ground the car with a contact shadow under the body and a wide, low-opacity
 * falloff to the right and down. Gradients only — no hard mask edge.
 */
function paintSoftContactShadow(
  out: Raster,
  alpha: Float32Array,
  srcW: number,
  srcH: number,
  srcCx: number,
  srcCy: number,
  scale: number,
) {
  const side = out.width;
  const placed = rasterAlpha(alpha, srcW, srcH, side, srcCx, srcCy, scale);
  const contactLine = new Int16Array(side);
  contactLine.fill(-1);
  for (let x = 0; x < side; x++) {
    for (let y = side - 1; y >= 0; y--) {
      if (placed[y * side + x]! >= 0.55) {
        contactLine[x] = y;
        break;
      }
    }
  }

  const contact = new Float32Array(side * side);
  const cast = new Float32Array(side * side);
  const reach = Math.max(12, Math.round(side * 0.02));
  const shiftX = Math.max(12, Math.round(side * 0.026));
  const shiftY = Math.max(14, Math.round(side * 0.028));
  let bodyTop = side;
  let bodyBot = 0;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const a = placed[y * side + x]!;
      if (a < 0.55) continue;
      if (y < bodyTop) bodyTop = y;
      if (y > bodyBot) bodyBot = y;
      const sx = Math.min(side - 1, x + shiftX);
      const sy = Math.min(side - 1, y + shiftY);
      cast[sy * side + sx] = Math.max(cast[sy * side + sx]!, a);
    }
  }
  // Tight core under the tyre contact and the sill, including a few pixels beside the body.
  for (let x = 0; x < side; x++) {
    const base = contactLine[x]!;
    if (base < 0) continue;
    for (let dy = -1; dy <= reach; dy++) {
      const y = base + dy;
      if (y < 0 || y >= side) continue;
      const t = dy <= 0 ? 1 : 1 - dy / reach;
      for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= side) continue;
        const fall = t * t * (1 - Math.abs(dx) * 0.18);
        contact[y * side + xx] = Math.max(contact[y * side + xx]!, fall);
      }
    }
  }
  const contactBlur = blurAlpha(contact, side, Math.max(2, Math.round(side * 0.003)));
  const castBlur = blurAlpha(
    blurAlpha(cast, side, Math.max(28, Math.round(side * 0.046))),
    side,
    Math.max(42, Math.round(side * 0.07)),
  );
  // Keep the wide falloff under the car. A band on the upper flank reads as a pasted halo.
  const falloffTop = bodyTop + Math.round((bodyBot - bodyTop) * 0.52);

  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const p = y * side + x;
      if (placed[p]! >= 0.92) continue;
      const contactShade = smoothstep01(contactBlur[p]!) * 0.74;
      const castShade = y >= falloffTop ? smoothstep01(castBlur[p]!) * 0.14 : 0;
      const shade = Math.min(0.78, contactShade + castShade);
      if (shade <= 0.006) continue;
      const i = p * 4;
      out.data[i] = Math.round(out.data[i]! * (1 - shade));
      out.data[i + 1] = Math.round(out.data[i + 1]! * (1 - shade));
      out.data[i + 2] = Math.round(out.data[i + 2]! * (1 - shade));
    }
  }
}

/**
 * Remove a light fringe left on dark glass, pillars, and mirrors.
 * Pale body stripes stay: their interior neighbour is also pale.
 */
function scrubLightFringe(
  out: Raster,
  alpha: Float32Array,
  srcW: number,
  srcH: number,
  srcCx: number,
  srcCy: number,
  scale: number,
) {
  const side = out.width;
  const placed = rasterAlpha(alpha, srcW, srcH, side, srcCx, srcCy, scale);
  const copy = new Uint8Array(out.data);
  for (let y = 2; y < side - 2; y++) {
    for (let x = 2; x < side - 2; x++) {
      const p = y * side + x;
      const a = placed[p]!;
      if (a < 0.2) continue;
      let nearFloor = a < 0.995;
      if (!nearFloor) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
          if (placed[(y + dy) * side + (x + dx)]! < 0.45) nearFloor = true;
        }
      }
      if (!nearFloor) continue;
      const i = p * 4;
      const lum = lumAt(copy, i);
      if (lum < 128 || chromaAt(copy, i) > 28) continue;
      let darkR = 0;
      let darkG = 0;
      let darkB = 0;
      let darkN = 0;
      let paleInside = false;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const q = (y + dy) * side + (x + dx);
          if (placed[q]! < 0.92) continue;
          const qi = q * 4;
          const ql = lumAt(copy, qi);
          if (ql > 185 && chromaAt(copy, qi) < 30) paleInside = true;
          if (ql < 90) {
            darkR += copy[qi]!;
            darkG += copy[qi + 1]!;
            darkB += copy[qi + 2]!;
            darkN += 1;
          }
        }
      }
      if (paleInside || darkN < 2) continue;
      const t = a < 0.98 ? Math.min(0.9, (1 - a) * 1.5) : 0.82;
      out.data[i] = Math.round(copy[i]! * (1 - t) + (darkR / darkN) * t);
      out.data[i + 1] = Math.round(copy[i + 1]! * (1 - t) + (darkG / darkN) * t);
      out.data[i + 2] = Math.round(copy[i + 2]! * (1 - t) + (darkB / darkN) * t);
    }
  }
}

/**
 * Pull floor colour out of a light rim on silver or dark bodywork.
 * A white stripe stays: the inward panel is pale too.
 */
function decontaminateLightRim(
  out: Raster,
  alpha: Float32Array,
  srcW: number,
  srcH: number,
  srcCx: number,
  srcCy: number,
  scale: number,
) {
  const side = out.width;
  const placed = rasterAlpha(alpha, srcW, srcH, side, srcCx, srcCy, scale);
  const copy = new Uint8Array(out.data);
  for (let y = 3; y < side - 3; y++) {
    for (let x = 3; x < side - 3; x++) {
      const p = y * side + x;
      if (placed[p]! < 0.35) continue;
      let nearFloor = false;
      for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2], [3, 0], [-3, 0], [0, 3], [0, -3]] as const) {
        if (placed[(y + dy) * side + (x + dx)]! < 0.4) nearFloor = true;
      }
      if (!nearFloor) continue;
      const i = p * 4;
      const lum = lumAt(copy, i);
      if (lum < 145 || chromaAt(copy, i) > 30) continue;
      let br = 0;
      let bg = 0;
      let bb = 0;
      let bn = 0;
      let pale = false;
      for (let dy = -5; dy <= 5; dy++) {
        for (let dx = -5; dx <= 5; dx++) {
          const q = (y + dy) * side + (x + dx);
          if (placed[q]! < 0.96) continue;
          const qi = q * 4;
          const ql = lumAt(copy, qi);
          if (ql > 188 && chromaAt(copy, qi) < 28) pale = true;
          if (ql > lum - 12) continue;
          br += copy[qi]!;
          bg += copy[qi + 1]!;
          bb += copy[qi + 2]!;
          bn += 1;
        }
      }
      if (pale || bn < 3) continue;
      const bodyLum = ((br / bn) * 299 + (bg / bn) * 587 + (bb / bn) * 114) / 1000;
      if (bodyLum > 175 || lum < bodyLum + 16) continue;
      out.data[i] = Math.round(br / bn);
      out.data[i + 1] = Math.round(bg / bn);
      out.data[i + 2] = Math.round(bb / bn);
    }
  }
}

/** Faint floor reflection and occlusion just under the tyres. */
function paintTyreReflection(
  out: Raster,
  alpha: Float32Array,
  srcW: number,
  srcH: number,
  srcCx: number,
  srcCy: number,
  scale: number,
) {
  const side = out.width;
  const placed = rasterAlpha(alpha, srcW, srcH, side, srcCx, srcCy, scale);
  const reflect = Math.max(8, Math.round(side * 0.016));
  for (let x = 1; x < side - 1; x++) {
    let base = -1;
    for (let y = side - 1; y >= 0; y--) {
      if (placed[y * side + x]! >= 0.7) {
        base = y;
        break;
      }
    }
    if (base < 2 || base >= side - 2) continue;
    const si = (Math.max(0, base - 3) * side + x) * 4;
    const tyre = [out.data[si]!, out.data[si + 1]!, out.data[si + 2]!];
    const tyreLum = (tyre[0]! * 299 + tyre[1]! * 587 + tyre[2]! * 114) / 1000;
    if (tyreLum > 90) continue;
    for (let dy = 1; dy <= reflect; dy++) {
      const y = base + dy;
      if (y >= side) break;
      const p = y * side + x;
      if (placed[p]! >= 0.8) continue;
      const fade = (1 - dy / reflect) * 0.28;
      if (fade <= 0.01) continue;
      const i = p * 4;
      out.data[i] = Math.round(out.data[i]! * (1 - fade) + tyre[0]! * fade);
      out.data[i + 1] = Math.round(out.data[i + 1]! * (1 - fade) + tyre[1]! * fade);
      out.data[i + 2] = Math.round(out.data[i + 2]! * (1 - fade) + tyre[2]! * fade);
    }
  }
}

function smoothstep01(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

function blurAlphaRect(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let dx = -radius; dx <= radius; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        s += src[y * w + xx]!;
        n += 1;
      }
      tmp[y * w + x] = n ? s / n : 0;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        s += tmp[yy * w + x]!;
        n += 1;
      }
      out[y * w + x] = n ? s / n : 0;
    }
  }
  return out;
}

function paintDirectionalShadow(
  out: Raster,
  alpha: Float32Array,
  srcW: number,
  srcH: number,
  srcCx: number,
  srcCy: number,
  scale: number,
  threeQuarter = false,
) {
  const side = out.width;
  const contact = new Float32Array(side * side);
  const cast = new Float32Array(side * side);
  const contactShiftX = 3;
  const contactShiftY = 4;
  // Three-quarter camera sits lower, so the cast shadow reaches farther right and down.
  const castShiftX = Math.max(14, Math.round(side * (threeQuarter ? 0.048 : 0.034)));
  const castShiftY = Math.max(8, Math.round(side * (threeQuarter ? 0.03 : 0.02)));
  for (let y = 0; y < side; y++) {
    const sy = srcCy + (y + 0.5 - side / 2) / scale - 0.5;
    for (let x = 0; x < side; x++) {
      const sx = srcCx + (x + 0.5 - side / 2) / scale - 0.5;
      contact[y * side + x] = sampleAlpha(alpha, srcW, srcH, sx - contactShiftX / scale, sy - contactShiftY / scale);
      cast[y * side + x] = sampleAlpha(alpha, srcW, srcH, sx - castShiftX / scale, sy - castShiftY / scale);
    }
  }
  const contactBlur = blurAlpha(contact, side, 4);
  const castBlur = blurAlpha(cast, side, Math.max(28, Math.round(side * 0.058)));
  for (let p = 0; p < contactBlur.length; p++) {
    const a = Math.min(0.32, contactBlur[p]! * 0.48) + Math.min(0.28, castBlur[p]! * 0.42);
    if (a <= 0.012) continue;
    const i = p * 4;
    const shade = Math.min(0.42, a);
    out.data[i] = Math.round(out.data[i]! * (1 - shade));
    out.data[i + 1] = Math.round(out.data[i + 1]! * (1 - shade));
    out.data[i + 2] = Math.round(out.data[i + 2]! * (1 - shade));
  }
}

/**
 * Keep Imagine's own shadow and a feathered ring of nearby floor.
 * Only the far background is replaced with the template.
 */
function blitGeneratedGround(
  out: Raster,
  src: Raster,
  alpha: Float32Array,
  srcCx: number,
  srcCy: number,
  scale: number,
) {
  const side = out.width;
  const near = blurAlpha(
    rasterAlpha(alpha, src.width, src.height, side, srcCx, srcCy, scale),
    side,
    Math.max(16, Math.round(side * 0.04)),
  );
  for (let y = 0; y < side; y++) {
    const sy = srcCy + (y + 0.5 - side / 2) / scale - 0.5;
    for (let x = 0; x < side; x++) {
      const sx = srcCx + (x + 0.5 - side / 2) / scale - 0.5;
      const body = sampleAlpha(alpha, src.width, src.height, sx, sy);
      if (body >= 0.92) continue;
      const ring = near[y * side + x]!;
      if (ring <= 0.04) continue;
      const sample = [0, 0, 0];
      sampleRgb(src, sx, sy, sample);
      const i = (y * side + x) * 4;
      const floorLum = (out.data[i]! * 299 + out.data[i + 1]! * 587 + out.data[i + 2]! * 114) / 1000;
      const sampleLum = (sample[0]! * 299 + sample[1]! * 587 + sample[2]! * 114) / 1000;
      const shadow = sampleLum < floorLum - 6;
      const keep = shadow ? Math.min(0.96, ring * 1.25) : Math.min(0.35, ring * 0.45);
      if (keep <= 0.02) continue;
      out.data[i] = Math.round(sample[0]! * keep + out.data[i]! * (1 - keep));
      out.data[i + 1] = Math.round(sample[1]! * keep + out.data[i + 1]! * (1 - keep));
      out.data[i + 2] = Math.round(sample[2]! * keep + out.data[i + 2]! * (1 - keep));
    }
  }
}

function rasterAlpha(
  alpha: Float32Array,
  srcW: number,
  srcH: number,
  side: number,
  srcCx: number,
  srcCy: number,
  scale: number,
): Float32Array {
  const out = new Float32Array(side * side);
  for (let y = 0; y < side; y++) {
    const sy = srcCy + (y + 0.5 - side / 2) / scale - 0.5;
    for (let x = 0; x < side; x++) {
      const sx = srcCx + (x + 0.5 - side / 2) / scale - 0.5;
      out[y * side + x] = sampleAlpha(alpha, srcW, srcH, sx, sy);
    }
  }
  return out;
}

function blitMattedCar(
  out: Raster,
  src: Raster,
  alpha: Float32Array,
  srcCx: number,
  srcCy: number,
  scale: number,
) {
  const side = out.width;
  for (let y = 0; y < side; y++) {
    const sy = srcCy + (y + 0.5 - side / 2) / scale - 0.5;
    for (let x = 0; x < side; x++) {
      const sx = srcCx + (x + 0.5 - side / 2) / scale - 0.5;
      const a = sampleAlpha(alpha, src.width, src.height, sx, sy);
      if (a <= 0.01) continue;
      const i = (y * side + x) * 4;
      const sample = [0, 0, 0];
      sampleRgb(src, sx, sy, sample);
      if (a < 0.995) {
        despill(sample, Math.max(a, 0.35), src, sx, sy);
        // Pull the studio floor back out of a partial edge so no light or dark fringe remains.
        for (let c = 0; c < 3; c++) {
          const observed = sample[c]!;
          const floor = out.data[i + c]!;
          const fg = (observed - (1 - a) * floor) / Math.max(a, 0.28);
          sample[c] = Math.max(0, Math.min(255, fg));
        }
        const sampleLum = (sample[0]! * 299 + sample[1]! * 587 + sample[2]! * 114) / 1000;
        const sampleChroma = Math.max(sample[0]!, sample[1]!, sample[2]!) - Math.min(sample[0]!, sample[1]!, sample[2]!);
        const floorLum = (out.data[i]! * 299 + out.data[i + 1]! * 587 + out.data[i + 2]! * 114) / 1000;
        if (sampleLum > floorLum - 18 && sampleChroma < 24) continue;
      } else {
        decontaminateSolidEdge(sample, src, alpha, sx, sy);
      }
      out.data[i] = Math.round(sample[0]! * a + out.data[i]! * (1 - a));
      out.data[i + 1] = Math.round(sample[1]! * a + out.data[i + 1]! * (1 - a));
      out.data[i + 2] = Math.round(sample[2]! * a + out.data[i + 2]! * (1 - a));
      out.data[i + 3] = 255;
    }
  }
}

function alphaBox(alpha: Float32Array, w: number, h: number, minA: number): CarBox | null {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alpha[y * w + x]! < minA) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { minX, minY, maxX, maxY };
}

/** Smooth floor estimate from the frame, so a lit studio is not treated as bodywork. */
function localFloorModel(src: Raster): Float32Array {
  const { width: w, height: h, data } = src;
  const band = Math.max(4, Math.round(Math.min(w, h) * 0.035));
  const left: number[][] = [];
  const right: number[][] = [];
  const top: number[][] = [];
  const bot: number[][] = [];
  for (let y = 0; y < h; y++) {
    left.push(medianBand(data, w, 0, y, band, 1, 0));
    right.push(medianBand(data, w, w - band, y, band, 1, 0));
  }
  for (let x = 0; x < w; x++) {
    top.push(medianBand(data, w, x, 0, band, 0, 1));
    bot.push(medianBand(data, w, x, h - band, band, 0, 1));
  }
  const model = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const ty = h === 1 ? 0 : y / (h - 1);
    for (let x = 0; x < w; x++) {
      const tx = w === 1 ? 0 : x / (w - 1);
      const i = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) {
        const horiz = left[y]![c]! * (1 - tx) + right[y]![c]! * tx;
        const vert = top[x]![c]! * (1 - ty) + bot[x]![c]! * ty;
        model[i + c] = (horiz + vert) / 2;
      }
    }
  }
  return model;
}

function medianBand(
  data: Uint8Array,
  w: number,
  x0: number,
  y0: number,
  band: number,
  dx: number,
  dy: number,
): number[] {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let k = 0; k < band; k++) {
    const i = ((y0 + dy * k) * w + (x0 + dx * k)) * 4;
    rs.push(data[i]!);
    gs.push(data[i + 1]!);
    bs.push(data[i + 2]!);
  }
  return [median(rs), median(gs), median(bs)];
}

function median(vals: number[]): number {
  const sorted = [...vals].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] || 0;
}

function residualMap(src: Raster, model: Float32Array): Float32Array {
  const out = new Float32Array(src.width * src.height);
  for (let p = 0; p < out.length; p++) {
    const i = p * 4;
    const m = p * 3;
    out[p] = Math.hypot(src.data[i]! - model[m]!, src.data[i + 1]! - model[m + 1]!, src.data[i + 2]! - model[m + 2]!);
  }
  return out;
}

function floorChroma(model: Float32Array, p: number): number {
  const i = p * 3;
  return Math.max(model[i]!, model[i + 1]!, model[i + 2]!) - Math.min(model[i]!, model[i + 1]!, model[i + 2]!);
}

function dilate(src: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const out = new Uint8Array(src);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!src[y * w + x]) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          out[yy * w + xx] = 1;
        }
      }
    }
  }
  return out;
}

function flood(bg: Uint8Array, w: number, h: number, allow: (p: number) => boolean) {
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (bg[p] || !allow(p)) return;
    bg[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  for (let p = 0; p < bg.length; p++) if (bg[p]) stack.push(p);
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
}

/** Peel a low-chroma fringe left by the old flat fill. Grey stripes stay because they are interior. */
function peelHalo(alpha: Float32Array, src: Raster, model: Float32Array) {
  const { width: w, height: h, data } = src;
  let chromaPixels = 0;
  for (let p = 0; p < w * h; p++) {
    if (alpha[p]! >= 1 && chromaAt(data, p * 4) > floorChroma(model, p) + 24) chromaPixels += 1;
  }
  if (chromaPixels < 400) return;
  for (let iter = 0; iter < 14; iter++) {
    const drop: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (alpha[p]! < 1) continue;
        const i = p * 4;
        if (chromaAt(data, i) > floorChroma(model, p) + 16) continue;
        if (lumAt(data, i) < 72) continue;
        if (alpha[p - 1]! < 1 || alpha[p + 1]! < 1 || alpha[p - w]! < 1 || alpha[p + w]! < 1) drop.push(p);
      }
    }
    if (!drop.length) break;
    for (const p of drop) alpha[p] = 0;
  }
}

function keepLargest(alpha: Float32Array, w: number, h: number) {
  const seen = new Uint8Array(w * h);
  let best: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || alpha[start]! < 1) continue;
    const stack = [start];
    const blob: number[] = [];
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      blob.push(p);
      const x = p % w;
      const y = (p - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx;
        if (seen[q] || alpha[q]! < 1) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    if (blob.length > best.length) best = blob;
  }
  const keep = new Uint8Array(w * h);
  for (const p of best) keep[p] = 1;
  for (let p = 0; p < w * h; p++) if (!keep[p]) alpha[p] = 0;
}

function gradientMag(src: Raster): Float32Array {
  const { width: w, height: h, data } = src;
  const out = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      const ix = (y * w + x + 1) * 4;
      const iy = ((y + 1) * w + x) * 4;
      out[y * w + x] = Math.hypot(lumAt(data, ix) - lumAt(data, i), lumAt(data, iy) - lumAt(data, i));
    }
  }
  return out;
}

function blurAlpha(src: Float32Array, side: number, radius: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      let s = 0;
      let n = 0;
      for (let dx = -radius; dx <= radius; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= side) continue;
        s += src[y * side + xx]!;
        n += 1;
      }
      tmp[y * side + x] = n ? s / n : 0;
    }
  }
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      let s = 0;
      let n = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= side) continue;
        s += tmp[yy * side + x]!;
        n += 1;
      }
      out[y * side + x] = n ? s / n : 0;
    }
  }
  return out;
}

function sampleAlpha(alpha: Float32Array, w: number, h: number, x: number, y: number): number {
  if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return 0;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const a00 = alpha[y0 * w + x0]!;
  const a10 = alpha[y0 * w + x1]!;
  const a01 = alpha[y1 * w + x0]!;
  const a11 = alpha[y1 * w + x1]!;
  return a00 * (1 - tx) * (1 - ty) + a10 * tx * (1 - ty) + a01 * (1 - tx) * ty + a11 * tx * ty;
}

function sampleRgb(src: Raster, x: number, y: number, out: number[]) {
  const w = src.width;
  const h = src.height;
  const xx = Math.min(w - 1, Math.max(0, x));
  const yy = Math.min(h - 1, Math.max(0, y));
  const x0 = Math.floor(xx);
  const y0 = Math.floor(yy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = xx - x0;
  const ty = yy - y0;
  for (let c = 0; c < 3; c++) {
    const i00 = (y0 * w + x0) * 4 + c;
    const i10 = (y0 * w + x1) * 4 + c;
    const i01 = (y1 * w + x0) * 4 + c;
    const i11 = (y1 * w + x1) * 4 + c;
    const v0 = src.data[i00]! * (1 - tx) + src.data[i10]! * tx;
    const v1 = src.data[i01]! * (1 - tx) + src.data[i11]! * tx;
    out[c] = v0 * (1 - ty) + v1 * ty;
  }
}

function sampleBilinear(src: Raster, fx: number, fy: number, out: Uint8Array, di: number) {
  const rgb = [0, 0, 0];
  sampleRgb(src, fx, fy, rgb);
  out[di] = Math.round(rgb[0]!);
  out[di + 1] = Math.round(rgb[1]!);
  out[di + 2] = Math.round(rgb[2]!);
  out[di + 3] = 255;
}

function lumAt(data: Uint8Array | Float32Array, i: number): number {
  return (data[i]! * 299 + data[i + 1]! * 587 + data[i + 2]! * 114) / 1000;
}

function chromaAt(data: Uint8Array, i: number): number {
  return Math.max(data[i]!, data[i + 1]!, data[i + 2]!) - Math.min(data[i]!, data[i + 1]!, data[i + 2]!);
}
