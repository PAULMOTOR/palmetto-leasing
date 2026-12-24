#!/usr/bin/env node
/**
 * Read-only tile QC dry run.
 * Scores current studio tiles and writes a report plus auto-fix previews.
 * Never writes the database and never calls Imagine.
 *
 * Sources, in order:
 *   1. DATABASE_URL studio tiles
 *   2. Public palmettoleasing.com shopper tiles
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  autoFixDataUri,
  decodeJpegBuffer,
  encodeJpegDataUri,
  scoreTileRaster,
} from "../src/lib/imagine/tile-pixels.ts";


const outDir = process.argv[2] || "/opt/cursor/artifacts/tile-qc-dry-run";
const origin = (process.env.PUBLIC_SITE_URL || "https://www.palmettoleasing.com").replace(/\/$/, "");

function classify(score) {
  if (!score) return "regenerate";
  if (score.cutoff || score.action === "regenerate") return "regenerate";
  if (score.action === "autofix") return "auto-fixable";
  return "pass";
}

async function loadFromDb() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  const pg = await import("pg");
  const pool = new pg.default.Pool({ connectionString: url, max: 1 });
  try {
    const res = await pool.query(
      `select id, year, make, model, thumbnail_url
       from vehicles
       where status = 'active' and thumbnail_url like 'data:image/%'`,
    );
    return res.rows.map((r) => ({
      id: r.id,
      title: `${r.year} ${r.make} ${r.model}`,
      dataUri: r.thumbnail_url,
    }));
  } finally {
    await pool.end();
  }
}

async function loadFromLiveSite() {
  const sitemap = await fetch(`${origin}/sitemap.xml`).then((r) => r.text());
  const slugs = [...sitemap.matchAll(/\/vehicle\/([^<]+)/g)].map((m) => m[1]);
  const tiles = [];
  for (const slug of slugs) {
    const html = await fetch(`${origin}/vehicle/${slug}`).then((r) => r.text());
    const m = html.match(/\/api\/thumb\/[^"'\\\s]+/);
    if (!m) continue;
    const path = m[0];
    const res = await fetch(`${origin}${path}`);
    if (!res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    tiles.push({
      id: path,
      title: slug,
      dataUri: `data:image/jpeg;base64,${buf.toString("base64")}`,
      bytes: buf,
    });
  }
  return tiles;
}

function previewPair(beforeUri, afterUri, destBase) {
  return Promise.all([
    writeFile(`${destBase}-before.jpg`, Buffer.from(beforeUri.split(",")[1], "base64")),
    afterUri
      ? writeFile(`${destBase}-after.jpg`, Buffer.from(afterUri.split(",")[1], "base64"))
      : Promise.resolve(),
  ]);
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const dbTiles = await loadFromDb().catch((err) => {
    console.error("[dry-run] DATABASE_URL read failed:", err.message);
    return null;
  });
  const tiles = dbTiles?.length ? dbTiles : await loadFromLiveSite();
  const source = dbTiles?.length ? "database" : "live-site";

  const rows = [];
  const counts = { pass: 0, "auto-fixable": 0, rotate: 0, regenerate: 0 };
  let previews = 0;

  for (const tile of tiles) {
    const buf = tile.bytes || Buffer.from(tile.dataUri.split(",")[1] || "", "base64");
    const raster = decodeJpegBuffer(buf);
    const score = raster ? scoreTileRaster(raster) : null;
    const verdict = classify(score);
    counts[verdict] += 1;
    const row = {
      id: tile.id,
      title: tile.title,
      verdict,
      fill: score ? Number(score.fill.toFixed(3)) : null,
      minMargin: score ? Number(score.minMargin.toFixed(3)) : null,
      centroidOffset: score
        ? {
            x: Number(score.centroidOffset.x.toFixed(3)),
            y: Number(score.centroidOffset.y.toFixed(3)),
          }
        : null,
      cutoff: score?.cutoff ?? true,
      reasons: score?.reasons || ["unreadable"],
      orientation: "not-scanned",
    };
    rows.push(row);

    if (verdict === "auto-fixable" && previews < 4 && raster) {
      const before = encodeJpegDataUri(raster, 86);
      const after = before ? autoFixDataUri(before) : null;
      if (before) {
        const safe = String(tile.title).replace(/[^a-z0-9]+/gi, "-").slice(0, 48);
        await previewPair(before, after, join(outDir, `${previews + 1}-${safe}`));
        previews += 1;
      }
    }
  }

  const report = {
    source,
    readOnly: true,
    vision: "skipped — dry run is pixel-only; nose and camera angle need the one new-tile vision check",
    counts,
    total: rows.length,
    tiles: rows,
  };
  await writeFile(join(outDir, "report.json"), JSON.stringify(report, null, 2));
  const summary = [
    `Tile QC dry run (${source}, read-only)`,
    `Total ${rows.length}`,
    `pass ${counts.pass}`,
    `auto-fixable ${counts["auto-fixable"]}`,
    `rotate ${counts.rotate} (orientation not scanned in dry run)`,
    `regenerate ${counts.regenerate}`,
    "",
    ...rows.map(
      (r) =>
        `${r.verdict.padEnd(13)} fill=${r.fill ?? "-"} margin=${r.minMargin ?? "-"} ${r.title} ${r.reasons.join(",")}`,
    ),
  ].join("\n");
  await writeFile(join(outDir, "summary.txt"), summary);
  console.log(summary);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
