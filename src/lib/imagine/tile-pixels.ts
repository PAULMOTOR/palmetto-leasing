/**
 * Deterministic studio-tile pixel checks and auto-fix.
 * No model calls. JPEG in, metrics / corrected JPEG out.
 */
import jpeg from "jpeg-js";
import { TILE_QC } from "./tile-qc-config.ts";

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

export function findCarBox(src: Raster): CarBox | null {
  const floor = sampleFloor(src);
  const { width: w, height: h, data } = src;
  const seen = new Uint8Array(w * h);
  let bestMask: Uint8Array | null = null;
  let bestCount = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (seen[start] || !isCarPixel(data, start * 4, floor)) continue;
      let count = 0;
      const stack = [start];
      const blob: number[] = [];
      seen[start] = 1;
      while (stack.length) {
        const p = stack.pop()!;
        blob.push(p);
        const cx = p % w;
        const cy = (p - cx) / w;
        count += 1;
        const next = [p + 1, p - 1, p + w, p - w];
        for (const q of next) {
          if (q < 0 || q >= w * h || seen[q]) continue;
          const qx = q % w;
          const qy = (q - qx) / w;
          if (Math.abs(qx - cx) + Math.abs(qy - cy) !== 1) continue;
          if (!isCarPixel(data, q * 4, floor)) continue;
          seen[q] = 1;
          stack.push(q);
        }
      }
      // Ignore specks and a detached edge band. The car is the large blob.
      if (count > bestCount && count > w * h * 0.01) {
        bestCount = count;
        bestMask = new Uint8Array(w * h);
        for (const p of blob) bestMask[p] = 1;
      }
    }
  }
  if (!bestMask) return null;
  // White and silver panels sit close to the studio floor. Close the outline
  // so those panels are measured, and leave the grey contact shadow out.
  const grown = measureBody(src, floor);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!grown[y * w + x]) continue;
      // Ignore a one-pixel speck so JPEG noise does not set the margin.
      let support = 0;
      for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx;
        if (xx >= 0 && xx < w && grown[y * w + xx]) support += 1;
      }
      if (support < 3) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return null;
  // Drop isolated JPEG noise on the border so a clean tile is not called cut off.
  const inset = TILE_QC.cutoffPx + 1;
  if (minX <= TILE_QC.cutoffPx || minY <= TILE_QC.cutoffPx || maxX >= w - 1 - TILE_QC.cutoffPx || maxY >= h - 1 - TILE_QC.cutoffPx) {
    let edgeHits = 0;
    const hit = (x: number, y: number) => {
      if (isCarPixel(data, (y * w + x) * 4, floor)) edgeHits += 1;
    };
    for (let x = 0; x < w; x += 2) {
      hit(x, 0);
      hit(x, h - 1);
    }
    for (let y = 0; y < h; y += 2) {
      hit(0, y);
      hit(w - 1, y);
    }
    if (edgeHits < 8) {
      minX = Math.max(minX, inset);
      minY = Math.max(minY, inset);
      maxX = Math.min(maxX, w - 1 - inset);
      maxY = Math.min(maxY, h - 1 - inset);
    }
  }
  if (maxX <= minX || maxY <= minY) return null;
  return { minX, minY, maxX, maxY };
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

function edgeUniformity(src: Raster, floorLum: number): { uniform: boolean; std: number } {
  const { width: w, height: h, data } = src;
  const band = Math.max(3, Math.round(Math.min(w, h) * 0.025));
  const samples: number[] = [];
  const take = (x: number, y: number) => {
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
  if (!samples.length) return { uniform: false, std: 99 };
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const variance = samples.reduce((a, b) => a + (b - mean) ** 2, 0) / samples.length;
  const std = Math.sqrt(variance);
  const edgeMean = (pick: (x: number, y: number) => boolean) => {
    let sum = 0;
    let n = 0;
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        if (!pick(x, y)) continue;
        sum += lumAt(data, (y * w + x) * 4);
        n += 1;
      }
    }
    return n ? sum / n : floorLum;
  };
  const top = edgeMean((_x, y) => y < band);
  const bottom = edgeMean((_x, y) => y >= h - band);
  const left = edgeMean((x, _y) => x < band);
  const right = edgeMean((x, _y) => x >= w - band);
  const pair =
    Math.abs(top - bottom) > TILE_QC.maxEdgePairDelta ||
    Math.abs(left - right) > TILE_QC.maxEdgePairDelta;
  const uniform =
    !pair &&
    std <= TILE_QC.maxEdgeLumStd &&
    Math.abs(mean - floorLum) <= TILE_QC.maxEdgeLumDelta;
  return { uniform, std };
}

export function scoreTileRaster(src: Raster): TilePixelScore {
  const side = Math.min(src.width, src.height);
  const floor = sampleFloor(src);
  const box = findCarBox(src);
  const edge = edgeUniformity(src, floor.lum);
  const reasons: string[] = [];
  if (!box) {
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
      reasons: ["no-car"],
      action: "regenerate",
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
  const bw = box.maxX - box.minX + 1;
  const bh = box.maxY - box.minY + 1;
  const fill = Math.max(bw, bh) / side;
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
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
  if (Math.abs(fill - TILE_QC.targetFill) > TILE_QC.fillTolerance) {
    const maxFill = TILE_QC.targetFill + TILE_QC.fillTolerance;
    const minFill = TILE_QC.targetFill - TILE_QC.fillTolerance;
    reasons.push(fill > maxFill ? `fill ${fill.toFixed(3)} > ${maxFill.toFixed(3)}` : `fill ${fill.toFixed(3)} < ${minFill.toFixed(3)}`);
  }
  if (
    Math.abs(centroidOffset.x) > TILE_QC.maxCentroidOffset ||
    Math.abs(centroidOffset.y) > TILE_QC.maxCentroidOffset
  ) {
    reasons.push(
      `centre offset x ${centroidOffset.x.toFixed(3)} y ${centroidOffset.y.toFixed(3)}`,
    );
  }
  if (!edge.uniform) reasons.push(`background edge band std ${edge.std.toFixed(1)}`);

  const action: TilePixelScore["action"] = cutoff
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
    backgroundUniform: edge.uniform,
    edgeLumStd: edge.std,
    reasons,
    action,
  };
}

export function scoreTileDataUri(dataUri: string): TilePixelScore | null {
  const raster = decodeJpegDataUri(dataUri);
  if (!raster) return null;
  return scoreTileRaster(raster);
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
