/**
 * Photo pick scoring — no model calls.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { bandFor, hardReject, pickSlots, qualityScore } from "../src/lib/imagine/photo-pick.ts";
import { isRearOrThreeQuarterPhoto } from "../src/lib/leasing/gallery.ts";
import { readFileSync } from "node:fs";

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
    spoilerVisible: "no",
    reject: "",
    ...extra,
  };
}

test("a clear front three-quarter beats a weaker runner-up", () => {
  const picks = pickSlots(
    [
      { url: "https://cdn.example/front-a.jpg", bytes: 80_000, index: 0 },
      { url: "https://cdn.example/front-b.jpg", bytes: 90_000, index: 1 },
      { url: "https://cdn.example/rear.jpg", bytes: 70_000, index: 2 },
    ],
    [photo(0, "front_3_4", 0.92), photo(1, "front_3_4", 0.7), photo(2, "rear_3_4", 0.91)],
  );
  assert.equal(picks.front?.url, "https://cdn.example/front-a.jpg");
  assert.equal(picks.front?.band, "accept");
  assert.equal(picks.rear?.band, "accept");
  assert.equal(picks.needs, "");
});

test("a near tie stays weak and asks for review", () => {
  assert.equal(bandFor(0.9, 90, 0.04), "weak");
  assert.equal(bandFor(0.7, 80, 0.2), "weak");
  assert.equal(bandFor(0.5, 90, 0.2), "missing");
});

test("cropped exteriors and open doors are rejected", () => {
  assert.equal(hardReject(photo(0, "front_3_4", 0.95, { fullCar: false }), "front_3_4"), "car cropped");
  assert.equal(hardReject(photo(0, "rear_3_4", 0.95, { doorsClosed: false }), "rear_3_4"), "door open");
  assert.ok(qualityScore(photo(0, "front_3_4", 1), "front_3_4") >= 70);
});

test("three-quarter in a URL is not treated as a rear photo", () => {
  assert.equal(isRearOrThreeQuarterPhoto("https://cdn.example/car-3-4.jpg"), false);
  assert.equal(isRearOrThreeQuarterPhoto("https://cdn.example/three-quarter.jpg"), false);
  assert.equal(isRearOrThreeQuarterPhoto("https://cdn.example/rear-quarter.jpg"), true);
});

test("render path does not send the camera plate", () => {
  const src = readFileSync(new URL("../src/lib/imagine/generate-thumb.ts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /palmetto-style-lock/);
  assert.doesNotMatch(src, /STYLE_LOCK/);
  assert.match(src, /identityDataUris\.interior/);
});
