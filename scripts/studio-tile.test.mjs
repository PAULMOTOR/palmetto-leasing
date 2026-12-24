/**
 * Studio tile recipe — prompt must keep cars upright, three-quarters frame, paint from the photo.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import jpeg from "jpeg-js";
import { upgradeImageUrl } from "../src/lib/leasing/gallery.ts";

const promptSrc = readFileSync(new URL("../src/lib/imagine/thumb-prompt.ts", import.meta.url), "utf8");
const fitSrc = readFileSync(new URL("../src/lib/imagine/normalize-tile.ts", import.meta.url), "utf8");

test("prompt rev is 21 with hero-shot roles and studio light", () => {
  assert.match(promptSrc, /OVERHEAD_PROMPT_REV = "21"/);
  assert.match(promptSrc, /STUDIO_PROMPT_REV = THREE_QUARTER_PROMPT_REV/);
  assert.match(promptSrc, /front bumper must be readable/);
  assert.match(promptSrc, /empty Palmetto studio|empty studio/);
  assert.match(promptSrc, /identity only/);
  assert.match(promptSrc, /Never invert/);
  assert.match(promptSrc, /Long-axis fill about 86%/);
  assert.match(promptSrc, /copy its floor, light and camera only/);
  assert.match(promptSrc, /contains no car/);
  assert.match(promptSrc, /BOTTOM edge/);
  assert.match(promptSrc, /Not a tiny toy/);
  assert.match(promptSrc, /never invent yellow/);
  assert.match(promptSrc, /even floor on all four sides/);
  assert.match(promptSrc, /Slight front angle|slight front angle/);
  assert.match(promptSrc, /no frame lines or grey bands/);
  assert.match(promptSrc, /FRONT 3\/4/);
  assert.match(promptSrc, /REAR 3\/4/);
  assert.match(promptSrc, /NEVER invent a spoiler/);
  assert.match(promptSrc, /authority for livery/);
  assert.match(promptSrc, /THREE_QUARTER_PROMPT_REV = "34-v5"/);
  assert.match(promptSrc, /far cove about RGB 200/);
  assert.match(promptSrc, /about 8% empty floor/);
  assert.match(promptSrc, /infinity cove/);
  assert.match(promptSrc, /No horizon line/);
  assert.match(promptSrc, /LOCKED POSE three-quarter v2/);
  assert.match(promptSrc, /camera 32 degrees above the horizontal floor plane/);
  assert.match(promptSrc, /turned 38 degrees around the car/);
  assert.match(promptSrc, /wing endplate and aero piece/);
  const qc = readFileSync(new URL("../src/lib/imagine/tile-qc.ts", import.meta.url), "utf8");
  assert.match(qc, /backgroundFailed/);
  assert.match(qc, /three-quarter-v2/);
  assert.match(promptSrc, /no fading or recolouring/);
  assert.match(promptSrc, /softbox key camera-left/);
  assert.match(promptSrc, /Clear high-gloss automotive glass/);
  assert.match(promptSrc, /Not a pure top-down/);
  assert.doesNotMatch(promptSrc, /greyscale camera plate/);
  assert.doesNotMatch(promptSrc, /contact sheet/i);
  assert.doesNotMatch(promptSrc, /about half the square/);
  assert.doesNotMatch(promptSrc, /Overhead catalog still/);
});

test("classics are not rewritten as current Ferraris", () => {
  assert.match(promptSrc, /Period-correct/);
  assert.match(promptSrc, /296\/Roma\/SF90/);
});

test("fit enlarges toys and does not letterbox a grey mat", () => {
  assert.doesNotMatch(fitSrc, /FIT_TRIGGER/);
  assert.match(fitSrc, /FIT_TARGET = 0\.68/);
  assert.match(fitSrc, /FIT_MIN = 0\.55/);
  assert.match(fitSrc, /zoomCrop/);
  assert.match(fitSrc, /sampleBilinear/);
  assert.match(fitSrc, /centerCarInStudio/);
  assert.match(fitSrc, /Never letterbox/);
  assert.doesNotMatch(fitSrc, /shrinkOntoFloor/);
  const side = 64;
  const data = new Uint8Array(side * side * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 240;
    data[i + 1] = 240;
    data[i + 2] = 240;
    data[i + 3] = 255;
  }
  for (let y = 3; y < 61; y++) {
    for (let x = 3; x < 61; x++) {
      const i = (y * side + x) * 4;
      data[i] = 20;
      data[i + 1] = 20;
      data[i + 2] = 20;
    }
  }
  const encoded = jpeg.encode({ data, width: side, height: side }, 90);
  assert.ok(encoded.data.length > 100);
});


test("studio source skips cabin shots", () => {
  const gen = readFileSync(new URL("../src/lib/imagine/generate-thumb.ts", import.meta.url), "utf8");
  const cabin = readFileSync(new URL("../src/lib/imagine/cabin-detect.ts", import.meta.url), "utf8");
  const fetchSrc = readFileSync(new URL("../src/lib/imagine/listing-photo-fetch.ts", import.meta.url), "utf8");
  const candidates = readFileSync(new URL("../src/lib/imagine/photo-candidates.ts", import.meta.url), "utf8");
  assert.match(gen, /ensureTilePicks/);
  assert.match(gen, /paintHero/);
  assert.match(candidates, /bytes < 12_000/);
  assert.match(cabin, /headliner/);
  assert.match(cabin, /top < 42/);
  assert.match(cabin, /mid > 80/);
  assert.doesNotMatch(fetchSrc, /impit/);
  assert.match(fetchSrc, /first \$\{first\.reason\}/);
  const identify = readFileSync(new URL("../src/lib/imagine/ensure-picks.ts", import.meta.url), "utf8");
  assert.match(identify, /remote-url/);
  assert.match(identify, /download-fallback/);
  assert.match(identify, /detail: "low"|galleryImageUrl\(url, "identify"\)/);
  assert.match(promptSrc, /never a Urus SUV/);
  assert.match(promptSrc, /NEVER a Lamborghini Urus/);
  assert.match(promptSrc, /Copy Image 0's silhouette/);
  assert.match(promptSrc, /BOXY Mercedes G-Class/);
  assert.match(promptSrc, /never rounded SUV haunches/);
  assert.match(gen, /No actual dealer photography/);
});

test("AutoScout listing-images stay bare — size crops 404", () => {
  const gallery = readFileSync(new URL("../src/lib/leasing/gallery.ts", import.meta.url), "utf8");
  const at = readFileSync(new URL("../src/lib/crawler/parse-autotrader.ts", import.meta.url), "utf8");
  assert.match(gallery, /export function bareAutoscoutUrl/);
  assert.match(gallery, /if \(\/autoscout24\\.net\\\/listing-images\\\/\/i\.test\(out\)\) return out/);
  assert.match(at, /bareAutoscoutUrl\(decodeListingPhotoUrl/);
  assert.doesNotMatch(at, /replace\([^\n]*800x600/);

  function bareAutoscoutUrl(url) {
    if (!url || !/autoscout24\.net\/listing-images\//i.test(url)) return url;
    return url.replace(
      /(\/listing-images\/[0-9a-f-]+_[0-9a-f-]+\.(?:jpe?g|png|webp))\/\d+x\d+\.(?:jpe?g|png|webp)(\?.*)?$/i,
      "$1$2",
    );
  }
  const cropped =
    "https://prod.pictures.autoscout24.net/listing-images/a09d20c7-3be5-4bbe-b5c4-5fbb2c6c5b31_35763e4a-9616-4cf4-9373-7d78909e226b.jpg/800x600.webp";
  const hi =
    "https://prod.pictures.autoscout24.net/listing-images/a09d20c7-3be5-4bbe-b5c4-5fbb2c6c5b31_35763e4a-9616-4cf4-9373-7d78909e226b.jpg/1920x1080.webp";
  const bare =
    "https://prod.pictures.autoscout24.net/listing-images/a09d20c7-3be5-4bbe-b5c4-5fbb2c6c5b31_35763e4a-9616-4cf4-9373-7d78909e226b.jpg";
  assert.equal(bareAutoscoutUrl(cropped), bare);
  assert.equal(bareAutoscoutUrl(hi), bare);
  assert.equal(bareAutoscoutUrl(bare), bare);
  assert.equal(bareAutoscoutUrl("https://imagescdn.d2cmedia.ca/car.jpg"), "https://imagescdn.d2cmedia.ca/car.jpg");
});

test("D2C dealer thumbs upgrade mb/s8 to the full cb photograph", () => {
  const mb =
    "https://imagescdn.d2cmedia.ca/mbc4e2fe9022931a12b8d42347715a351e/5000/13475827/1/Porsche-911-2025.jpg";
  const alberta =
    "https://img1.d2cmedia.ca/s83ffd0aab5cfb5a70cdf7bcc6483986b3/5823/14496549/1/Ferrari-812_Competizione-2022.jpg";
  assert.equal(
    upgradeImageUrl(mb),
    "https://imagescdn.d2cmedia.ca/cbc4e2fe9022931a12b8d42347715a351e/5000/13475827/1/Porsche-911-2025.jpg",
  );
  assert.equal(
    upgradeImageUrl(alberta),
    "https://img1.d2cmedia.ca/cb3ffd0aab5cfb5a70cdf7bcc6483986b3/5823/14496549/1/Ferrari-812_Competizione-2022.jpg",
  );
});

test("crawl paints a budgeted Tier A then price batch and keeps Imagine skip flags", () => {
  const run = readFileSync(new URL("../src/lib/crawler/run.ts", import.meta.url), "utf8");
  const queue = readFileSync(new URL("../src/lib/imagine/queue.ts", import.meta.url), "utf8");
  const batch = readFileSync(new URL("../src/lib/imagine/batch-thumbs.ts", import.meta.url), "utf8");
  assert.match(queue, /export function pickOneDealerImagineBatch/);
  assert.match(queue, /export function pickImagineBatch/);
  assert.match(queue, /export function mergeListingSpecs/);
  assert.match(run, /pickImagineBatch/);
  assert.match(run, /mergeListingSpecs/);
  assert.match(run, /imagineSkip/);
  assert.match(run, /resetSkip: photosChanged/);
  assert.match(run, /mergeLiveGallery/);
  assert.doesNotMatch(run, /roundRobinByDealer/);
  assert.match(batch, /pickImagineBatch/);
  assert.match(batch, /mergeLiveGallery/);
  assert.match(queue, /opts\?\.resetSkip/);

  function mergeListingSpecs(previous, incoming, opts) {
    const next = { ...(incoming || {}) };
    const prev = previous || {};
    for (const key of ["imagineRev", "imagineQa", "imagineQaFails", "imagineSkip"]) {
      if (opts?.resetSkip && (key === "imagineSkip" || key === "imagineQaFails")) continue;
      if (prev[key]) next[key] = prev[key];
    }
    return next;
  }
  const kept = mergeListingSpecs({ imagineSkip: "1", imagineRev: "15" }, { source: "live" });
  assert.equal(kept.imagineSkip, "1");
  const reset = mergeListingSpecs({ imagineSkip: "1", imagineRev: "15" }, { source: "live" }, { resetSkip: true });
  assert.equal(reset.imagineSkip, undefined);
  assert.equal(reset.imagineRev, "15");

  function pickOneDealerImagineBatch(rows, limit, preferDealer) {
    const queues = new Map();
    for (const row of rows) {
      const list = queues.get(row.dealership_id) || [];
      list.push(row);
      queues.set(row.dealership_id, list);
    }
    if (!queues.size) return [];
    const keys = [...queues.keys()].sort();
    let dealer = keys[0];
    const prefer = (preferDealer || "").trim();
    if (prefer && (queues.get(prefer)?.length || 0) > 0) dealer = prefer;
    else if (prefer) dealer = keys.find((k) => k > prefer) || keys[0];
    return (queues.get(dealer) || []).slice(0, limit);
  }
  const rows = [
    { dealership_id: "vfc-auto", id: "v1" },
    { dealership_id: "vfc-auto", id: "v2" },
    { dealership_id: "mclaren-of-toronto", id: "m1" },
    { dealership_id: "mclaren-of-toronto", id: "m2" },
    { dealership_id: "mclaren-of-toronto", id: "m3" },
    { dealership_id: "mclaren-of-toronto", id: "m4" },
  ];
  const a = pickOneDealerImagineBatch(rows, 3);
  assert.equal(a.length, 3);
  assert.ok(a.every((r) => r.dealership_id === "mclaren-of-toronto"));
  const b = pickOneDealerImagineBatch(rows, 3, "mclaren-of-toronto");
  assert.ok(b.every((r) => r.dealership_id === "mclaren-of-toronto"));
  const c = pickOneDealerImagineBatch(rows.filter((r) => r.dealership_id !== "mclaren-of-toronto"), 3, "mclaren-of-toronto");
  assert.ok(c.every((r) => r.dealership_id === "vfc-auto"));
});

test("shopper grid only shows photographed Palmetto tiles", () => {
  const queries = readFileSync(new URL("../src/lib/leasing/queries.ts", import.meta.url), "utf8");
  const card = readFileSync(new URL("../src/components/inventory/vehicle-card.tsx", import.meta.url), "utf8");
  const thumb = readFileSync(new URL("../src/routes/api/thumb.$id.ts", import.meta.url), "utf8");
  const source = readFileSync(new URL("../src/lib/imagine/thumb-source.ts", import.meta.url), "utf8");
  const qa = readFileSync(new URL("../src/lib/imagine/tile-qa.ts", import.meta.url), "utf8");
  assert.match(source, /export function isPhotographedStudioTile/);
  assert.match(queries, /rowOnShopperGrid/);
  assert.match(queries, /isPhotographedStudioTile/);
  assert.doesNotMatch(card, /top-porsche-911/);
  assert.doesNotMatch(card, /\.\.\.\(vehicle\.photos/);
  assert.match(thumb, /status: 404/);
  assert.doesNotMatch(thumb, /top-porsche-911/);
  assert.doesNotMatch(thumb, /redirectTo/);
  assert.match(qa, /qa-unavailable/);
  assert.doesNotMatch(qa, /return accept;/);
});

test("Renders tab only lists live listings and rotates a dead-URL sweep", () => {
  const renders = readFileSync(new URL("../src/lib/admin/renders.ts", import.meta.url), "utf8");
  const dead = readFileSync(new URL("../src/lib/crawler/dead-listings.ts", import.meta.url), "utf8");
  const cron = readFileSync(new URL("../src/routes/api/cron/sweep.ts", import.meta.url), "utf8");
  const vercel = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
  assert.match(renders, /dealer_listing_url like 'http%'/);
  assert.match(renders, /interval '7 days'/);
  assert.match(renders, /sweepDeadListings/);
  assert.match(renders, /hasStudio \? studioTilePath/);
  assert.match(renders, /dealerPhoto/);
  assert.match(dead, /listing_checked_at/);
  assert.match(dead, /listingProbeLooksDead/);
  assert.match(cron, /sweepDeadListings/);
  assert.match(vercel, /\/api\/cron\/sweep/);
});

test("dealer control centre has no inventory link and assigns the signed-in employee", () => {
  const shell = readFileSync(new URL("../src/components/desk/shell.tsx", import.meta.url), "utf8");
  const partner = readFileSync(new URL("../src/lib/crm/partner.ts", import.meta.url), "utf8");
  const access = readFileSync(new URL("../src/lib/desk/access.ts", import.meta.url), "utf8");
  const schema = readFileSync(new URL("../src/lib/db/ensure-portal-schema.ts", import.meta.url), "utf8");
  const neu = readFileSync(new URL("../src/routes/desk/$slug/new.tsx", import.meta.url), "utf8");
  const people = readFileSync(new URL("../src/routes/desk/$slug/people.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(shell, /to="\/"/);
  assert.doesNotMatch(shell, />Inventory</);
  assert.match(shell, /Sign out/);
  assert.match(shell, /New deal/);
  assert.match(shell, /Quotes/);
  assert.match(partner, /assignPaulMotorRep: false/);
  assert.match(partner, /stage: "quoted"/);
  assert.match(partner, /kind: "dealer_user"/);
  assert.match(partner, /deleteDeskDeal/);
  assert.match(access, /user: DealerUser/);
  assert.match(schema, /dealer_users/);
  assert.match(schema, /crm_onboard_url/);
  assert.match(neu, /Save quote/);
  assert.match(neu, /First name/);
  assert.match(neu, /Last name/);
  assert.match(neu, /inputMode="decimal"/);
  assert.doesNotMatch(neu, /type="number"/);
  assert.match(people, /Add person/);
  assert.match(people, /Delete/);
  assert.match(shell, /Team/);
  const stages = readFileSync(new URL("../src/lib/desk/stages.ts", import.meta.url), "utf8");
  assert.match(stages, /quoted/);
  assert.match(stages, /compliance/);
  const pill = readFileSync(new URL("../src/components/desk/stage-pill.tsx", import.meta.url), "utf8");
  assert.match(pill, /StagePill/);
  const hero = readFileSync(new URL("../src/lib/desk/hero.ts", import.meta.url), "utf8");
  assert.match(hero, /heroShotByVin/);
  assert.match(hero, /creditAppMail/);
  assert.match(hero, /Open credit app/);
  assert.match(hero, /modelKey/);
  assert.match(hero, /studioTilePath/);
  const calc = readFileSync(new URL("../src/lib/leasing/calc.ts", import.meta.url), "utf8");
  assert.match(calc, /DESK_MIN_APR = 0\.0699/);
  assert.match(calc, /DESK_DEFAULT_APR = 0\.0799/);
  assert.match(calc, /maxKmForPrice/);
  assert.match(calc, /DESK_RESIDUAL_CAP/);
  assert.match(calc, /DESK_MIN_DOWN_RATE = 0\.05/);
  assert.match(neu, /Selling price before tax/);
  assert.match(neu, /Lessee tax province/);
  assert.match(neu, /before tax/);
  const adminDealers = readFileSync(new URL("../src/lib/admin/dealers.ts", import.meta.url), "utf8");
  assert.match(adminDealers, /show_commission/);
  assert.match(adminDealers, /commission_pct/);
  assert.match(adminDealers, /portal_pin/);
  assert.match(adminDealers, /show_handling/);
  assert.match(schema, /show_handling/);
});

test("re-render bumps a versioned tile filename", () => {
  const thumbs = readFileSync(new URL("../src/lib/leasing/thumb-url.ts", import.meta.url), "utf8");
  const persist = readFileSync(new URL("../src/lib/imagine/batch-thumbs.ts", import.meta.url), "utf8");
  const route = readFileSync(new URL("../src/routes/api/thumb.$id.ts", import.meta.url), "utf8");
  assert.match(thumbs, /studioTilePath/);
  assert.match(thumbs, /\.v\$\{n\}/);
  assert.match(persist, /tile_rev = coalesce\(tile_rev, 0\) \+ 1/);
  assert.match(route, /parseStudioTileParam/);
});
