/**
 * Pixel QC and auto-fix — no model calls.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  autoFixRaster,
  encodeJpegDataUri,
  makeTestTile,
  rearWingLikely,
  rotate180Raster,
  decodeJpegBuffer,
  scoreTileDataUri,
  scoreTileRaster,
} from "../src/lib/imagine/tile-pixels.ts";
import { TILE_QC } from "../src/lib/imagine/tile-qc-config.ts";
import { readFileSync } from "node:fs";

test("centred F430-scale tile passes pixel checks", () => {
  const side = 200;
  const long = Math.round(TILE_QC.targetFill * side);
  const short = Math.round(long * 0.62);
  const minX = Math.round((side - short) / 2);
  const minY = Math.round((side - long) / 2);
  const tile = makeTestTile({
    side,
    box: { minX, minY, maxX: minX + short - 1, maxY: minY + long - 1 },
  });
  const score = scoreTileRaster(tile);
  assert.equal(score.cutoff, false);
  assert.equal(score.action, "pass");
  assert.ok(Math.abs(score.fill - TILE_QC.targetFill) <= TILE_QC.fillTolerance);
  assert.ok(score.minMargin >= TILE_QC.minMargin);
});

test("car touching an edge is cut off and must regenerate", () => {
  const tile = makeTestTile({
    side: 160,
    box: { minX: 20, minY: 0, maxX: 140, maxY: 150 },
  });
  const score = scoreTileRaster(tile);
  assert.equal(score.cutoff, true);
  assert.equal(score.action, "regenerate");
  assert.ok(score.reasons.some((r) => r.startsWith("cut off")));
  assert.equal(autoFixRaster(tile), null);
});

test("small fully framed car is auto-fixable and lands on the target footprint", () => {
  const tile = makeTestTile({
    side: 200,
    box: { minX: 70, minY: 60, maxX: 130, maxY: 140 },
  });
  const before = scoreTileRaster(tile);
  assert.equal(before.action, "autofix");
  const fixed = autoFixRaster(tile);
  assert.ok(fixed);
  const after = scoreTileRaster(fixed);
  assert.equal(after.cutoff, false);
  assert.ok(Math.abs(after.fill - TILE_QC.targetFill) <= TILE_QC.fillTolerance);
  assert.ok(Math.abs(after.centroidOffset.x) <= TILE_QC.maxCentroidOffset);
  assert.ok(Math.abs(after.centroidOffset.y) <= TILE_QC.maxCentroidOffset);
  assert.ok(after.minMargin >= TILE_QC.minMargin);
});

test("grey band at the edge fails background uniformity", () => {
  const side = 200;
  const long = Math.round(TILE_QC.targetFill * side);
  const short = Math.round(long * 0.62);
  const minX = Math.round((side - short) / 2);
  const minY = Math.round((side - long) / 2);
  const tile = makeTestTile({
    side,
    box: { minX, minY, maxX: minX + short - 1, maxY: minY + long - 1 },
    band: { edge: "bottom", lum: 160, px: 6 },
  });
  const score = scoreTileRaster(tile);
  assert.equal(score.backgroundUniform, false);
  assert.ok(score.reasons.some((r) => r.startsWith("background")));
});

test("180 rotation swaps nose and tail without changing fill", () => {
  const tile = makeTestTile({
    side: 120,
    box: { minX: 40, minY: 10, maxX: 80, maxY: 100 },
  });
  // Mark the bottom of the car darker so rotation is observable.
  for (let y = 90; y <= 100; y++) {
    for (let x = 40; x <= 80; x++) {
      const i = (y * 120 + x) * 4;
      tile.data[i] = 20;
      tile.data[i + 1] = 20;
      tile.data[i + 2] = 20;
    }
  }
  const rotated = rotate180Raster(tile);
  // y=100 maps to y=19 after a 180° turn on a 120px square.
  const mapped = (19 * 120 + 59) * 4;
  assert.equal(rotated.data[mapped], 20);
  const before = scoreTileRaster(tile);
  const after = scoreTileRaster(rotated);
  assert.ok(Math.abs(before.fill - after.fill) < 0.02);
});

test("jpeg round-trip keeps a passing score", () => {
  const side = 200;
  const long = Math.round(TILE_QC.targetFill * side);
  const short = Math.round(long * 0.62);
  const minX = Math.round((side - short) / 2);
  const minY = Math.round((side - long) / 2);
  const tile = makeTestTile({
    side,
    box: { minX, minY, maxX: minX + short - 1, maxY: minY + long - 1 },
  });
  const uri = encodeJpegDataUri(tile, 92);
  assert.ok(uri);
  const score = scoreTileDataUri(uri);
  assert.ok(score);
  assert.equal(score.cutoff, false);
});

test("off-centre grey car with a right and bottom band is recentred and cleaned", () => {
  const side = 200;
  const tile = makeTestTile({
    side,
    floor: [210, 210, 210],
    car: [120, 120, 120],
    box: { minX: 28, minY: 24, maxX: 118, maxY: 168 },
  });
  for (let y = 0; y < side; y++) {
    for (let x = side - 10; x < side; x++) {
      const i = (y * side + x) * 4;
      tile.data[i] = 188;
      tile.data[i + 1] = 188;
      tile.data[i + 2] = 188;
    }
  }
  for (let y = side - 10; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      tile.data[i] = 188;
      tile.data[i + 1] = 188;
      tile.data[i + 2] = 188;
    }
  }
  const before = scoreTileRaster(tile);
  assert.notEqual(before.action, "pass");
  const fixed = autoFixRaster(tile);
  assert.ok(fixed);
  const after = scoreTileRaster(fixed);
  assert.equal(after.ok, true);
  assert.ok(Math.abs(after.centroidOffset.x) <= TILE_QC.maxCentroidOffset);
  assert.ok(after.minMargin >= TILE_QC.minMargin);
  assert.equal(after.backgroundUniform, true);
});

test("a tight top margin is scaled back to the even buffer", () => {
  const side = 200;
  const tile = makeTestTile({
    side,
    box: { minX: 60, minY: 4, maxX: 140, maxY: 188 },
  });
  const before = scoreTileRaster(tile);
  assert.ok(before.minMargin < TILE_QC.minMargin);
  const fixed = autoFixRaster(tile);
  assert.ok(fixed);
  const after = scoreTileRaster(fixed);
  assert.ok(after.minMargin >= TILE_QC.minMargin);
  assert.ok(after.margins.top / side >= TILE_QC.minMargin);
  assert.ok(after.margins.bottom / side >= TILE_QC.minMargin);
});

test("a dark slab at the tail reads as a rear wing", () => {
  const side = 200;
  const long = Math.round(TILE_QC.targetFill * side);
  const short = Math.round(long * 0.62);
  const minX = Math.round((side - short) / 2);
  const minY = Math.round((side - long) / 2);
  const plain = makeTestTile({
    side,
    car: [220, 180, 40],
    box: { minX, minY, maxX: minX + short - 1, maxY: minY + long - 1 },
  });
  assert.equal(rearWingLikely(plain), false);
  const winged = makeTestTile({
    side,
    car: [220, 180, 40],
    box: { minX, minY, maxX: minX + short - 1, maxY: minY + long - 1 },
  });
  const wingBottom = minY + Math.round(long * 0.08);
  for (let y = minY; y <= wingBottom; y++) {
    for (let x = minX; x <= minX + short - 1; x++) {
      const i = (y * side + x) * 4;
      winged.data[i] = 28;
      winged.data[i + 1] = 28;
      winged.data[i + 2] = 28;
    }
  }
  assert.equal(rearWingLikely(winged), true);
});

test("raw three-quarter previews segment the car instead of the studio floor", () => {
  for (const name of ["preview-250.jpg", "preview-812.jpg", "preview-battista.jpg"]) {
    const raster = decodeJpegBuffer(readFileSync(new URL(`./fixtures/tile-qc/${name}`, import.meta.url)));
    assert.ok(raster, name);
    const score = scoreTileRaster(raster);
    assert.equal(score.cutoff, false, name);
    assert.equal(score.segmentationUncertain, false, name);
    assert.ok(score.fill < 0.98, `${name} fill ${score.fill}`);
    assert.ok(score.minMargin > 0.03, `${name} margin ${score.minMargin}`);
    assert.equal(score.backgroundUniform, true, name);
    assert.ok(score.box && score.box.minX > 20 && score.box.maxX < raster.width - 20, name);
  }
});

test("three-quarter framing ignores a high fill when the margin is safe", () => {
  const side = 200;
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      const dx = x - 100;
      const dy = y - 100;
      const along = dx * 0.7 + dy * 0.7;
      const across = -dx * 0.7 + dy * 0.7;
      const car = Math.abs(along) < 92 && Math.abs(across) < 28;
      data[i] = car ? 28 : 220;
      data[i + 1] = car ? 28 : 220;
      data[i + 2] = car ? 28 : 220;
      data[i + 3] = 255;
    }
  }
  const tile = { width: side, height: side, data };
  const plain = scoreTileRaster(tile);
  const framed = scoreTileRaster(tile, { framing: "three-quarter" });
  assert.ok(plain.fill > 0.9, `fill ${plain.fill}`);
  assert.equal(plain.reasons.some((r) => r.startsWith("fill ")), true);
  assert.ok(framed.minMargin >= TILE_QC.minMargin, `margin ${framed.minMargin}`);
  assert.equal(framed.reasons.some((r) => r.startsWith("fill ")), false);
});

test("a margin rescale keeps the cove gradient instead of a flat edge band", async () => {
  const { reframeThreeQuarterRaster } = await import("../src/lib/imagine/tile-cove.ts");
  const side = 240;
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    const lum = Math.round(200 + (32 * y) / (side - 1));
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
      data[i + 3] = 255;
    }
  }
  for (let y = 8; y < side - 8; y++) {
    for (let x = 70; x < 170; x++) {
      const i = (y * side + x) * 4;
      data[i] = 30;
      data[i + 1] = 30;
      data[i + 2] = 30;
    }
  }
  const framed = reframeThreeQuarterRaster({ width: side, height: side, data });
  assert.ok(framed);
  const score = scoreTileRaster(framed, { framing: "three-quarter" });
  assert.ok(score.minMargin >= TILE_QC.minMargin);
  const top = [];
  for (let x = 0; x < framed.width; x += 8) {
    const i = x * 4;
    top.push(framed.data[i]);
  }
  const mean = top.reduce((a, b) => a + b, 0) / top.length;
  const variance = top.reduce((a, b) => a + (b - mean) ** 2, 0) / top.length;
  const below = framed.data[(12 * framed.width + 20) * 4];
  assert.ok(Math.abs(mean - below) < 18);
  assert.ok(Math.sqrt(variance) < 12);
});

test("a cast shadow at the edge is not a cut-off car", () => {
  const side = 200;
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    const lum = Math.round(200 + (28 * y) / (side - 1));
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
      data[i + 3] = 255;
    }
  }
  for (let y = 40; y < 150; y++) {
    for (let x = 36; x < 130; x++) {
      const i = (y * side + x) * 4;
      data[i] = 36;
      data[i + 1] = 36;
      data[i + 2] = 36;
    }
  }
  for (let y = 70; y < 130; y++) {
    for (let x = 120; x < side; x++) {
      const fade = (x - 120) / (side - 120);
      const lum = Math.round(150 + fade * 40);
      const i = (y * side + x) * 4;
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
    }
  }
  const score = scoreTileRaster({ width: side, height: side, data }, { framing: "three-quarter" });
  assert.equal(score.cutoff, false, score.reasons.join("; "));
  assert.ok(score.box && score.box.maxX < side - 20, `box ${JSON.stringify(score.box)}`);
  assert.ok(score.minMargin > 0.1, `margin ${score.minMargin}`);
  assert.equal(score.backgroundUniform, true, `edge std ${score.edgeLumStd}`);
});

test("cove normalisation keeps a soft shadow smooth", async () => {
  const { normaliseCoveTone } = await import("../src/lib/imagine/tile-cove.ts");
  const side = 160;
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      data[i] = 150;
      data[i + 1] = 150;
      data[i + 2] = 150;
      data[i + 3] = 255;
    }
  }
  for (let y = 36; y < 100; y++) {
    for (let x = 40; x < 110; x++) {
      const i = (y * side + x) * 4;
      data[i] = 180;
      data[i + 1] = 28;
      data[i + 2] = 28;
    }
  }
  for (let y = 96; y < 140; y++) {
    for (let x = 48; x < 130; x++) {
      const dx = (x - 88) / 42;
      const dy = (y - 118) / 22;
      const falloff = Math.min(1, dx * dx + dy * dy);
      const lum = Math.round(108 + falloff * 42);
      const i = (y * side + x) * 4;
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
    }
  }
  const before = { width: side, height: side, data };
  const toned = normaliseCoveTone(before);
  assert.equal(toned.ok, true);
  if (!toned.ok) return;
  const region = { x0: 56, y0: 104, x1: 120, y1: 132 };
  const beforeEnergy = edgeEnergy(before, region);
  const afterEnergy = edgeEnergy(toned.raster, region);
  // A multiplicative gain scales the soft gradient. New speckles would raise edge energy beyond that scale.
  assert.ok(afterEnergy <= beforeEnergy * toned.gain * 1.12 + 0.4, `edge energy ${beforeEnergy} -> ${afterEnergy}`);
  assert.ok(maxNeighbourJump(toned.raster, region) <= maxNeighbourJump(before, region) * toned.gain + 2);
});

function maxNeighbourJump(raster, region) {
  let max = 0;
  for (let y = region.y0; y < region.y1; y++) {
    for (let x = region.x0; x < region.x1; x++) {
      const i = (y * raster.width + x) * 4;
      max = Math.max(max, Math.abs(raster.data[i] - raster.data[i + 4]));
    }
  }
  return max;
}

function edgeEnergy(raster, region) {
  let sum = 0;
  let n = 0;
  for (let y = region.y0; y < region.y1; y++) {
    for (let x = region.x0; x < region.x1; x++) {
      const i = (y * raster.width + x) * 4;
      const right = (y * raster.width + x + 1) * 4;
      sum += Math.abs(raster.data[i] - raster.data[right]);
      n += 1;
    }
  }
  return sum / n;
}

test("cove normalisation lifts a dark background and leaves paint alone", async () => {
  const { normaliseCoveTone } = await import("../src/lib/imagine/tile-cove.ts");
  const side = 120;
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      const car = x >= 40 && x <= 80 && y >= 30 && y <= 90;
      data[i] = car ? 180 : 150;
      data[i + 1] = car ? 30 : 150;
      data[i + 2] = car ? 30 : 150;
      data[i + 3] = 255;
    }
  }
  const toned = normaliseCoveTone({ width: side, height: side, data });
  assert.equal(toned.ok, true);
  if (!toned.ok) return;
  const bg = toned.raster.data[8 * 4];
  const paint = toned.raster.data[(50 * side + 60) * 4];
  assert.ok(bg > 170);
  assert.equal(paint, 180);
});

test("three-quarter v2 keeps the raw tile and retries a dark cove", () => {
  const qc = readFileSync(new URL("../src/lib/imagine/tile-qc.ts", import.meta.url), "utf8");
  const gen = readFileSync(new URL("../src/lib/imagine/generate-thumb.ts", import.meta.url), "utf8");
  const config = readFileSync(new URL("../src/lib/imagine/tile-qc-config.ts", import.meta.url), "utf8");
  assert.match(config, /THREE_QUARTER_PIXEL_EDITS = false/);
  assert.match(qc, /THREE_QUARTER_PIXEL_EDITS && backgroundFailed/);
  assert.match(qc, /cove too dark/);
  assert.match(qc, /qcThreeQuarterCompositeFallback/);
  assert.match(qc, /compositeKeepsShadow/);
  assert.match(gen, /accepted lighter raw/);
  assert.match(gen, /bothBackground/);
  assert.doesNotMatch(qc, /normaliseCoveTone/);
});

test("cove darkness fails the Senna-like raw and passes the lighter raws", async () => {
  const { encodeJpegDataUri, measureCoveTone } = await import("../src/lib/imagine/tile-pixels.ts");
  const tile = (far, near) => {
    const side = 80;
    const data = new Uint8Array(side * side * 4);
    for (let y = 0; y < side; y++) {
      const lum = y < side * 0.45 ? far : near;
      for (let x = 0; x < side; x++) {
        const i = (y * side + x) * 4;
        data[i] = lum;
        data[i + 1] = lum;
        data[i + 2] = lum;
        data[i + 3] = 255;
      }
    }
    for (let y = 24; y < 56; y++) {
      for (let x = 24; x < 56; x++) {
        const i = (y * side + x) * 4;
        data[i] = 40;
        data[i + 1] = 40;
        data[i + 2] = 180;
      }
    }
    return encodeJpegDataUri({ width: side, height: side, data }, 92);
  };
  const senna = measureCoveTone(tile(151, 181));
  const gt = measureCoveTone(tile(185, 206));
  const ferrari = measureCoveTone(tile(194, 211));
  assert.equal(senna.dark, true, `senna ${senna.far}/${senna.near}`);
  assert.equal(gt.dark, false, `gt ${gt.far}/${gt.near}`);
  assert.equal(ferrari.dark, false, `812 ${ferrari.far}/${ferrari.near}`);
});

test("a dark or slightly tight raw is kept after the retry regardless of the live tile", () => {
  const gen = readFileSync(new URL("../src/lib/imagine/generate-thumb.ts", import.meta.url), "utf8");
  assert.match(gen, /salvageableRaw/);
  assert.match(gen, /minMargin < 0\.06 - 0\.01/);
  assert.match(gen, /accepted lighter raw/);
  assert.doesNotMatch(gen, /liveCoveLightness/);
  assert.match(gen, /coveFar/);
});

test("a soft contact shadow does not fail the jagged halo check", () => {
  const side = 180;
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    const lum = Math.round(190 + (30 * y) / (side - 1));
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
      data[i + 3] = 255;
    }
  }
  for (let y = 36; y < 120; y++) {
    for (let x = 40; x < 120; x++) {
      const i = (y * side + x) * 4;
      data[i] = 32;
      data[i + 1] = 32;
      data[i + 2] = 32;
    }
  }
  for (let y = 112; y < 150; y++) {
    for (let x = 48; x < 150; x++) {
      const fade = Math.min(1, Math.hypot((x - 90) / 50, (y - 128) / 20));
      const lum = Math.round(120 + fade * 70);
      const i = (y * side + x) * 4;
      data[i] = Math.min(data[i], lum);
      data[i + 1] = data[i];
      data[i + 2] = data[i];
    }
  }
  const score = scoreTileRaster({ width: side, height: side, data }, { framing: "three-quarter" });
  assert.equal(score.jaggedHalo, false, score.reasons.join("; "));
});

test("live Senna tile fails the jagged halo check", () => {
  const raster = decodeJpegBuffer(readFileSync(new URL("./fixtures/tile-qc/senna-halo.jpg", import.meta.url)));
  assert.ok(raster);
  const score = scoreTileRaster(raster);
  assert.equal(score.jaggedHalo, true);
  assert.equal(score.ok, false);
  assert.ok(score.reasons.some((r) => r.includes("jagged halo")));
});

test("Marianetti Ford GT tile fails the hard horizon check", () => {
  const raster = decodeJpegBuffer(readFileSync(new URL("./fixtures/tile-qc/gt-horizon.jpg", import.meta.url)));
  assert.ok(raster);
  const score = scoreTileRaster(raster);
  assert.equal(score.hardHorizon, true);
  assert.equal(score.backgroundUniform, false);
  assert.ok(score.reasons.some((r) => r.includes("hard horizon")));
});

test("the previous Senna composite still fails the halo check", () => {
  const raster = decodeJpegBuffer(readFileSync(new URL("./fixtures/tile-qc/senna-after-halo.jpg", import.meta.url)));
  assert.ok(raster);
  const score = scoreTileRaster(raster);
  assert.equal(score.jaggedHalo, true);
  assert.ok(score.reasons.some((r) => r.includes("jagged halo")));
});

test("Senna composite drops the jagged halo and lands on the seamless cove", async () => {
  const { compositeStudioTile } = await import("../src/lib/imagine/tile-matte.ts");
  const { loadStudioTemplate34 } = await import("../src/lib/imagine/studio-template.ts");
  const raster = decodeJpegBuffer(readFileSync(new URL("./fixtures/tile-qc/senna-halo.jpg", import.meta.url)));
  assert.ok(raster);
  const placed = compositeStudioTile(raster, loadStudioTemplate34(), "three-quarter");
  assert.ok(placed);
  const score = scoreTileRaster(placed.raster);
  assert.equal(score.jaggedHalo, false);
  assert.equal(score.hardHorizon, false);
});

test("a passing three-quarter tile has no horizon and no jagged halo", () => {
  const raster = decodeJpegBuffer(readFileSync(new URL("./fixtures/tile-qc/preview-812.jpg", import.meta.url)));
  assert.ok(raster);
  const score = scoreTileRaster(raster);
  assert.equal(score.hardHorizon, false);
  assert.equal(score.jaggedHalo, false);
});

test("failed QC hides a tile from the shopper grid", () => {
  const queries = readFileSync(new URL("../src/lib/leasing/queries.ts", import.meta.url), "utf8");
  const shopper = readFileSync(new URL("../src/lib/leasing/shopper-inventory.ts", import.meta.url), "utf8");
  const qc = readFileSync(new URL("../src/lib/imagine/tile-qc.ts", import.meta.url), "utf8");
  const policy = readFileSync(new URL("../src/lib/imagine/tile-qc-policy.ts", import.meta.url), "utf8");
  const support = readFileSync(new URL("../src/lib/admin/image-support.ts", import.meta.url), "utf8");
  assert.match(qc, /tileQcBlocksShopper/);
  assert.match(policy, /agreeingQcStatus/);
  assert.match(shopper, /tileQcBlocksShopper/);
  assert.match(shopper, /tile-qc-policy/);
  assert.match(queries, /rowOnShopperGrid/);
  assert.doesNotMatch(queries, /from ["']@\/lib\/imagine\/tile-qc["']/);
  assert.doesNotMatch(shopper, /from ["']@\/lib\/imagine\/tile-qc["']/);
  assert.doesNotMatch(policy, /node:fs/);
  assert.doesNotMatch(support, /from ["']@\/lib\/mail\/send["']/);
});
