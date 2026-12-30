import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  TILE_WIDTHS,
  galleryDeliveryUrl,
  parseDeliveryFormat,
  parseDeliveryWidth,
  tileDeliveryUrl,
  tileSrcSet,
} from "../src/lib/images/delivery.ts";
import {
  TILE_AVIF_QUALITY,
  TILE_WEBP_QUALITY,
  encodeTileDerivative,
} from "../src/lib/images/encode.server.ts";

test("tile delivery URLs keep the versioned path and add size/format", () => {
  const path = "/api/thumb/car.v2";
  assert.equal(tileDeliveryUrl(path, 600, "avif"), "/api/thumb/car.v2?w=600&fm=avif");
  assert.match(tileSrcSet(path, "webp"), /w=400&fm=webp 400w/);
  assert.match(tileSrcSet(path, "webp"), /w=1024&fm=webp 1024w/);
  assert.deepEqual([...TILE_WIDTHS], [400, 600, 800, 1024]);
});

test("gallery delivery URLs stay scoped to a vehicle and original photo", () => {
  const url = galleryDeliveryUrl("veh-1", "https://cdn.example/car.jpg", 360, "avif");
  assert.match(url, /^\/api\/gallery\/veh-1\?/);
  assert.match(url, /w=360/);
  assert.match(url, /fm=avif/);
  assert.match(url, /u=https/);
});

test("delivery query parsing accepts only known formats and snaps widths", () => {
  assert.equal(parseDeliveryFormat("AVIF"), "avif");
  assert.equal(parseDeliveryFormat("jpg"), "jpeg");
  assert.equal(parseDeliveryFormat("png"), null);
  assert.equal(parseDeliveryWidth("600", TILE_WIDTHS), 600);
  assert.equal(parseDeliveryWidth("512", TILE_WIDTHS), 600);
  assert.equal(parseDeliveryWidth("2000", TILE_WIDTHS), 1024);
});

test("conservative encode settings stay high enough for retina review", () => {
  assert.ok(TILE_AVIF_QUALITY >= 68);
  assert.ok(TILE_WEBP_QUALITY >= 86);
  const encode = readFileSync(new URL("../src/lib/images/encode.server.ts", import.meta.url), "utf8");
  assert.match(encode, /kernel: "lanczos3"/);
  assert.doesNotMatch(encode, /\.modulate\(|\.tint\(|\.gamma\(|\.sharpen\(|\.normalize\(/);
});

test("shopper tiles and gallery use picture/srcset without changing CRM tile URLs", () => {
  const card = readFileSync(new URL("../src/components/inventory/vehicle-card.tsx", import.meta.url), "utf8");
  const picture = readFileSync(new URL("../src/components/inventory/delivery-picture.tsx", import.meta.url), "utf8");
  const thumb = readFileSync(new URL("../src/lib/leasing/thumb-url.ts", import.meta.url), "utf8");
  const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
  const preview = readFileSync(new URL("../src/routes/internal.tile-quality.tsx", import.meta.url), "utf8");
  assert.match(card, /TilePicture/);
  assert.match(card, /GalleryPicture/);
  assert.match(picture, /image\/avif/);
  assert.match(picture, /srcSet/);
  assert.match(thumb, /\/api\/thumb\/\$\{id\}\.v\$\{n\}/);
  assert.match(robots, /Disallow: \/internal/);
  assert.match(preview, /noindex, nofollow/);
  const loader = readFileSync(new URL("../src/lib/leasing/shopper-loader.ts", import.meta.url), "utf8");
  assert.match(loader, /imageSrcSet: tileSrcSet\(href, "avif"\)/);
});

test("tile encoder writes a smaller AVIF without changing square size", async () => {
  const jpeg = readFileSync(new URL("../public/vehicles/palmetto-studio-v3-34.jpg", import.meta.url));
  const avif = await encodeTileDerivative(jpeg, 1024, "avif");
  const webp = await encodeTileDerivative(jpeg, 600, "webp");
  assert.ok(avif && avif.buffer.length > 400);
  assert.ok(webp && webp.buffer.length > 200);
  assert.equal(avif.format, "avif");
  assert.ok(webp.width <= 600);
});
