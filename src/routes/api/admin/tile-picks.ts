import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import { parsePhotos, parseSpecs } from "@/lib/leasing/types";
import { imageIdentityKey, normalizeGalleryUrls } from "@/lib/leasing/gallery";
import { mergeLiveGallery } from "@/lib/leasing/fetch-listing-gallery";
import { ensureTilePicks } from "@/lib/imagine/ensure-picks";
import { needsLabel, parseTilePicks, type SlotPick, type TilePicks } from "@/lib/imagine/photo-pick";

export const maxDuration = 60;

async function handle(request: Request) {
  if (request.method !== "POST") return Response.json({ ok: false, error: "POST only" }, { status: 405 });
  let body: {
    token?: string;
    vehicleId?: string;
    action?: string;
    slot?: string;
    photoUrl?: string;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  if (body.token !== "admin-ok") return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const vehicleId = String(body.vehicleId || "").trim();
  if (!vehicleId) return Response.json({ ok: false, error: "Missing vehicle" }, { status: 400 });

  await ensurePortalSchema();
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    slug: string;
    photo_urls: string;
    dealer_listing_url: string;
    specs_json: string;
    dealer_name: string;
  }>`
    select v.id, v.slug, v.photo_urls, v.dealer_listing_url, v.specs_json, d.name as dealer_name
    from vehicles v
    join dealerships d on d.id = v.dealership_id
    where v.id = ${vehicleId} and v.status = 'active' limit 1
  `;
  const row = rows[0];
  if (!row) return Response.json({ ok: false, error: "Vehicle not found" }, { status: 404 });

  const photos = normalizeGalleryUrls(
    await mergeLiveGallery(parsePhotos(row.photo_urls), row.dealer_listing_url, { limit: 24 }),
  ).slice(0, 24);
  const specs = parseSpecs(row.specs_json || "{}");
  const action = body.action || "classify";

  if (action === "classify") {
    const ensured = await ensureTilePicks({
      photos,
      stored: specs.tilePickJson,
      apiKey: process.env.XAI_API_KEY?.trim(),
      force: true,
      vehicle: {
        id: row.id,
        slug: row.slug,
        dealer: row.dealer_name,
        listingUrl: row.dealer_listing_url,
      },
    });
    await savePicks(sql, vehicleId, specs, ensured.picks);
    return Response.json({ ok: !ensured.error, picks: ensured.picks, gallery: photos, error: ensured.error });
  }

  const picks = parseTilePicks(specs.tilePickJson) || {
    fingerprint: "",
    spoiler: "unclear" as const,
  };
  const slot = body.slot === "rear" || body.slot === "seats" || body.slot === "front" ? body.slot : null;
  if (!slot) return Response.json({ ok: false, error: "Missing slot" }, { status: 400 });

  if (action === "confirm") {
    const current = picks[slot];
    if (!current) return Response.json({ ok: false, error: "No suggestion to confirm" }, { status: 400 });
    picks[slot] = { ...current, source: "confirmed", band: "accept" };
  } else if (action === "assign") {
    const url = String(body.photoUrl || "");
    if (!photos.includes(url) && !photos.some((p) => imageIdentityKey(p) === imageIdentityKey(url))) {
      return Response.json({ ok: false, error: "Photo is not in this gallery" }, { status: 400 });
    }
    const chosen = photos.find((p) => p === url || imageIdentityKey(p) === imageIdentityKey(url)) || url;
    const next: SlotPick = {
      key: imageIdentityKey(chosen),
      url: chosen,
      confidence: 1,
      quality: 100,
      band: "accept",
      source: "admin",
      spoiler: slot === "rear" ? picks.rear?.spoiler || picks.spoiler : undefined,
    };
    picks[slot] = next;
  } else {
    return Response.json({ ok: false, error: "Unknown action" }, { status: 400 });
  }
  picks.needs = needsLabel(picks.front, picks.rear);
  picks.spoiler = picks.rear?.spoiler || picks.spoiler || "unclear";
  await savePicks(sql, vehicleId, specs, picks);
  return Response.json({ ok: true, picks, gallery: photos });
}

async function savePicks(
  sql: Awaited<ReturnType<typeof getSql>>,
  id: string,
  specs: Record<string, string | undefined>,
  picks: TilePicks,
) {
  const next: Record<string, string | undefined> = {
    ...specs,
    tilePickJson: JSON.stringify(picks),
    tileNeeds: picks.needs || "",
  };
  if (!next.tileNeeds) delete next.tileNeeds;
  await sql`update vehicles set specs_json = ${JSON.stringify(next)}, updated_at = now() where id = ${id}`;
}

export const Route = createFileRoute("/api/admin/tile-picks")({
  server: {
    handlers: {
      POST: async ({ request }) => handle(request),
    },
  },
});
