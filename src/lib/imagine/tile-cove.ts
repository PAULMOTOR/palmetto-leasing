/**
 * Three-quarter cove tone and margin framing.
 * Background pixels move toward the studio profile. Car paint stays put.
 * A tight margin is corrected by scaling the frame and padding with the cove,
 * not with a flat corner colour.
 */
import { TILE_QC } from "./tile-qc-config.ts";
import { findCarBox, type Raster } from "./tile-pixels.ts";
import { loadStudioTemplate34 } from "./studio-template.ts";

const FAR_TARGET = 200;
const NEAR_TARGET = 232;
const SAFE_GAIN_MIN = 0.72;
const SAFE_GAIN_MAX = 1.55;

export type CoveNormaliseResult =
  | { ok: true; raster: Raster; gain: number }
  | { ok: false; reason: "cove-gain" };

/** Lift or settle the cove toward the lighter studio profile. */
export function normaliseCoveTone(src: Raster): CoveNormaliseResult {
  const mask = carAndShadowMask(src);
  const gain = medianCoveGain(src, mask);
  if (gain == null) return { ok: true, raster: src, gain: 1 };
  if (gain < SAFE_GAIN_MIN || gain > SAFE_GAIN_MAX) return { ok: false, reason: "cove-gain" };
  if (gain > 0.98 && gain < 1.02) return { ok: true, raster: src, gain };
  const map = lowFrequencyGain(src, mask);
  const out = new Uint8Array(src.data);
  const feather = featherMask(mask.car, src.width, src.height, 4);
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const p = y * src.width + x;
      if (mask.car[p]) continue;
      const i = p * 4;
      // The same smooth gain lifts the cove and the soft shadow, so the shadow stays darker.
      const local = sampleGain(map, x, y, src.width, src.height);
      const keep = feather[p]!;
      const g = 1 + (local - 1) * (1 - keep);
      out[i] = clampByte(src.data[i]! * g);
      out[i + 1] = clampByte(src.data[i + 1]! * g);
      out[i + 2] = clampByte(src.data[i + 2]! * g);
    }
  }
  return { ok: true, raster: { width: src.width, height: src.height, data: out }, gain };
}

/**
 * Centre the car and, if needed, shrink it until every margin is at least 6%.
 * Uncovered edges are filled from the studio cove, not a flat corner sample.
 */
export function reframeThreeQuarterRaster(src: Raster): Raster | null {
  const box = findCarBox(src);
  if (!box) return null;
  const side = TILE_QC.outputSide;
  const boxW = box.maxX - box.minX + 1;
  const boxH = box.maxY - box.minY + 1;
  // Aim a little inside the 6% floor so the measured box still clears it.
  const margin = (TILE_QC.minMargin + 0.01) * side;
  const availW = side - 2 * margin;
  const availH = side - 2 * margin;
  // Output pixels per source pixel. Shrink only when the car cannot fit inside the margin box.
  const mapped = side / Math.max(src.width, src.height);
  const scale = Math.min(mapped, availW / boxW, availH / boxH);
  const srcCx = (box.minX + box.maxX) / 2;
  const srcCy = (box.minY + box.maxY) / 2;
  const template = scaleTemplate(loadStudioTemplate34(), side);
  const out = new Uint8Array(template.data);
  for (let y = 0; y < side; y++) {
    const sy = srcCy + (y + 0.5 - side / 2) / scale - 0.5;
    for (let x = 0; x < side; x++) {
      const sx = srcCx + (x + 0.5 - side / 2) / scale - 0.5;
      if (sx < 0 || sy < 0 || sx > src.width - 1 || sy > src.height - 1) continue;
      const di = (y * side + x) * 4;
      sampleInto(src, sx, sy, out, di);
      const edge = Math.min(sx, sy, src.width - 1 - sx, src.height - 1 - sy);
      if (edge < 10) {
        const t = edge / 10;
        for (let c = 0; c < 3; c++) {
          out[di + c] = Math.round(out[di + c]! * t + template.data[di + c]! * (1 - t));
        }
      }
    }
  }
  return { width: side, height: side, data: out };
}

function lowFrequencyGain(src: Raster, mask: { car: Uint8Array; shadow: Uint8Array }): { cols: number; rows: number; gain: Float32Array } {
  const cols = 12;
  const rows = 12;
  const gain = new Float32Array(cols * rows);
  const filled = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    const y0 = Math.floor((row * src.height) / rows);
    const y1 = Math.floor(((row + 1) * src.height) / rows);
    const target = targetLum((y0 + y1) / 2, src.height);
    for (let col = 0; col < cols; col++) {
      const x0 = Math.floor((col * src.width) / cols);
      const x1 = Math.floor(((col + 1) * src.width) / cols);
      const vals: number[] = [];
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const p = y * src.width + x;
          if (mask.car[p] || mask.shadow[p]) continue;
          const lum = lumAt(src.data, p * 4);
          if (lum < 40) continue;
          vals.push(lum);
        }
      }
      if (vals.length < 4) continue;
      vals.sort((a, b) => a - b);
      const observed = vals[Math.floor(vals.length / 2)] || target;
      gain[row * cols + col] = clamp(target / observed, 0.7, 1.8);
      filled[row * cols + col] = 1;
    }
  }
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 0; i < gain.length; i++) {
      if (filled[i]) continue;
      const row = Math.floor(i / cols);
      const col = i % cols;
      let sum = 0;
      let n = 0;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const rr = row + dr;
        const cc = col + dc;
        if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
        const j = rr * cols + cc;
        if (!filled[j]) continue;
        sum += gain[j]!;
        n += 1;
      }
      if (!n) continue;
      gain[i] = sum / n;
      filled[i] = 1;
    }
  }
  for (let i = 0; i < gain.length; i++) if (!filled[i]) gain[i] = 1;
  const smooth = new Float32Array(gain);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      let sum = 0;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = row + dr;
          const cc = col + dc;
          if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
          sum += gain[rr * cols + cc]!;
          n += 1;
        }
      }
      smooth[row * cols + col] = sum / n;
    }
  }
  return { cols, rows, gain: smooth };
}

function sampleGain(map: { cols: number; rows: number; gain: Float32Array }, x: number, y: number, width: number, height: number): number {
  const fx = ((x + 0.5) / width) * map.cols - 0.5;
  const fy = ((y + 0.5) / height) * map.rows - 0.5;
  const x0 = Math.max(0, Math.min(map.cols - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(map.rows - 1, Math.floor(fy)));
  const x1 = Math.min(map.cols - 1, x0 + 1);
  const y1 = Math.min(map.rows - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, fx - x0));
  const ty = Math.max(0, Math.min(1, fy - y0));
  const g00 = map.gain[y0 * map.cols + x0]!;
  const g10 = map.gain[y0 * map.cols + x1]!;
  const g01 = map.gain[y1 * map.cols + x0]!;
  const g11 = map.gain[y1 * map.cols + x1]!;
  const g0 = g00 * (1 - tx) + g10 * tx;
  const g1 = g01 * (1 - tx) + g11 * tx;
  return g0 * (1 - ty) + g1 * ty;
}

function medianCoveGain(src: Raster, mask: { car: Uint8Array; shadow: Uint8Array }): number | null {
  const gains: number[] = [];
  for (let y = 2; y < src.height - 2; y += 4) {
    const target = targetLum(y, src.height);
    for (let x = 2; x < src.width - 2; x += 4) {
      const p = y * src.width + x;
      if (mask.car[p] || mask.shadow[p]) continue;
      const lum = lumAt(src.data, p * 4);
      if (lum < 40) continue;
      gains.push(target / lum);
    }
  }
  if (gains.length < 24) return null;
  gains.sort((a, b) => a - b);
  return gains[Math.floor(gains.length / 2)] || 1;
}

function carAndShadowMask(src: Raster): { car: Uint8Array; shadow: Uint8Array } {
  const { width: w, height: h, data } = src;
  const car = new Uint8Array(w * h);
  const shadow = new Uint8Array(w * h);
  const floor = edgeFloorLum(src);
  for (let p = 0; p < car.length; p++) {
    const i = p * 4;
    const lum = lumAt(data, i);
    const chroma = Math.max(data[i]!, data[i + 1]!, data[i + 2]!) - Math.min(data[i]!, data[i + 1]!, data[i + 2]!);
    if (chroma > 18 || lum < floor - 62) car[p] = 1;
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (car[p]) continue;
      const lum = lumAt(data, p * 4);
      if (lum > floor - 8 || lum < floor - 70) continue;
      let nearCar = false;
      for (let dy = -8; dy <= 8 && !nearCar; dy++) {
        for (let dx = -8; dx <= 8; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          if (car[yy * w + xx]) nearCar = true;
        }
      }
      if (nearCar) shadow[p] = 1;
    }
  }
  return { car, shadow };
}

function featherMask(car: Uint8Array, w: number, h: number, radius: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let best = radius + 1;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          if (!car[yy * w + xx]) continue;
          best = Math.min(best, Math.hypot(dx, dy));
        }
      }
      out[y * w + x] = best <= radius ? 1 - best / (radius + 0.01) : 0;
    }
  }
  return out;
}

function targetLum(y: number, height: number): number {
  const t = height <= 1 ? 0 : y / (height - 1);
  return FAR_TARGET + (NEAR_TARGET - FAR_TARGET) * t;
}

function edgeFloorLum(src: Raster): number {
  const vals: number[] = [];
  const band = Math.max(4, Math.round(src.height * 0.04));
  for (let y = 0; y < band; y++) {
    for (let x = 0; x < src.width; x += 4) vals.push(lumAt(src.data, (y * src.width + x) * 4));
  }
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)] || 200;
}

function scaleTemplate(src: Raster, side: number): Raster {
  if (src.width === side && src.height === side) return { width: side, height: side, data: new Uint8Array(src.data) };
  const out = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    const sy = ((y + 0.5) / side) * src.height - 0.5;
    for (let x = 0; x < side; x++) {
      const sx = ((x + 0.5) / side) * src.width - 0.5;
      sampleInto(src, sx, sy, out, (y * side + x) * 4);
    }
  }
  return { width: side, height: side, data: out };
}

function sampleInto(src: Raster, x: number, y: number, out: Uint8Array, di: number) {
  const xx = Math.min(src.width - 1, Math.max(0, x));
  const yy = Math.min(src.height - 1, Math.max(0, y));
  const x0 = Math.floor(xx);
  const y0 = Math.floor(yy);
  const x1 = Math.min(src.width - 1, x0 + 1);
  const y1 = Math.min(src.height - 1, y0 + 1);
  const tx = xx - x0;
  const ty = yy - y0;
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

function lumAt(data: Uint8Array, i: number): number {
  return (data[i]! * 299 + data[i + 1]! * 587 + data[i + 2]! * 114) / 1000;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}
