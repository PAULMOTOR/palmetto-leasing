#!/usr/bin/env node
/**
 * One-car manual compare: CRM recipe vs current Palmetto recipe.
 * Needs XAI_API_KEY. Does not write production tiles.
 *
 *   XAI_API_KEY=... node --experimental-strip-types scripts/tile-crm-compare.mjs \
 *     --front front.jpg --rear rear.jpg --seats seats.jpg --out /tmp/compare
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const key = process.env.XAI_API_KEY?.trim();
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : "";
};
const outDir = flag("--out") || "/opt/cursor/artifacts/tile-live/crm-compare";
await mkdir(outDir, { recursive: true });

if (!key) {
  console.log(JSON.stringify({
    ok: false,
    error: "XAI_API_KEY is not set, so the CRM and Palmetto Imagine calls were not run.",
    manual: "Pass --front, --rear, and optional --seats JPEG paths after setting XAI_API_KEY.",
  }, null, 2));
  process.exit(0);
}

async function dataUri(path) {
  const buf = await readFile(path);
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

const front = await dataUri(flag("--front"));
const rear = await dataUri(flag("--rear"));
const seatsPath = flag("--seats");
const seats = seatsPath ? await dataUri(seatsPath) : "";

const crmPrompt =
  "IDENTITY LOCK (read first): There is NO template car in these images. Images 0–2 are the listed car only. " +
  "CAMERA (mandatory): Elevated FRONT-TOP. The FRONT FACE of the car must fill much of the BOTTOM third. " +
  "FORBIDDEN — drone / satellite / nadir / plan view. CANVAS: pure #FFFFFF. SCALE: whole car ~70% of frame height.";

async function edit(model, prompt, images, extra = {}) {
  const res = await fetch("https://api.x.ai/v1/images/edits", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt,
      aspect_ratio: "1:1",
      response_format: "b64_json",
      images: images.map((url) => ({ url, type: "image_url" })),
      ...extra,
    }),
  });
  const json = await res.json();
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64) throw new Error(json?.error?.message || `HTTP ${res.status}`);
  return Buffer.from(b64, "base64");
}

const crmImages = seats ? [front, rear, seats] : [front, rear];
const crm = await edit("grok-imagine-image-2.0", crmPrompt, crmImages, {
  resolution: "2k",
  quality: "medium",
});
await writeFile(join(outDir, "crm.jpg"), crm);
console.log(JSON.stringify({ ok: true, wrote: join(outDir, "crm.jpg"), note: "Palmetto path is the admin Re-render button; this script only runs the CRM call." }, null, 2));
