/**
 * Cheap pixel checks for a pasted cut-out halo and a hard studio horizon.
 * No model calls.
 */
import type { CarBox, Raster } from "./tile-pixels.ts";

function lumAt(data: Uint8Array, i: number): number {
  return (data[i]! * 299 + data[i + 1]! * 587 + data[i + 2]! * 114) / 1000;
}

function chromaAt(data: Uint8Array, i: number): number {
  return Math.max(data[i]!, data[i + 1]!, data[i + 2]!) - Math.min(data[i]!, data[i + 1]!, data[i + 2]!);
}

function cornerFloor(src: Raster): number {
  const { width: w, height: h, data } = src;
  const patch = Math.max(6, Math.round(Math.min(w, h) * 0.03));
  const vals: number[] = [];
  const take = (x0: number, y0: number) => {
    for (let y = y0; y < y0 + patch; y++) {
      for (let x = x0; x < x0 + patch; x++) vals.push(lumAt(data, (y * w + x) * 4));
    }
  };
  take(0, 0);
  take(w - patch, 0);
  take(0, h - patch);
  take(w - patch, h - patch);
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)] || 220;
}

function nearBodyMask(src: Raster, radius: number): Uint8Array {
  const { width: w, height: h, data } = src;
  const seed = new Uint8Array(w * h);
  for (let p = 0; p < seed.length; p++) {
    const i = p * 4;
    if (chromaAt(data, i) > 18 || lumAt(data, i) < 80) seed[p] = 1;
  }
  const horiz = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let run = 0;
    for (let x = 0; x < w; x++) {
      if (seed[y * w + x]) run = radius + 1;
      if (run > 0) {
        horiz[y * w + x] = 1;
        run -= 1;
      }
    }
    run = 0;
    for (let x = w - 1; x >= 0; x--) {
      if (seed[y * w + x]) run = radius + 1;
      if (run > 0) {
        horiz[y * w + x] = 1;
        run -= 1;
      }
    }
  }
  const out = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let run = 0;
    for (let y = 0; y < h; y++) {
      if (horiz[y * w + x]) run = radius + 1;
      if (run > 0) {
        out[y * w + x] = 1;
        run -= 1;
      }
    }
    run = 0;
    for (let y = h - 1; y >= 0; y--) {
      if (horiz[y * w + x]) run = radius + 1;
      if (run > 0) {
        out[y * w + x] = 1;
        run -= 1;
      }
    }
  }
  return out;
}

function insideBox(box: CarBox | null, x: number, y: number, pad: number): boolean {
  if (!box) return false;
  return x >= box.minX - pad && x <= box.maxX + pad && y >= box.minY - pad && y <= box.maxY + pad;
}

/**
 * A hard wall/floor line is a long dark crease or luminance step in the
 * background, outside the car. Soft contact shadow does not count.
 */
export function hardHorizonLikely(src: Raster, box: CarBox | null, _mask?: Uint8Array | null): boolean {
  const { width: w, height: h, data } = src;
  const pad = Math.max(14, Math.round(Math.min(w, h) * 0.018));
  const border = Math.max(12, Math.round(Math.min(w, h) * 0.025));
  const edge = new Uint8Array(w * h);
  const near = nearBodyMask(src, 36);
  for (let y = border; y < h - border; y++) {
    for (let x = border; x < w - border; x++) {
      if (insideBox(box, x, y, pad)) continue;
      // Contact shadow lives beside and below the car, not in the far cove.
      if (box && y > box.maxY + pad) continue;
      const i = (y * w + x) * 4;
      if (chromaAt(data, i) > 18) continue;
      if (near[y * w + x]) continue;
      const lum = lumAt(data, i);
      const up = lumAt(data, (Math.max(0, y - 6) * w + x) * 4);
      const dn = lumAt(data, (Math.min(h - 1, y + 6) * w + x) * 4);
      const crease = lum < up - 16 && lum < dn - 8;
      const step = Math.abs(dn - up);
      const hardStep = step >= 16 && step <= 55 && Math.max(up, dn) > 150 && Math.min(up, dn) > 88;
      if (!crease && !hardStep) continue;
      edge[y * w + x] = 1;
    }
  }

  const seen = new Uint8Array(w * h);
  const minSpan = Math.round(w * 0.22);
  for (let start = 0; start < edge.length; start++) {
    if (seen[start] || !edge[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let n = 0;
    let ySum = 0;
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      n += 1;
      ySum += y;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ] as const) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx;
        if (seen[q] || !edge[q]) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    const spanX = maxX - minX + 1;
    const spanY = maxY - minY + 1;
    if (n < 36 || spanX < minSpan) continue;
    if (spanY > Math.max(48, spanX * 0.38)) continue;
    const midY = ySum / n;
    // A studio horizon sits in the far background, usually the upper half.
    if (box && midY > box.minY + (box.maxY - box.minY) * 0.35 && minX > w * 0.2) continue;
    return true;
  }
  return false;
}

/**
 * Stair-stepped cut-out edges or a uniform grey halo band around the silhouette.
 */
export function jaggedHaloLikely(src: Raster, box: CarBox | null, mask?: Uint8Array | null): boolean {
  if (!box) return false;
  const { width: w, height: h, data } = src;
  const floor = cornerFloor(src);
  let rows = 0;
  let haloRows = 0;
  let stairRows = 0;
  const outerX: number[] = [];

  const isBody = (x: number, y: number) => {
    if (mask && mask.length === w * h) return Boolean(mask[y * w + x]);
    const i = (y * w + x) * 4;
    return chromaAt(data, i) > 16 || lumAt(data, i) < 92;
  };

  for (let y = box.minY + 2; y <= box.maxY - 2; y += 2) {
    let edgeX = -1;
    for (let x = Math.min(w - 2, box.maxX + 6); x >= box.minX; x--) {
      if (isBody(x, y)) {
        edgeX = x;
        break;
      }
    }
    if (edgeX < 0 || edgeX >= w - 16) continue;
    rows += 1;
    const band: number[] = [];
    for (let x = edgeX + 1; x <= Math.min(w - 3, edgeX + 8); x++) {
      if (chromaAt(data, (y * w + x) * 4) > 18) break;
      band.push(lumAt(data, (y * w + x) * 4));
    }
    if (band.length < 6) continue;
    const mean = band.reduce((a, b) => a + b, 0) / band.length;
    const std = Math.sqrt(band.reduce((a, b) => a + (b - mean) ** 2, 0) / band.length);
    const shelf = std < 4.2 && mean > 112 && mean < Math.min(150, floor - 40);
    if (!shelf) continue;
    let jumpX = -1;
    for (let x = edgeX + 3; x < Math.min(w - 3, edgeX + 24); x++) {
      const step = lumAt(data, (y * w + x + 2) * 4) - lumAt(data, (y * w + x) * 4);
      if (step > 8) {
        jumpX = x;
        break;
      }
    }
    // A real contact shadow fades. A pasted halo ends on a hard step.
    if (jumpX < 0) continue;
    haloRows += 1;
    outerX.push(jumpX);
  }

  for (let i = 1; i < outerX.length; i++) {
    const dx = Math.abs(outerX[i]! - outerX[i - 1]!);
    if (dx <= 2) stairRows += 1;
  }

  const haloRatio = rows ? haloRows / rows : 0;
  const stairRatio = outerX.length > 8 ? stairRows / (outerX.length - 1) : 0;
  if (haloRatio > 0.2 && stairRatio > 0.35) return true;
  return sideHaloBand(src, box, mask);
}

/**
 * A pasted composite leaves a grey band along the upper right silhouette.
 * Dark body paint is not a halo. A grounded shadow stays under the tyres.
 */
function sideHaloBand(src: Raster, box: CarBox, mask?: Uint8Array | null): boolean {
  const { width: w, height: h, data } = src;
  // The pasted band sits on the upper flank. Contact shadow lives lower and must not fail this check.
  const y0 = box.minY + Math.round((box.maxY - box.minY) * 0.12);
  const y1 = box.minY + Math.round((box.maxY - box.minY) * 0.46);
  let rows = 0;
  let band = 0;
  const drops: number[] = [];
  for (let y = y0; y <= y1; y += 2) {
    let edge = -1;
    for (let x = Math.min(w - 2, box.maxX + 8); x >= box.minX; x--) {
      const i = (y * w + x) * 4;
      if (mask && mask.length === w * h) {
        if (mask[y * w + x]) {
          edge = x;
          break;
        }
        continue;
      }
      // Dark grey paint stays body. A mid-grey cut-out band sits lighter than this.
      if (chromaAt(data, i) > 16 || lumAt(data, i) < 118) {
        edge = x;
        break;
      }
    }
    if (edge < 0 || edge > w - 36) continue;
    rows += 1;
    const near = (lumAt(data, (y * w + edge + 3) * 4) + lumAt(data, (y * w + edge + 5) * 4) + lumAt(data, (y * w + edge + 7) * 4)) / 3;
    const far = (lumAt(data, (y * w + edge + 26) * 4) + lumAt(data, (y * w + edge + 30) * 4) + lumAt(data, (y * w + edge + 34) * 4)) / 3;
    const drop = far - near;
    drops.push(drop);
    if (drop > 16) band += 1;
  }
  if (rows < 12) return false;
  drops.sort((a, b) => a - b);
  const median = drops[Math.floor(drops.length / 2)] || 0;
  return band / rows > 0.45 && median > 18;
}
