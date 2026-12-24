/**
 * Deterministic studio-tile pixel checks and auto-fix.
 * No model calls. JPEG in, metrics / corrected JPEG out.
 */
import jpeg from "jpeg-js";
import { COVE_FAR_HARD, COVE_FAR_MIN, COVE_NEAR_HARD, COVE_NEAR_MIN, TILE_QC } from "./tile-qc-config.ts";
import { hardHorizonLikely, jaggedHaloLikely } from "./tile-defects.ts";

export type Raster = { width: number; height: number; data: Uint8Array };

export type CarBox = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export type TilePixelScore = {
  ok: boolean;
  width: number;
  height: number;
  box: CarBox | null;
  fill: number;
  margins: { left: number; top: number; right: number; bottom: number };
  minMargin: number;
  centroidOffset: { x: number; y: number };
  cutoff: boolean;
  backgroundUniform: boolean;
  edgeLumStd: number;
  reasons: string[];
  action: "pass" | "autofix" | "regenerate";
  /** True when the body could not be separated from the studio floor. */
  segmentationUncertain: boolean;
  /** Straight hard wall/floor line in the background. */
  hardHorizon: boolean;
  /** Stair-stepped cut-out edge or a uniform grey halo around the car. */
  jaggedHalo: boolean;
};

export function decodeJpegDataUri(dataUri: string): Raster | null {
  if (!/^data:image\/jpe?g;base64,/i.test(dataUri)) return null;
  const comma = dataUri.indexOf(",");
  if (comma < 0) return null;
  try {
    const buf = Buffer.from(dataUri.slice(comma + 1), "base64");
    return decodeJpegBuffer(buf);
  } catch {
    return null;
  }
}

export function decodeJpegBuffer(buf: Buffer): Raster | null {
  try {
    const decoded = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
    if (!decoded?.data || decoded.width < 32 || decoded.height < 32) return null;
    return {
      width: decoded.width,
      height: decoded.height,
      data: decoded.data as Uint8Array,
    };
  } catch {
    return null;
  }
}

export function encodeJpegDataUri(raster: Raster, quality = 88): string | null {
  const encoded = jpeg.encode(
    { data: raster.data, width: raster.width, height: raster.height },
    quality,
  );
  if (!encoded?.data?.length) return null;
  return `data:image/jpeg;base64,${Buffer.from(encoded.data).toString("base64")}`;
}

function lumAt(data: Uint8Array, i: number): number {
  return (data[i]! * 299 + data[i + 1]! * 587 + data[i + 2]! * 114) / 1000;
}

function chromaAt(data: Uint8Array, i: number): number {
  return Math.max(data[i]!, data[i + 1]!, data[i + 2]!) - Math.min(data[i]!, data[i + 1]!, data[i + 2]!);
}

export function sampleFloor(src: Raster): { r: number; g: number; b: number; lum: number } {
  const { width: w, height: h, data } = src;
  const patch = Math.max(6, Math.round(Math.min(w, h) * 0.02));
  const corners: [number, number][] = [
    [0, 0],
    [w - patch, 0],
    [0, h - patch],
    [w - patch, h - patch],
  ];
  const samples: { r: number; g: number; b: number; lum: number }[] = [];
  for (const [x0, y0] of corners) {
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let y = y0; y < y0 + patch; y += 2) {
      for (let x = x0; x < x0 + patch; x += 2) {
        const i = (y * w + x) * 4;
        r += data[i]!;
        g += data[i + 1]!;
        b += data[i + 2]!;
        n += 1;
      }
    }
    r = Math.round(r / n);
    g = Math.round(g / n);
    b = Math.round(b / n);
    samples.push({ r, g, b, lum: (r * 299 + g * 587 + b * 114) / 1000 });
  }
  // A grey band on one edge must not redefine the studio floor.
  samples.sort((a, b) => b.lum - a.lum);
  return samples[0]!;
}

function isCarPixel(
  data: Uint8Array,
  i: number,
  floor: { r: number; g: number; b: number; lum: number },
): boolean {
  const dr = data[i]! - floor.r;
  const dg = data[i + 1]! - floor.g;
  const db = data[i + 2]! - floor.b;
  const dist = Math.sqrt(dr * dr + dg * dg + db * db);
  // Bodywork is coloured, clearly darker than the floor, or far from the floor colour.
  // A grey contact shadow stays out of the box so it does not pull the centre.
  // The left-key cast is a soft grey falloff, not a silhouette.
  const lum = lumAt(data, i);
  if (chromaAt(data, i) <= 12 && dist < 78 && lum > floor.lum - 100) return false;
  return chromaAt(data, i) > 14 || dist > 110 || lum < floor.lum - 95;
}

/**
 * Separate the car from a raw studio render.
 * The floor is a smooth vignette, and the soft shadow is treated as floor.
 * A single corner colour cannot do that, so the background is grown from the
 * border across small grey steps. The car is the largest region left behind.
 */
export function findCarBox(src: Raster): CarBox | null {
  const body = segmentStudioBody(src);
  if (!body) return null;
  return body.box;
}

/** Car silhouette with the cast shadow removed, plus the shadow pixels themselves. */
export function segmentCarAndShadow(src: Raster): { box: CarBox; mask: Uint8Array; shadow: Uint8Array; uncertain: boolean } | null {
  return segmentStudioBody(src);
}

function segmentStudioBody(src: Raster): { box: CarBox; mask: Uint8Array; shadow: Uint8Array; uncertain: boolean } | null {
  const { width: w, height: h, data } = src;
  const bg = new Uint8Array(w * h);
  const stack: number[] = [];
  const step = 8;
  const push = (x: number, y: number, from: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (bg[p]) return;
    const i = p * 4;
    if (chromaAt(data, i) > 20) return;
    if (from < 0) {
      if (lumAt(data, i) < 70) return;
    } else {
      const j = from * 4;
      if (chromaAt(data, j) > 20) return;
      const dist = Math.hypot(data[i]! - data[j]!, data[i + 1]! - data[j + 1]!, data[i + 2]! - data[j + 2]!);
      if (dist > step) return;
    }
    bg[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0, -1);
    push(x, h - 1, -1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y, -1);
    push(w - 1, y, -1);
  }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    push(x + 1, y, p);
    push(x - 1, y, p);
    push(x, y + 1, p);
    push(x, y - 1, p);
  }

  const seen = new Uint8Array(w * h);
  let best: number[] | null = null;
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || bg[start]) continue;
    const blob: number[] = [];
    const walk = [start];
    seen[start] = 1;
    while (walk.length) {
      const p = walk.pop()!;
      blob.push(p);
      const x = p % w;
      const y = (p - x) / w;
      const next = [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const;
      for (const [xx, yy] of next) {
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx;
        if (seen[q] || bg[q]) continue;
        seen[q] = 1;
        walk.push(q);
      }
    }
    if (blob.length > (best?.length || 0) && blob.length > w * h * 0.01) best = blob;
  }
  if (!best) return null;

  const blob = new Uint8Array(w * h);
  for (const p of best) blob[p] = 1;
  const exterior = floodExterior(src);
  const mask = new Uint8Array(w * h);
  const shadow = new Uint8Array(w * h);
  let kept = 0;
  for (let p = 0; p < blob.length; p++) {
    if (!blob[p]) continue;
    // A cast shadow is reachable from the border through low-chroma floor. It is not the car.
    if (exterior[p] && chromaAt(data, p * 4) <= 18) {
      shadow[p] = 1;
      continue;
    }
    mask[p] = 1;
    kept += 1;
  }
  if (kept < w * h * 0.01) {
    mask.set(blob);
    shadow.fill(0);
  }
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      let support = 0;
      for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx;
        if (xx >= 0 && xx < w && mask[y * w + xx]) support += 1;
      }
      if (support < 3) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX <= minX || maxY <= minY) return null;
  const side = Math.min(w, h);
  const fill = Math.max(maxX - minX + 1, maxY - minY + 1) / side;
  return {
    box: { minX, minY, maxX, maxY },
    mask,
    shadow,
    uncertain: fill >= 0.98,
  };
}

/** Pixels reachable from the border without crossing paint or a hard body edge. */
function floodExterior(src: Raster): Uint8Array {
  const { width: w, height: h, data } = src;
  const exterior = new Uint8Array(w * h);
  const stack: number[] = [];
  const open = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (exterior[p]) return;
    const i = p * 4;
    if (chromaAt(data, i) > 18) return;
    if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
      const grad = Math.hypot(lumAt(data, i + 4) - lumAt(data, i - 4), lumAt(data, i + w * 4) - lumAt(data, i - w * 4));
      if (grad > 14 && lumAt(data, i) < 90) return;
    }
    exterior[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < w; x++) {
    open(x, 0);
    open(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    open(0, y);
    open(w - 1, y);
  }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    open(x + 1, y);
    open(x - 1, y);
    open(x, y + 1);
    open(x, y - 1);
  }
  return exterior;
}

/** Long-axis length of the body mask, as a fraction of the square. */
function longAxisFill(mask: Uint8Array, w: number, h: number, box: CarBox): number {
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let y = box.minY; y <= box.maxY; y++) {
    for (let x = box.minX; x <= box.maxX; x++) {
      if (!mask[y * w + x]) continue;
      n += 1;
      sx += x;
      sy += y;
    }
  }
  if (n < 20) return Math.max(box.maxX - box.minX + 1, box.maxY - box.minY + 1) / Math.min(w, h);
  const cx = sx / n;
  const cy = sy / n;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (let y = box.minY; y <= box.maxY; y++) {
    for (let x = box.minX; x <= box.maxX; x++) {
      if (!mask[y * w + x]) continue;
      const dx = x - cx;
      const dy = y - cy;
      xx += dx * dx;
      yy += dy * dy;
      xy += dx * dy;
    }
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const deg = Math.abs((angle * 180) / Math.PI) % 90;
  const axisAligned = deg < 18 || deg > 72;
  if (axisAligned) return Math.max(box.maxX - box.minX + 1, box.maxY - box.minY + 1) / Math.min(w, h);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  let minP = Infinity;
  let maxP = -Infinity;
  for (let y = box.minY; y <= box.maxY; y++) {
    for (let x = box.minX; x <= box.maxX; x++) {
      if (!mask[y * w + x]) continue;
      const p = (x - cx) * ux + (y - cy) * uy;
      if (p < minP) minP = p;
      if (p > maxP) maxP = p;
    }
  }
  return (maxP - minP) / Math.min(w, h);
}

function measureBody(
  src: Raster,
  floor: { r: number; g: number; b: number; lum: number },
): Uint8Array {
  const { width: w, height: h, data } = src;
  const distAt = (p: number) => {
    const i = p * 4;
    return Math.hypot(data[i]! - floor.r, data[i + 1]! - floor.g, data[i + 2]! - floor.b);
  };
  const grad = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      grad[y * w + x] = Math.hypot(lumAt(data, i + 4) - lumAt(data, i), lumAt(data, i + w * 4) - lumAt(data, i));
    }
  }
  const softShadow = (p: number) => {
    const i = p * 4;
    const L = lumAt(data, i);
    return chromaAt(data, i) < 16 && L > 118 && L < floor.lum - 1 && distAt(p) < 100;
  };
  const barrier = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (softShadow(p)) continue;
    if (grad[p]! > 5 || distAt(p) > 14) barrier[p] = 1;
  }
  const thick = new Uint8Array(barrier);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!barrier[y * w + x]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          thick[yy * w + xx] = 1;
        }
      }
    }
  }
  const bg = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (bg[p] || thick[p] || (distAt(p) > 12 && !softShadow(p))) return;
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
  const body = new Uint8Array(w * h);
  for (let p = 0; p < body.length; p++) {
    if (bg[p]) continue;
    const i = p * 4;
    const shadow = softShadow(p) && !isCarPixel(data, i, floor);
    // Enclosed floor inside the contact-shadow ring is not bodywork.
    const floorLike = distAt(p) <= 10 && chromaAt(data, i) <= 12 && !isCarPixel(data, i, floor);
    if (!shadow && !floorLike) body[p] = 1;
  }
  return body;
}

function edgeUniformity(src: Raster, floorLum: number, shadow?: Uint8Array): { uniform: boolean; std: number } {
  const { width: w, height: h, data } = src;
  const band = Math.max(3, Math.round(Math.min(w, h) * 0.025));
  const samples: number[] = [];
  const take = (x: number, y: number) => {
    if (shadow?.[y * w + x]) return;
    samples.push(lumAt(data, (y * w + x) * 4));
  };
  for (let y = 0; y < band; y++) {
    for (let x = 0; x < w; x += 3) take(x, y);
  }
  for (let y = h - band; y < h; y++) {
    for (let x = 0; x < w; x += 3) take(x, y);
  }
  for (let x = 0; x < band; x++) {
    for (let y = band; y < h - band; y += 3) take(x, y);
  }
  for (let x = w - band; x < w; x++) {
    for (let y = band; y < h - band; y += 3) take(x, y);
  }
  if (samples.length < 12) {
    for (let y = 0; y < band; y++) {
      for (let x = 0; x < w; x += 3) samples.push(lumAt(data, (y * w + x) * 4));
    }
  }
  if (!samples.length) return { uniform: false, std: 99 };
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const variance = samples.reduce((a, b) => a + (b - mean) ** 2, 0) / samples.length;
  const std = Math.sqrt(variance);
  const edgeStats = (pick: (x: number, y: number) => boolean) => {
    const vals: number[] = [];
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        if (!pick(x, y) || shadow?.[y * w + x]) continue;
        vals.push(lumAt(data, (y * w + x) * 4));
      }
    }
    if (!vals.length) return { mean: floorLum, std: 0 };
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    const v = vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length;
    return { mean: m, std: Math.sqrt(v) };
  };
  const top = edgeStats((_x, y) => y < band);
  const bottom = edgeStats((_x, y) => y >= h - band);
  const left = edgeStats((x, _y) => x < band);
  const right = edgeStats((x, _y) => x >= w - band);
  const edges = [top, bottom, left, right];
  const edgeMedian = edges.map((e) => e.mean).sort((a, b) => a - b)[1]!;
  // A grey letterbox is a flat strip. The studio vignette is a smooth falloff.
  const hardBand = edges.some((edge) => Math.abs(edge.mean - edgeMedian) > 28 && edge.std < 6);
  const pair =
    Math.abs(top.mean - bottom.mean) > TILE_QC.maxEdgePairDelta ||
    Math.abs(left.mean - right.mean) > TILE_QC.maxEdgePairDelta;
  const classic =
    !pair &&
    std <= TILE_QC.maxEdgeLumStd &&
    Math.abs(mean - floorLum) <= TILE_QC.maxEdgeLumDelta;
  // Raw Imagine floors vignette hard enough that edge std lands around 28–41.
  // That falloff is the intended studio floor, not a frame.
  // A darker seamless cove can push edge std above the old cap. A smooth falloff is still the studio floor.
  const smoothVignette = !hardBand && std <= 64;
  return { uniform: classic || smoothVignette, std };
}

export function scoreTileRaster(src: Raster, opts?: { framing?: "three-quarter" }): TilePixelScore {
  const side = Math.min(src.width, src.height);
  const floor = sampleFloor(src);
  const body = segmentStudioBody(src);
  const box = body?.box ?? null;
  const edge = edgeUniformity(src, floor.lum, body?.shadow);
  const reasons: string[] = [];
  if (!box || !body) {
    const hardHorizon = hardHorizonLikely(src, null);
    return {
      ok: false,
      width: src.width,
      height: src.height,
      box: null,
      fill: 0,
      margins: { left: 0, top: 0, right: 0, bottom: 0 },
      minMargin: 0,
      centroidOffset: { x: 1, y: 1 },
      cutoff: true,
      backgroundUniform: edge.uniform,
      edgeLumStd: edge.std,
      reasons: hardHorizon ? ["no-car", "hard horizon"] : ["no-car"],
      action: "regenerate",
      segmentationUncertain: true,
      hardHorizon,
      jaggedHalo: false,
    };
  }

  const margins = {
    left: box.minX,
    top: box.minY,
    right: src.width - 1 - box.maxX,
    bottom: src.height - 1 - box.maxY,
  };
  const minMarginPx = Math.min(margins.left, margins.top, margins.right, margins.bottom);
  const minMargin = minMarginPx / side;
  const fill = longAxisFill(body.mask, src.width, src.height, box);
  let sx = 0;
  let sy = 0;
  let bodyN = 0;
  for (let y = box.minY; y <= box.maxY; y++) {
    for (let x = box.minX; x <= box.maxX; x++) {
      if (!body.mask[y * src.width + x]) continue;
      sx += x;
      sy += y;
      bodyN += 1;
    }
  }
  const cx = bodyN ? sx / bodyN : (box.minX + box.maxX) / 2;
  const cy = bodyN ? sy / bodyN : (box.minY + box.maxY) / 2;
  const centroidOffset = {
    x: (cx - src.width / 2) / src.width,
    y: (cy - src.height / 2) / src.height,
  };
  const cutoff = minMarginPx <= TILE_QC.cutoffPx;
  if (cutoff) {
    const edges = [];
    if (margins.top <= TILE_QC.cutoffPx) edges.push("top");
    if (margins.bottom <= TILE_QC.cutoffPx) edges.push("bottom");
    if (margins.left <= TILE_QC.cutoffPx) edges.push("left");
    if (margins.right <= TILE_QC.cutoffPx) edges.push("right");
    reasons.push(`cut off at ${edges.join("/")} edge`);
  }
  if (!cutoff && minMargin < TILE_QC.minMargin) {
    reasons.push(`margin ${minMargin.toFixed(3)} < ${TILE_QC.minMargin}`);
  }
  const threeQuarter = opts?.framing === "three-quarter";
  // Three-quarter framing is judged on margin and centre. Fill only guards a failed segmentation.
  if (threeQuarter) {
    if (fill >= 0.97) reasons.push(`fill ${fill.toFixed(3)} >= 0.970`);
  } else if (Math.abs(fill - TILE_QC.targetFill) > TILE_QC.fillTolerance) {
    const maxFill = TILE_QC.targetFill + TILE_QC.fillTolerance;
    const minFill = TILE_QC.targetFill - TILE_QC.fillTolerance;
    reasons.push(fill > maxFill ? `fill ${fill.toFixed(3)} > ${maxFill.toFixed(3)}` : `fill ${fill.toFixed(3)} < ${minFill.toFixed(3)}`);
  }
  const centreLimit = threeQuarter ? 0.06 : TILE_QC.maxCentroidOffset;
  if (
    Math.abs(centroidOffset.x) > centreLimit ||
    Math.abs(centroidOffset.y) > centreLimit
  ) {
    reasons.push(
      `centre offset x ${centroidOffset.x.toFixed(3)} y ${centroidOffset.y.toFixed(3)}`,
    );
  }
  if (!edge.uniform) reasons.push(`background edge band std ${edge.std.toFixed(1)}`);
  const hardHorizon = hardHorizonLikely(src, box, body.mask);
  const jaggedHalo = jaggedHaloLikely(src, box, body.mask);
  if (hardHorizon) reasons.push("hard horizon");
  if (jaggedHalo) reasons.push("jagged halo");

  const action: TilePixelScore["action"] = cutoff || hardHorizon || jaggedHalo
    ? "regenerate"
    : reasons.length
      ? "autofix"
      : "pass";

  return {
    ok: action === "pass",
    width: src.width,
    height: src.height,
    box,
    fill,
    margins,
    minMargin,
    centroidOffset,
    cutoff,
    backgroundUniform: edge.uniform && !hardHorizon,
    edgeLumStd: edge.std,
    reasons,
    action,
    segmentationUncertain: body.uncertain,
    hardHorizon,
    jaggedHalo,
  };
}

/** Far-cove and near-floor medians, ignoring the car and its shadow. */
export function measureCoveTone(dataUri: string): { far: number; near: number; dark: boolean; extreme: boolean; tint: boolean } {
  const src = decodeJpegDataUri(dataUri);
  if (!src) return { far: 0, near: 0, dark: true, extreme: true, tint: false };
  const body = segmentCarAndShadow(src);
  const far = coveBandMedian(src, 0.02, 0.08, body);
  const near = coveBandMedian(src, 0.9, 0.98, body);
  const tint = coveBandChroma(src, body) > 18;
  const extreme = far < COVE_FAR_HARD || near < COVE_NEAR_HARD || tint;
  return { far, near, dark: far < COVE_FAR_MIN || near < COVE_NEAR_MIN || extreme, extreme, tint };
}

function coveBandChroma(src: Raster, body: { mask: Uint8Array; shadow: Uint8Array } | null): number {
  const vals: number[] = [];
  const y1 = Math.max(1, Math.round(src.height * 0.08));
  for (let y = 1; y < y1; y += 2) {
    for (let x = 4; x < src.width - 4; x += 4) {
      const p = y * src.width + x;
      if (body && (body.mask[p] || body.shadow[p])) continue;
      const i = p * 4;
      vals.push(Math.max(src.data[i]!, src.data[i + 1]!, src.data[i + 2]!) - Math.min(src.data[i]!, src.data[i + 1]!, src.data[i + 2]!));
    }
  }
  if (!vals.length) return 0;
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)] || 0;
}

function coveBandMedian(
  src: Raster,
  y0f: number,
  y1f: number,
  body: { mask: Uint8Array; shadow: Uint8Array } | null,
): number {
  const vals: number[] = [];
  const y0 = Math.max(0, Math.round(src.height * y0f));
  const y1 = Math.min(src.height - 1, Math.round(src.height * y1f));
  for (let y = y0; y <= y1; y += 2) {
    for (let x = 4; x < src.width - 4; x += 4) {
      const p = y * src.width + x;
      if (body && (body.mask[p] || body.shadow[p])) continue;
      const i = p * 4;
      vals.push((src.data[i]! * 299 + src.data[i + 1]! * 587 + src.data[i + 2]! * 114) / 1000);
    }
  }
  if (!vals.length) return 0;
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)] || 0;
}

export function scoreTileDataUri(dataUri: string, opts?: { framing?: "three-quarter" }): TilePixelScore | null {
  const raster = decodeJpegDataUri(dataUri);
  if (!raster) return null;
  return scoreTileRaster(raster, opts);
}

function blankFloor(side: number, floor: { r: number; g: number; b: number }): Raster {
  const data = new Uint8Array(side * side * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = floor.r;
    data[i + 1] = floor.g;
    data[i + 2] = floor.b;
    data[i + 3] = 255;
  }
  return { width: side, height: side, data };
}

function sampleBilinear(src: Raster, fx: number, fy: number, out: Uint8Array, di: number): void {
  const w = src.width;
  const h = src.height;
  const x = Math.min(w - 1, Math.max(0, fx));
  const y = Math.min(h - 1, Math.max(0, fy));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;
  const d = src.data;
  for (let c = 0; c < 3; c++) {
    const v0 = d[i00 + c]! * (1 - tx) + d[i10 + c]! * tx;
    const v1 = d[i01 + c]! * (1 - tx) + d[i11 + c]! * tx;
    out[di + c] = Math.round(v0 * (1 - ty) + v1 * ty);
  }
  out[di + 3] = 255;
}

/** Re-scale the whole studio frame to the F430 footprint and centre the car. */
export function autoFixRaster(src: Raster): Raster | null {
  const score = scoreTileRaster(src);
  if (!score.box || score.cutoff) return null;
  const side = TILE_QC.outputSide;
  const box = score.box;
  const long = Math.max(box.maxX - box.minX + 1, box.maxY - box.minY + 1);
  let scale = (TILE_QC.targetFill * side) / long;
  // Keep the scaled car inside the minimum margin.
  const maxLong = side * (1 - 2 * TILE_QC.minMargin);
  if (long * scale > maxLong) scale = maxLong / long;
  const srcCx = (box.minX + box.maxX) / 2;
  const srcCy = (box.minY + box.maxY) / 2;
  const floor = sampleBesideCar(src, box) || sampleFloor(src);
  const out = blankFloor(side, floor);

  for (let y = 0; y < side; y++) {
    const sy = srcCy + (y + 0.5 - side / 2) / scale - 0.5;
    for (let x = 0; x < side; x++) {
      const sx = srcCx + (x + 0.5 - side / 2) / scale - 0.5;
      const di = (y * side + x) * 4;
      if (sx < 0 || sy < 0 || sx > src.width - 1 || sy > src.height - 1) continue;
      sampleBilinear(src, sx, sy, out.data, di);
    }
  }

  // Paint outside the scaled car box. The box ignores vignette and edge bands,
  // so those are replaced with the floor beside the car.
  const outBox = {
    minX: Math.round(side / 2 + (box.minX - srcCx) * scale),
    minY: Math.round(side / 2 + (box.minY - srcCy) * scale),
    maxX: Math.round(side / 2 + (box.maxX - srcCx) * scale),
    maxY: Math.round(side / 2 + (box.maxY - srcCy) * scale),
  };
  // Keep the body silhouette on each row and column. Grey shadow and the
  // leftover floor rectangle fall outside that span and become flat floor.
  const body = (x: number, y: number) => {
    const i = (y * side + x) * 4;
    const dist = Math.hypot(out.data[i]! - floor.r, out.data[i + 1]! - floor.g, out.data[i + 2]! - floor.b);
    return chromaAt(out.data, i) > 14 || lumAt(out.data, i) < floor.lum - 75 || dist > 100;
  };
  const keep = new Uint8Array(side * side);
  const y0 = Math.max(0, outBox.minY);
  const y1 = Math.min(side - 1, outBox.maxY);
  const x0 = Math.max(0, outBox.minX);
  const x1 = Math.min(side - 1, outBox.maxX);
  for (let y = y0; y <= y1; y++) {
    let left = -1;
    let right = -1;
    for (let x = x0; x <= x1; x++) {
      if (!body(x, y)) continue;
      if (left < 0) left = x;
      right = x;
    }
    if (left < 0) continue;
    for (let x = Math.max(x0, left - 3); x <= Math.min(x1, right + 3); x++) keep[y * side + x] = 1;
  }
  for (let x = x0; x <= x1; x++) {
    let top = -1;
    let bot = -1;
    for (let y = y0; y <= y1; y++) {
      if (!body(x, y)) continue;
      if (top < 0) top = y;
      bot = y;
    }
    if (top < 0) continue;
    for (let y = Math.max(y0, top - 3); y <= Math.min(y1, bot + 3); y++) keep[y * side + x] = 1;
  }
  for (let p = 0; p < keep.length; p++) {
    if (keep[p]) continue;
    const i = p * 4;
    out.data[i] = floor.r;
    out.data[i + 1] = floor.g;
    out.data[i + 2] = floor.b;
    out.data[i + 3] = 255;
  }
  return out;
}

/** Floor colour from beside the car, away from a corner band. */
function sampleBesideCar(
  src: Raster,
  box: CarBox,
): { r: number; g: number; b: number; lum: number } | null {
  const { width: w, height: h, data } = src;
  const samples: number[] = [];
  const y0 = Math.max(0, box.minY);
  const y1 = Math.min(h - 1, box.maxY);
  const left = Math.max(2, Math.floor(box.minX / 2));
  const right = Math.min(w - 3, box.maxX + Math.floor((w - 1 - box.maxX) / 2));
  for (let y = y0; y <= y1; y += 3) {
    for (const x of [left, right]) {
      if (x >= box.minX - 2 && x <= box.maxX + 2) continue;
      const i = (y * w + x) * 4;
      if (lumAt(data, i) < 150) continue;
      samples.push(i);
    }
  }
  if (samples.length < 8) return null;
  const channel = (offset: number) => {
    const vals = samples.map((i) => data[i + offset]!).sort((a, b) => a - b);
    return vals[Math.floor(vals.length / 2)]!;
  };
  const r = channel(0);
  const g = channel(1);
  const b = channel(2);
  return { r, g, b, lum: (r * 299 + g * 587 + b * 114) / 1000 };
}

/**
 * Rear wing on a nose-down studio tile: a dark slab at the tail that is
 * clearly darker than the body just below it. Dealer 3/4 photos usually
 * fail the studio box check, and the caller treats that as inconclusive.
 */
export function rearWingLikely(src: Raster): boolean {
  const box = findCarBox(src);
  if (!box) return false;
  const floor = sampleFloor(src);
  const bh = box.maxY - box.minY + 1;
  const row = (y: number) => {
    let n = 0;
    let lum = 0;
    let minX = src.width;
    let maxX = -1;
    for (let x = box.minX; x <= box.maxX; x++) {
      const i = (y * src.width + x) * 4;
      if (!isCarPixel(src.data, i, floor)) continue;
      n += 1;
      lum += lumAt(src.data, i);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
    return { n, lum: n ? lum / n : 255, w: maxX >= minX ? maxX - minX + 1 : 0 };
  };
  const tailEnd = Math.min(box.maxY, box.minY + Math.max(4, Math.round(bh * 0.045)));
  const bodyStart = Math.min(box.maxY, box.minY + Math.round(bh * 0.16));
  const bodyEnd = Math.min(box.maxY, box.minY + Math.round(bh * 0.28));
  let dark = 0;
  let tailW = 0;
  let tailRows = 0;
  for (let y = box.minY; y <= tailEnd; y++) {
    const r = row(y);
    if (r.n < 8) continue;
    tailRows += 1;
    tailW += r.w;
    if (r.lum < 100) dark += 1;
  }
  let bodyLum = 0;
  let bodyN = 0;
  let bodyW = 0;
  for (let y = bodyStart; y <= bodyEnd; y++) {
    const r = row(y);
    if (r.n < 8) continue;
    bodyLum += r.lum;
    bodyW = Math.max(bodyW, r.w);
    bodyN += 1;
  }
  if (tailRows < 3 || bodyN < 3 || bodyW < 8) return false;
  const avgTailW = tailW / tailRows;
  const avgBody = bodyLum / bodyN;
  return dark >= Math.ceil(tailRows * 0.4) && avgBody > 125 && avgBody - 40 > 100 && avgTailW > bodyW * 0.35;
}

export function formatPixelFailure(score: TilePixelScore): string {
  if (score.reasons.length) return score.reasons.join("; ").slice(0, 180);
  return "pixel-fail";
}

export function autoFixDataUri(dataUri: string): string | null {
  const raster = decodeJpegDataUri(dataUri);
  if (!raster) return null;
  const fixed = autoFixRaster(raster);
  if (!fixed) return null;
  return encodeJpegDataUri(fixed);
}

export function rotate180Raster(src: Raster): Raster {
  const { width: w, height: h, data } = src;
  const out = new Uint8Array(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = (y * w + x) * 4;
      const di = ((h - 1 - y) * w + (w - 1 - x)) * 4;
      out[di] = data[si]!;
      out[di + 1] = data[si + 1]!;
      out[di + 2] = data[si + 2]!;
      out[di + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

export function rotate180DataUri(dataUri: string): string | null {
  const raster = decodeJpegDataUri(dataUri);
  if (!raster) return null;
  return encodeJpegDataUri(rotate180Raster(raster));
}

/** Build a synthetic studio tile for unit tests. */
export function makeTestTile(opts: {
  side?: number;
  floor?: [number, number, number];
  car?: [number, number, number];
  box: CarBox;
  band?: { edge: "bottom"; lum: number; px: number };
}): Raster {
  const side = opts.side ?? 128;
  const floor = opts.floor ?? [220, 220, 220];
  const car = opts.car ?? [180, 20, 20];
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      const inCar =
        x >= opts.box.minX && x <= opts.box.maxX && y >= opts.box.minY && y <= opts.box.maxY;
      const rgb = inCar ? car : floor;
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
      data[i + 3] = 255;
    }
  }
  if (opts.band) {
    for (let y = side - opts.band.px; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const i = (y * side + x) * 4;
        data[i] = opts.band.lum;
        data[i + 1] = opts.band.lum;
        data[i + 2] = opts.band.lum;
      }
    }
  }
  return { width: side, height: side, data };
}
