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
    const decoded = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 64 });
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
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const [x0, y0] of corners) {
    for (let y = y0; y < y0 + patch; y += 2) {
      for (let x = x0; x < x0 + patch; x += 2) {
        const i = (y * w + x) * 4;
        r += data[i]!;
        g += data[i + 1]!;
        b += data[i + 2]!;
        n += 1;
      }
    }
  }
  r = Math.round(r / n);
  g = Math.round(g / n);
  b = Math.round(b / n);
  return { r, g, b, lum: (r * 299 + g * 587 + b * 114) / 1000 };
}

function isCarPixel(
  data: Uint8Array,
  i: number,
  floor: { lum: number },
): boolean {
  const L = lumAt(data, i);
  const C = chromaAt(data, i);
  if (C < 26 && L > floor.lum - 34) return false;
  return true;
}

export function findCarBox(src: Raster): CarBox | null {
  const floor = sampleFloor(src);
  const { width: w, height: h, data } = src;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!isCarPixel(data, i, floor)) continue;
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
  const uniform =
    std <= TILE_QC.maxEdgeLumStd && Math.abs(mean - floorLum) <= TILE_QC.maxEdgeLumDelta;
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
  if (cutoff) reasons.push("cutoff");
  if (!cutoff && minMargin < TILE_QC.minMargin) reasons.push("margin");
  if (Math.abs(fill - TILE_QC.targetFill) > TILE_QC.fillTolerance) reasons.push("fill");
  if (
    Math.abs(centroidOffset.x) > TILE_QC.maxCentroidOffset ||
    Math.abs(centroidOffset.y) > TILE_QC.maxCentroidOffset
  ) {
    reasons.push("centre");
  }
  if (!edge.uniform) reasons.push("background");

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
  const floor = sampleFloor(src);
  const side = TILE_QC.outputSide;
  const box = score.box;
  const long = Math.max(box.maxX - box.minX + 1, box.maxY - box.minY + 1);
  const srcSide = Math.min(src.width, src.height);
  let scale = (TILE_QC.targetFill * side) / long;
  // Keep the scaled car inside the minimum margin.
  const maxLong = side * (1 - 2 * TILE_QC.minMargin);
  if (long * scale > maxLong) scale = maxLong / long;
  const srcCx = (box.minX + box.maxX) / 2;
  const srcCy = (box.minY + box.maxY) / 2;
  const out = blankFloor(side, floor);

  for (let y = 0; y < side; y++) {
    const sy = srcCy + (y + 0.5 - side / 2) / scale - 0.5;
    for (let x = 0; x < side; x++) {
      const sx = srcCx + (x + 0.5 - side / 2) / scale - 0.5;
      const di = (y * side + x) * 4;
      if (sx < 0 || sy < 0 || sx > src.width - 1 || sy > src.height - 1) {
        out.data[di] = floor.r;
        out.data[di + 1] = floor.g;
        out.data[di + 2] = floor.b;
        out.data[di + 3] = 255;
        continue;
      }
      sampleBilinear(src, sx, sy, out.data, di);
    }
  }

  // Drop a residual edge band without touching the car or its shadow.
  const band = Math.max(2, Math.round(side * 0.012));
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      if (x >= band && y >= band && x < side - band && y < side - band) continue;
      const i = (y * side + x) * 4;
      if (isCarPixel(out.data, i, floor)) continue;
      out.data[i] = floor.r;
      out.data[i + 1] = floor.g;
      out.data[i + 2] = floor.b;
      out.data[i + 3] = 255;
    }
  }
  return out;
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
