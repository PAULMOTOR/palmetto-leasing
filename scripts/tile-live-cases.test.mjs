/**
 * Live-test cases: yellow 812 identify, Competizione seats, lip vs wing, studio composite.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import jpeg from "jpeg-js";
import { candidateUrls, classifyFetchUrl, shrinkThumb } from "../src/lib/imagine/photo-candidates.ts";
import { hardReject, pickSlots, spoilerLabel } from "../src/lib/imagine/photo-pick.ts";
import { readScores, spoilerOf } from "../src/lib/imagine/photo-classify.ts";
import { compositeStudioTile, matteCar } from "../src/lib/imagine/tile-matte.ts";
import { renderStudioTemplate, STUDIO_FLOOR } from "../src/lib/imagine/studio-template.ts";
import { decodeJpegBuffer, scoreTileRaster } from "../src/lib/imagine/tile-pixels.ts";
import { isInteriorPhoto, isLikelyJunk } from "../src/lib/leasing/gallery.ts";

function photo(i, role, confidence, extra = {}) {
  return {
    i,
    role,
    roleConfidence: confidence,
    fullCar: true,
    doorsClosed: true,
    overlay: "none",
    light: "good",
    sharp: true,
    spoilerVisible: "none",
    reject: "",
    ...extra,
  };
}

test("Competizione cabin URLs are not junk and are not dropped before classification", () => {
  const seats =
    "https://img2.d2cmedia.ca/s896b359814d2afe380d6f6e7b4be8c37e/5824/14503045/11/Ferrari-812_Competizione-2022.jpg";
  const front =
    "https://img2.d2cmedia.ca/s896b359814d2afe380d6f6e7b4be8c37e/5824/14503045/1/Ferrari-812_Competizione-2022.jpg";
  assert.equal(isLikelyJunk(seats), false);
  assert.equal(isInteriorPhoto(seats), false);
  const urls = candidateUrls([front, seats]);
  assert.ok(urls.includes(seats));
  const candidates = readFileSync(new URL("../src/lib/imagine/photo-candidates.ts", import.meta.url), "utf8");
  assert.doesNotMatch(candidates, /looksLikeCabin/);
  assert.doesNotMatch(candidates, /isInteriorPhoto/);
  assert.doesNotMatch(candidates, /INTERIOR_RE/);
});

test("a seats photo with a visible cabin is not rejected for fullCar false", () => {
  assert.equal(hardReject(photo(0, "seats", 0.7, { fullCar: false }), "seats"), null);
});

test("a weak or missing front still occupies the slot", () => {
  const picks = pickSlots(
    [
      { url: "https://cdn.example/front.jpg", bytes: 80_000, index: 0 },
      { url: "https://cdn.example/rear.jpg", bytes: 70_000, index: 1 },
    ],
    [photo(0, "front_3_4", 0.42, { fullCar: true }), photo(1, "rear_3_4", 0.5)],
  );
  assert.equal(picks.front?.url, "https://cdn.example/front.jpg");
  assert.equal(picks.front?.band, "missing");
  assert.equal(picks.rear?.band, "missing");
  assert.match(picks.needs || "", /Needs Front 3\/4 and Rear 3\/4/);
});

test("a lip reading is not a raised wing", () => {
  assert.equal(spoilerOf("lip"), "lip");
  assert.equal(spoilerOf("yes"), "raised");
  assert.equal(spoilerLabel("lip"), "Lip seen");
  assert.equal(spoilerLabel("raised"), "Wing seen");
  const parsed = readScores(
    {
      photos: [
        {
          i: 0,
          role: "rear_3_4",
          roleConfidence: 0.9,
          fullCar: true,
          doorsClosed: true,
          overlay: "none",
          light: "good",
          sharp: true,
          spoilerVisible: "lip",
        },
      ],
    },
    1,
  );
  assert.equal(parsed?.[0]?.spoilerVisible, "lip");
});

test("Alberta full-size listing photos shrink instead of being sent raw", () => {
  const url =
    "https://prod.pictures.autoscout24.net/listing-images/44e25bd3-cf20-4c0f-a3dd-d6582d208086_26669513-af50-455e-be64-0aae57229b87.jpg";
  assert.equal(classifyFetchUrl(url), `${url}/1280x960.jpg`);
  const src = readFileSync(new URL("../src/lib/imagine/photo-candidates.ts", import.meta.url), "utf8");
  assert.match(src, /if \(!raster\) return null/);
  assert.doesNotMatch(src, /return dataUri\.startsWith\("data:image\/"\)/);
});

test("studio template is an empty floor with documented colours", () => {
  const tile = renderStudioTemplate(64);
  const i = 0;
  assert.ok(Math.abs(tile.data[i] - STUDIO_FLOOR.top.r) <= 2);
  const asset = readFileSync(new URL("../public/vehicles/palmetto-studio-v1.jpg", import.meta.url));
  const decoded = jpeg.decode(asset, { useTArray: true });
  assert.equal(decoded.width, 1024);
  assert.equal(decoded.height, 1024);
  const spec = readFileSync(new URL("../docs/brand/tile-image-spec.md", import.meta.url), "utf8");
  assert.match(spec, /palmetto-studio-v1/);
  assert.match(spec, /236, 236, 234/);
});

test("matte composite puts a car on the studio template without a flat dealer fill", () => {
  const side = 200;
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      const car = x >= 70 && x <= 130 && y >= 30 && y <= 170;
      data[i] = car ? 180 : 150;
      data[i + 1] = car ? 20 : 150;
      data[i + 2] = car ? 20 : 152;
      data[i + 3] = 255;
    }
  }
  const src = { width: side, height: side, data };
  const alpha = matteCar(src);
  assert.ok(alpha);
  assert.ok(alpha[100 * side + 100] > 0.8);
  assert.ok(alpha[4 * side + 4] < 0.2);
  const placed = compositeStudioTile(src, renderStudioTemplate(200));
  assert.ok(placed);
  const corner = placed.raster.data;
  assert.ok(corner[0] > 220);
  assert.ok(Math.abs(corner[0] - corner[2]) < 8);
  const score = scoreTileRaster(placed.raster);
  assert.equal(score.cutoff, false);
  assert.ok(Math.abs(score.fill - 0.86) <= 0.04);
  assert.ok(score.minMargin >= 0.06);
});

test("identify logging records counts and scores without secrets", () => {
  const src = readFileSync(new URL("../src/lib/imagine/ensure-picks.ts", import.meta.url), "utf8");
  assert.match(src, /\[tile-identify\]/);
  assert.match(src, /candidateCount/);
  assert.match(src, /downloadFailures/);
  assert.match(src, /visionStatus/);
  assert.match(src, /bestFront/);
  assert.doesNotMatch(src, /console\.(info|error|log)\([^\)]*apiKey/);
  assert.doesNotMatch(src, /bestFront:.*apiKey/);
});

test("QC composites onto the studio and reports measured fill", () => {
  const qc = readFileSync(new URL("../src/lib/imagine/tile-qc.ts", import.meta.url), "utf8");
  assert.match(qc, /compositeStudioTileDataUri/);
  assert.doesNotMatch(qc, /autoFixDataUri/);
  assert.match(qc, /pixel\.fill\.toFixed\(3\)/);
  assert.match(qc, /lip, not a raised wing/);
});
