import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const admin = readFileSync(new URL("../src/routes/admin.tsx", import.meta.url), "utf8");
const importDb = readFileSync(new URL("../src/lib/admin/dealer-import-db.ts", import.meta.url), "utf8");

test("admin header keeps inventory switch and add dealer, and drops the refresh button", () => {
  assert.match(admin, />\s*Inventory\s*</);
  assert.match(admin, />\s*Renders\s*</);
  assert.match(admin, /Add dealer/);
  assert.doesNotMatch(admin, />\s*Refresh\s*</);
  assert.match(admin, /Pool inventory now/);
  assert.match(admin, /About Pool inventory now/);
  assert.match(
    admin,
    /Pulls fresh listings from every dealer right away\. The site already does this on its own every 12 hours, so use it only when you can't wait\./,
  );
  assert.match(admin, /View site/);
  assert.match(admin, /Dealer onboarding/);
  assert.match(admin, /Preview 76/);
  assert.match(admin, /Import 76/);
  assert.match(admin, /Enable top N/);
  assert.match(admin, /aria-label="Top N by rank"/);
  assert.match(admin, /Image key missing: studio tiles can't render\./);
  assert.match(admin, /studio tiles ·/);
  assert.doesNotMatch(admin, /XAI_API_KEY detected/);
  assert.match(admin, /if \(token\) void refresh\(token\)/);
  assert.match(admin, /await refresh\(token\)/);
});

test("dealer import csv stays available to the admin client bundle", () => {
  assert.doesNotMatch(importDb, /node:fs/);
  assert.match(importDb, /onboard-76\.csv\?raw/);
});
