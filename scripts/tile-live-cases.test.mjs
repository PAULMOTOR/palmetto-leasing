/**
 * Live-test cases: yellow 812 identify, Competizione seats, lip vs wing, studio composite.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import jpeg from "jpeg-js";
import { candidateUrls, classifyFetchUrl, galleryImageUrl, shrinkThumb } from "../src/lib/imagine/photo-candidates.ts";
import { hardReject, pickSlots, spoilerLabel, storedPicksReusable, TILE_PICK_REV } from "../src/lib/imagine/photo-pick.ts";
import { keepAdminSlots } from "../src/lib/imagine/ensure-picks.ts";
import { readScores, readTopSurface, spoilerOf } from "../src/lib/imagine/photo-classify.ts";
import { compositeStudioTile, matteCar } from "../src/lib/imagine/tile-matte.ts";
import { lightingReferencePath, renderStudioTemplate, STUDIO_FLOOR } from "../src/lib/imagine/studio-template.ts";
import { decodeJpegBuffer, findCarBox, scoreTileRaster } from "../src/lib/imagine/tile-pixels.ts";
import { isInteriorPhoto, isLikelyJunk } from "../src/lib/leasing/gallery.ts";
import { agreeingQcStatus, qcReasonLooksFailed, qcReasonLooksPassed } from "../src/lib/imagine/tile-qc-policy.ts";
import { inventedRearWing } from "../src/lib/imagine/tile-wing.ts";
import { encodeJpegDataUri, makeTestTile, rearWingLikely } from "../src/lib/imagine/tile-pixels.ts";
import { parseLiveRerenderState, LIVE_RERENDER_CALLS } from "../src/lib/imagine/live-rerender-state.ts";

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
  assert.ok(urls.some((url) => url.includes("/11/Ferrari-812_Competizione-2022.jpg")));
  assert.ok(urls.every((url) => !url.includes("/s8")));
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
  assert.equal(picks.needs, "Needs Front 3/4");
});

test("identify stores top-surface facts from the same vision JSON", () => {
  const facts = readTopSurface({
    topSurface: {
      facts: "solid Giallo, black hood blade only, no roof or rear stripes, louvred rear deck, no rear window",
      stripes: "none",
      stripeColour: "",
      rearDeck: "louvres",
      variant: "812 Competizione",
    },
  });
  assert.equal(facts.stripes, "none");
  assert.equal(facts.rearDeck, "louvres");
  assert.match(facts.facts, /louvred rear deck/);
  assert.equal(facts.variant, "812 Competizione");
});

test("an unexplained vision ok:false passes when every structured flag passes", async () => {
  const { reasonNamesConcreteDefect, threeQuarterVerdictFromFlags } = await import("../src/lib/imagine/tile-qa-parse.ts");
  assert.equal(reasonNamesConcreteDefect("Elevated three-quarter, fascia and wheels visible, stripes match the photos."), false);
  assert.equal(reasonNamesConcreteDefect("photo mismatch: roof stripes missing"), true);
  const passing = {
    ok: false,
    noseLowerLeft: true,
    elevatedThreeQuarter: true,
    sideVisible: true,
    wheelsVisible: true,
    fasciaReadable: true,
    wrongBody: false,
    inverted: false,
    horizonLine: false,
    jaggedHalo: false,
    photoMismatch: false,
    reason: "Elevated three-quarter with the left flank, fascia, and wheels visible. Stripes match the dealer photos.",
  };
  assert.equal(threeQuarterVerdictFromFlags(passing), true);
  assert.equal(threeQuarterVerdictFromFlags({ ...passing, photoMismatch: true, reason: "photo mismatch" }), false);
  const qa = readFileSync(new URL("../src/lib/imagine/tile-qa.ts", import.meta.url), "utf8");
  assert.match(qa, /unexplained ok:false/);
  assert.match(qa, /threeQuarterVerdictFromFlags/);
  assert.doesNotMatch(qa, /parsed\.ok !== false &&\s*noseLowerLeft/);
});

test("vision QA treats Ford GT stripe facts as agreement, not a mismatch", () => {
  const qa = readFileSync(new URL("../src/lib/imagine/tile-qa.ts", import.meta.url), "utf8");
  assert.match(qa, /Stored facts say stripes: yes/);
  assert.match(qa, /Do not set photoMismatch because the stripes exist/);
  assert.match(qa, /black and white|stripeColour/);
  const facts = {
    facts: "black and white stripes with an orange centre line over the roof, hood and rear deck",
    stripes: "yes",
    stripeColour: "black, white, orange centre",
    rearDeck: "unclear",
    variant: "Ford GT",
  };
  assert.equal(facts.stripes, "yes");
  assert.match(facts.facts, /orange centre line/);
});

test("the Imagine prompt treats photo facts as hard constraints", () => {
  const prompt = readFileSync(new URL("../src/lib/imagine/thumb-prompt.ts", import.meta.url), "utf8");
  assert.match(prompt, /no stripes on roof or rear deck/);
  assert.match(prompt, /no rear window, body-colour louvred rear deck/);
  assert.match(prompt, /override the listing title/);
  assert.match(prompt, /photos override the listing title/);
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
  assert.equal(galleryImageUrl(url, "identify"), `${url}/800x600.jpg`);
  const src = readFileSync(new URL("../src/lib/imagine/photo-candidates.ts", import.meta.url), "utf8");
  assert.match(src, /if \(!raster\) return null/);
  assert.doesNotMatch(src, /return dataUri\.startsWith\("data:image\/"\)/);
});

test("studio template is an empty floor with documented colours", () => {
  const tile = renderStudioTemplate(64);
  const i = 0;
  assert.ok(Math.abs(tile.data[i] - STUDIO_FLOOR.farLeft.r) <= 2);
  const asset = readFileSync(new URL("../public/vehicles/palmetto-studio-v2.jpg", import.meta.url));
  const decoded = jpeg.decode(asset, { useTArray: true });
  assert.equal(decoded.width, 1024);
  assert.equal(decoded.height, 1024);
  const lighting = readFileSync(new URL("../public/vehicles/palmetto-lighting-f430-scuderia.jpg", import.meta.url));
  assert.ok(lighting.length > 1000);
  const spec = readFileSync(new URL("../docs/brand/tile-image-spec.md", import.meta.url), "utf8");
  assert.match(spec, /palmetto-studio-v2/);
  assert.match(spec, /palmetto-lighting-f430-scuderia/);
  assert.match(spec, /camera-left/);
  const gen = readFileSync(new URL("../src/lib/imagine/generate-thumb.ts", import.meta.url), "utf8");
  assert.doesNotMatch(gen, /palmetto-lighting-f430-scuderia/);
  assert.match(gen, /studioTemplateDataUri/);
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

test("Renders cards use one Render action and keep Re-pick photos inside Photos", () => {
  const panel = readFileSync(new URL("../src/components/admin/renders-panel.tsx", import.meta.url), "utf8");
  const api = readFileSync(new URL("../src/routes/api/admin/tile-picks.ts", import.meta.url), "utf8");
  const gen = readFileSync(new URL("../src/lib/imagine/generate-thumb.ts", import.meta.url), "utf8");
  assert.match(panel, /\n\s*Render\n/);
  assert.match(panel, /Re-pick photos/);
  assert.match(panel, /Photos/);
  assert.doesNotMatch(panel, /Identify photos/);
  assert.doesNotMatch(panel, /Re-identify photos/);
  assert.doesNotMatch(panel, /Identify page/);
  assert.doesNotMatch(panel, />\s*Re-render\s*</);
  assert.match(panel, /Render studio and dealer-photo cars/);
  assert.match(gen, /ensureTilePicks/);
  assert.match(api, /force: true/);
});

test("a failed or pre-rev pick result is not reused", () => {
  const failed = {
    fingerprint: "gallery",
    spoiler: "unclear",
    needs: "Needs Front 3/4 and Rear 3/4",
  };
  assert.equal(storedPicksReusable(failed, "gallery"), false);
  assert.equal(
    storedPicksReusable(
      {
        fingerprint: "gallery",
        pickRev: TILE_PICK_REV,
        spoiler: "none",
        front: { key: "f", url: "https://cdn.example/f.jpg", confidence: 0.99, quality: 90, band: "accept", source: "auto" },
        rear: { key: "r", url: "https://cdn.example/r.jpg", confidence: 0.99, quality: 90, band: "accept", source: "auto" },
        scores: [photo(0, "front_3_4", 0.99), photo(1, "rear_3_4", 0.99)],
      },
      "gallery",
    ),
    true,
  );
  assert.equal(
    storedPicksReusable(
      {
        fingerprint: "gallery",
        pickRev: TILE_PICK_REV,
        spoiler: "none",
        front: { key: "f", url: "https://cdn.example/f.jpg", confidence: 0.99, quality: 90, band: "accept", source: "auto" },
        rear: { key: "r", url: "https://cdn.example/r.jpg", confidence: 0.99, quality: 90, band: "accept", source: "auto" },
      },
      "gallery",
    ),
    false,
  );
});

test("QC pass label cannot sit beside a pixel failure reason", () => {
  const policy = readFileSync(new URL("../src/lib/imagine/tile-qc-policy.ts", import.meta.url), "utf8");
  const batch = readFileSync(new URL("../src/lib/imagine/batch-thumbs.ts", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../src/components/admin/renders-panel.tsx", import.meta.url), "utf8");
  assert.match(policy, /agreeingQcStatus/);
  assert.match(batch, /stampFailedRerender/);
  assert.match(batch, /tileQcAttempt/);
  assert.doesNotMatch(batch, /hide \? \{ tileQc: "fail" \}/);
  assert.match(panel, /Failed:/);
  assert.match(panel, /Needs photos:/);
  assert.match(panel, /"Live"/);
  assert.match(panel, /qcReasonLooksPassed/);
  assert.match(panel, /function realFailReason/);
  assert.doesNotMatch(panel, /Failed: old recipe/);
  assert.doesNotMatch(panel, /Last render failed/);
  assert.doesNotMatch(panel, />\s*Dealer photo\s*</);
  assert.doesNotMatch(panel, />\s*Needs redo\s*</);
  assert.doesNotMatch(panel, />\s*Inferred\s*</);
  assert.doesNotMatch(panel, />\s*No photo\s*</);
});

test("shopper cards and homepage drop duplicate Lease and WhatsApp actions", () => {
  const card = readFileSync(new URL("../src/components/inventory/vehicle-card.tsx", import.meta.url), "utf8");
  const page = readFileSync(new URL("../src/components/inventory/inventory-page.tsx", import.meta.url), "utf8");
  const footer = readFileSync(new URL("../src/components/layout/footer.tsx", import.meta.url), "utf8");
  const admin = readFileSync(new URL("../src/routes/admin.tsx", import.meta.url), "utf8");
  assert.match(card, /inlineExpanded \? t\("closeLease"\) : t\("leaseCta"\)/);
  assert.doesNotMatch(card, /Learn More/);
  assert.doesNotMatch(card, /WhatsApp/);
  assert.match(page, /whatsappHref/);
  assert.match(footer, /WhatsApp/);
  assert.match(page, /carsOfCatalog/);
  assert.match(page, /t\("perPage"\)/);
  assert.match(page, /searchPlaceholder/);
  assert.match(page, /welcomeHint/);
  assert.match(page, /notSure/);
  assert.match(page, /anAdvisor/);
  assert.doesNotMatch(page, /smsHref/);
  assert.doesNotMatch(page, /sms:/);
  const contact = readFileSync(new URL("../src/lib/leasing/contact.ts", import.meta.url), "utf8");
  assert.doesNotMatch(contact, /smsHref/);
  assert.doesNotMatch(contact, /sms:/);
  assert.match(page, /collectorCars/);
  assert.match(page, /under5000/);
  assert.match(page, /hideFilters/);
  assert.match(page, /palmetto_shopper_filters_open/);
  assert.match(page, /inventory-mini-bar/);
  assert.match(page, /sm:sticky sm:top-\[5.25rem\]/);
  assert.match(page, /id="inventory-mini-bar"/);
  assert.match(page, /top-\[4.75rem\]/);
  assert.doesNotMatch(page, /id="inventory-filters"[\s\S]{0,180}sticky top-\[4.75rem\]/);
  assert.doesNotMatch(page, /5-minute approval/);
  assert.match(admin, /Dealership pool/);
  assert.match(admin, /<summary[^>]*>Settings<\/summary>/);
  assert.ok(admin.indexOf("Dealership pool") < admin.indexOf("Quote defaults"));
  const header = readFileSync(new URL("../src/components/layout/header.tsx", import.meta.url), "utf8");
  const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
  const how = readFileSync(new URL("../src/routes/how-it-works.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(card, /5-minute approval/);
  assert.doesNotMatch(header, /5-minute approval/);
  assert.doesNotMatch(root, /5-minute approval/);
  assert.doesNotMatch(how, /5-minute approval/);
  assert.doesNotMatch(page, /heroKicker/);
  assert.doesNotMatch(page, /questionsOnline/);
});

test("three-quarter v2 is the live recipe and cards stay simple", () => {
  const panel = readFileSync(new URL("../src/components/admin/renders-panel.tsx", import.meta.url), "utf8");
  const api = readFileSync(new URL("../src/routes/api/admin/preview-34.ts", import.meta.url), "utf8");
  const queries = readFileSync(new URL("../src/lib/leasing/queries.ts", import.meta.url), "utf8");
  const thumb = readFileSync(new URL("../src/routes/api/thumb.$id.ts", import.meta.url), "utf8");
  const qa = readFileSync(new URL("../src/lib/imagine/tile-qa.ts", import.meta.url), "utf8");
  const gen = readFileSync(new URL("../src/lib/imagine/generate-thumb.ts", import.meta.url), "utf8");
  const live = readFileSync(new URL("../src/lib/imagine/live-rerender-state.ts", import.meta.url), "utf8");
  const liveJob = readFileSync(new URL("../src/lib/imagine/live-rerender.ts", import.meta.url), "utf8");
  const sweep = readFileSync(new URL("../src/routes/api/cron/sweep.ts", import.meta.url), "utf8");
  assert.doesNotMatch(panel, /Try 3\/4 view/);
  assert.doesNotMatch(panel, /Clear preview/);
  assert.doesNotMatch(panel, /Use this tile/);
  assert.doesNotMatch(panel, /3\/4 preview/);
  assert.match(panel, /Revert to previous tile/);
  assert.match(panel, /Render studio and dealer-photo cars/);
  assert.match(panel, /dealer photo/);
  assert.match(panel, /every 2 minutes/);
  assert.match(panel, /max=\{3000\}/);
  assert.match(panel, /useState<number \| null>\(null\)/);
  assert.doesNotMatch(panel, /useState\(40\)/);
  assert.match(panel, /Pause/);
  assert.match(panel, /Resume/);
  assert.match(api, /previousTileJson/);
  assert.doesNotMatch(queries, /preview34/);
  assert.doesNotMatch(thumb, /preview34/);
  assert.match(qa, /noseLowerLeft/);
  assert.match(qa, /elevatedThreeQuarter/);
  assert.match(qa, /fasciaReadable/);
  assert.match(qa, /three-quarter v2/);
  assert.match(qa, /horizonLine/);
  assert.match(qa, /jaggedHalo/);
  assert.match(qa, /infinity cove/);
  assert.match(qa, /38 degrees toward the car's left side/);
  assert.match(qa, /35 to 45 degrees/);
  assert.match(qa, /not a pure top-down and not an overhead/);
  assert.match(qa, /Competizione-style aero lip/);
  assert.match(qa, /photoMismatch/);
  assert.match(qa, /stored top-surface facts are authoritative/);
  assert.match(qa, /contradicts BOTH the stored facts AND the dealer photos/);
  assert.match(qa, /highest camera angle/);
  assert.match(qa, /stripes: yes/);
  assert.match(qa, /photoMismatch must stay false/);
  assert.match(qa, /contradicts BOTH the stored facts AND the dealer photos/);
  assert.match(qa, /Dealer front photo/);
  assert.match(gen, /pose: "three-quarter-v2"/);
  assert.match(gen, /generateOverheadThumbnail/);
  assert.match(gen, /paintThreeQuarter/);
  assert.match(live, /DEFAULT_RERENDER_BATCH = 8/);
  assert.match(live, /DEFAULT_RERENDER_DAILY_CAP = 2000/);
  assert.match(live, /MAX_RERENDER_DAILY_CAP = 3000/);
  assert.match(live, /dailyCap/);
  assert.match(liveJob, /processLiveRerenderBatch/);
  const renderTest = readFileSync(new URL("../scripts/tile-render-test.mjs", import.meta.url), "utf8");
  assert.match(renderTest, /XAI_API_KEY/);
  assert.match(renderTest, /generateVehicleThumbnail/);
  assert.match(renderTest, /palmettoleasing.com\/vehicle/);
  assert.match(renderTest, /ferrari-of-alberta-2022-ferrari-812-delivery-mileage-full-ppf-giallo-triplo-strato-at-44e25bd3-cf20/);
  assert.match(renderTest, /node scripts\/tile-render-test\.mjs/);
  assert.doesNotMatch(renderTest, /DATABASE_URL/);
  assert.doesNotMatch(renderTest, /from "jiti"|createJiti/);
  assert.doesNotMatch(renderTest, /writeStudioTile|update vehicles/);
  assert.match(renderTest, /keptLiveTile/);
  assert.doesNotMatch(renderTest, /last\.finalDataUri/);
  assert.match(liveJob, /liveRerenderInScope/);
  assert.match(liveJob, /acquireLiveRerenderLock/);
  assert.match(liveJob, /batch already in flight/);
  assert.match(sweep, /prefetchUpcomingGalleries/);
  const vercel = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
  const tick = readFileSync(new URL("../src/routes/api/cron/live-rerender.ts", import.meta.url), "utf8");
  assert.match(vercel, /\/api\/cron\/live-rerender/);
  assert.match(vercel, /\*\/2 \* \* \* \*/);
  assert.match(tick, /processLiveRerenderBatch/);
  assert.match(tick, /fillBudget: true/);
});

test("identify logs name the vehicle and a cached hit restores scores", () => {
  const src = readFileSync(new URL("../src/lib/imagine/ensure-picks.ts", import.meta.url), "utf8");
  const fetchSrc = readFileSync(new URL("../src/lib/imagine/listing-photo-fetch.ts", import.meta.url), "utf8");
  assert.match(src, /vehicleId/);
  assert.match(src, /downloadReasons/);
  assert.match(src, /opts\.force/);
  assert.match(src, /stored!\.scores/);
  assert.match(fetchSrc, /referer/);
  assert.match(fetchSrc, /HTTP \$\{status\}/);
});

test("re-identify keeps an admin slot and refreshes the auto slots", () => {
  const adminFront = {
    key: "admin-front",
    url: "https://cdn.example/admin-front.jpg",
    confidence: 1,
    quality: 100,
    band: "accept",
    source: "admin",
  };
  const merged = keepAdminSlots(
    {
      fingerprint: "new-gallery",
      spoiler: "none",
      front: { key: "auto-front", url: "https://cdn.example/auto-front.jpg", confidence: 0.9, quality: 80, band: "accept", source: "auto" },
      rear: { key: "auto-rear", url: "https://cdn.example/auto-rear.jpg", confidence: 0.9, quality: 80, band: "accept", source: "auto" },
    },
    {
      fingerprint: "old-gallery",
      spoiler: "unclear",
      needs: "Needs Front 3/4 and Rear 3/4",
      front: adminFront,
    },
    new Set(["admin-front", "auto-front", "auto-rear"]),
  );
  assert.equal(merged.front?.url, adminFront.url);
  assert.equal(merged.front?.source, "admin");
  assert.equal(merged.rear?.url, "https://cdn.example/auto-rear.jpg");
  assert.equal(merged.pickRev, TILE_PICK_REV);
});

test("QC composites onto the studio and reports measured fill", () => {
  const qc = readFileSync(new URL("../src/lib/imagine/tile-qc.ts", import.meta.url), "utf8");
  const wing = readFileSync(new URL("../src/lib/imagine/tile-wing.ts", import.meta.url), "utf8");
  assert.match(qc, /qcThreeQuarterCompositeFallback/);
  assert.match(qc, /THREE_QUARTER_PIXEL_EDITS/);
  assert.doesNotMatch(qc, /autoFixDataUri/);
  assert.match(qc, /pixel\.fill\.toFixed\(3\)/);
  assert.match(wing, /lip, not a raised wing/);
  assert.match(qc, /copied lighting reference stripes/);
  assert.match(qc, /copied lighting reference car/);
  assert.match(qc, /looksLikeLightingReference/);
});

test("glass stays opaque and the matte drops a light fringe", () => {
  const side = 160;
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      const body = x >= 50 && x <= 110 && y >= 28 && y <= 132;
      const glass = x >= 62 && x <= 98 && y >= 58 && y <= 88;
      const fringe = !body && x >= 48 && x <= 112 && y >= 26 && y <= 134;
      if (glass) {
        data[i] = 36;
        data[i + 1] = 38;
        data[i + 2] = 40;
      } else if (body) {
        data[i] = 180;
        data[i + 1] = 20;
        data[i + 2] = 20;
      } else if (fringe) {
        data[i] = 228;
        data[i + 1] = 228;
        data[i + 2] = 226;
      } else {
        data[i] = 226;
        data[i + 1] = 226;
        data[i + 2] = 225;
      }
      data[i + 3] = 255;
    }
  }
  const src = { width: side, height: side, data };
  const alpha = matteCar(src);
  assert.ok(alpha);
  assert.ok(alpha[70 * side + 80] > 0.98);
  assert.ok(alpha[27 * side + 49] < 0.35);
  const placed = compositeStudioTile(src, renderStudioTemplate(160));
  assert.ok(placed);
  const right = placed.raster.data;
  const shadowX = 118;
  const shadowY = 120;
  const si = (shadowY * 160 + shadowX) * 4;
  assert.ok(right[si] < 220);
});

test("lighting-reference copy check separates the F430 from other cars", () => {
  const ref = decodeJpegBuffer(readFileSync(lightingReferencePath()));
  const other = decodeJpegBuffer(readFileSync(new URL("../public/vehicles/top-ferrari-458.jpg", import.meta.url)));
  assert.ok(ref);
  assert.ok(other);
  assert.ok(carMad(ref, ref) < 1);
  assert.ok(carMad(ref, other) > 30);
  const qc = readFileSync(new URL("../src/lib/imagine/tile-qc.ts", import.meta.url), "utf8");
  assert.match(qc, /sum \/ n < 30/);
  assert.match(qc, /f430\|scuderia/);
});

function paintBox(tile) {
  let minX = tile.width;
  let minY = tile.height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < tile.height; y++) {
    for (let x = 0; x < tile.width; x++) {
      const i = (y * tile.width + x) * 4;
      const c = Math.max(tile.data[i], tile.data[i + 1], tile.data[i + 2]) - Math.min(tile.data[i], tile.data[i + 1], tile.data[i + 2]);
      const lum = (tile.data[i] * 299 + tile.data[i + 1] * 587 + tile.data[i + 2] * 114) / 1000;
      if (c <= 18 && lum >= 70) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return { minX, minY, maxX, maxY };
}

function carMad(a, b) {
  const boxA = paintBox(a);
  const boxB = paintBox(b);
  const side = 32;
  let sum = 0;
  let n = 0;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const ax = Math.round(boxA.minX + ((x + 0.5) / side) * (boxA.maxX - boxA.minX));
      const ay = Math.round(boxA.minY + ((y + 0.5) / side) * (boxA.maxY - boxA.minY));
      const bx = Math.round(boxB.minX + ((x + 0.5) / side) * (boxB.maxX - boxB.minX));
      const by = Math.round(boxB.minY + ((y + 0.5) / side) * (boxB.maxY - boxB.minY));
      const ai = (ay * a.width + ax) * 4;
      const bi = (by * b.width + bx) * 4;
      sum += Math.abs(a.data[ai] - b.data[bi]) + Math.abs(a.data[ai + 1] - b.data[bi + 1]) + Math.abs(a.data[ai + 2] - b.data[bi + 2]);
      n += 3;
    }
  }
  return sum / n;
}

test("a measured pixel pass is not treated as a QC failure", () => {
  const reason = "pixel pass; fill 0.917; margin 0.086";
  assert.equal(qcReasonLooksPassed(reason), true);
  assert.equal(qcReasonLooksFailed(reason), false);
  assert.equal(agreeingQcStatus("pass", reason), "pass");
  assert.equal(qcReasonLooksFailed("cut off; fill 0.917"), true);
});

test("a factory lip is not an invented wing when vision is fooled and pixels see no stalks", () => {
  const tile = makeTestTile({
    side: 200,
    car: [180, 20, 20],
    box: { minX: 60, minY: 20, maxX: 140, maxY: 180 },
  });
  assert.equal(rearWingLikely(tile), false);
  const dataUri = encodeJpegDataUri(tile, 80);
  assert.ok(dataUri);
  assert.equal(inventedRearWing(dataUri, undefined, true, "lip"), null);
  assert.equal(
    inventedRearWing(dataUri, undefined, true, "none"),
    "invented rear wing; rear photo shows none",
  );
});

test("live re-render includes dealer-photo cars and skips a finished studio tile", () => {
  const scope = readFileSync(new URL("../src/lib/imagine/live-rerender-scope.ts", import.meta.url), "utf8");
  const job = readFileSync(new URL("../src/lib/imagine/live-rerender.ts", import.meta.url), "utf8");
  assert.match(scope, /isPhotographedStudioTile\(row\)/);
  assert.match(scope, /listingHasActualDealerPhotos/);
  assert.match(scope, /isShopperEligible/);
  assert.match(scope, /tileRerender === "fail"/);
  assert.match(scope, /HANDS_OFF_REQUEUE/);
  assert.match(scope, /cove too dark/);
  assert.match(scope, /Needs photos|needs front/);
  assert.match(job, /pickImagineBatch/);
  assert.match(job, /liveRerenderNeedsPhotos/);
  assert.match(job, /markRerenderFailed/);
  assert.match(job, /will retry/);
  assert.match(job, /fillBudget/);
  assert.match(job, /enqueueLiveRerenderAfterCrawl/);
  assert.match(job, /prefetchBatchGalleries/);
  assert.doesNotMatch(job, /isPhotographedStudioTile\(row\)\) return false/);
  const crawl = readFileSync(new URL("../src/lib/crawler/run.ts", import.meta.url), "utf8");
  assert.match(crawl, /enqueueLiveRerenderAfterCrawl/);
  const panel = readFileSync(new URL("../src/components/admin/renders-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /Render log/);
  assert.match(panel, /failed \(final\)/);
  assert.match(panel, /will retry/);
  assert.doesNotMatch(panel, /Flagged tiles/);
  assert.doesNotMatch(panel, /regenerate/);
});

test("live re-render defaults stay small and count known calls only", () => {
  const state = parseLiveRerenderState("");
  assert.equal(state.batchSize, 8);
  assert.equal(state.dailyCap, 2000);
  const lifted = parseLiveRerenderState(JSON.stringify({ batchSize: 5, dailyCap: 200, status: "running" }));
  assert.equal(lifted.batchSize, 8);
  assert.equal(lifted.dailyCap, 2000);
  const kept = parseLiveRerenderState(
    JSON.stringify({ batchSize: 3, dailyCap: 400, status: "running", throughputRev: "2" }),
  );
  assert.equal(kept.batchSize, 3);
  assert.equal(kept.dailyCap, 400);
  const capped = parseLiveRerenderState(JSON.stringify({ dailyCap: 9000, throughputRev: "2" }));
  assert.equal(capped.dailyCap, 3000);
  assert.equal(state.status, "idle");
  assert.equal(LIVE_RERENDER_CALLS.imaginePerAttempt, 1);
  assert.equal(LIVE_RERENDER_CALLS.visionQaPerAttempt, 1);
  assert.equal(LIVE_RERENDER_CALLS.maxAttempts, 2);
  assert.equal(LIVE_RERENDER_CALLS.identifyVisionIfUncached, 1);
});

test("renders cards show the review reason instead of only the confidence percent", () => {
  const panel = readFileSync(new URL("../src/components/admin/renders-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /reviewReason/);
  assert.match(panel, /needs review/);
  assert.doesNotMatch(panel, /Math\.round\(pick\.confidence \* 100\)/);
});
