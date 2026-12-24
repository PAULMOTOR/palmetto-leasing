import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import { parsePhotos, parseSpecs } from "@/lib/leasing/types";
import { listingPhotosInDealerOrder } from "@/lib/leasing/gallery";
import { mergeLiveGallery } from "@/lib/leasing/fetch-listing-gallery";
import { generateThreeQuarterPreview } from "@/lib/imagine/generate-thumb";
import { THREE_QUARTER_PROMPT_REV } from "@/lib/imagine/thumb-prompt";

export const maxDuration = 120;

type Preview34 = {
  rev: string;
  image: string;
  qc: string;
  reason: string;
  updatedAt: string;
};

function parsePreview(raw: string | undefined): Preview34 | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Preview34;
    if (!parsed?.image?.startsWith("data:image/")) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function handle(request: Request) {
  const url = new URL(request.url);
  if (request.method === "GET") {
    const token = url.searchParams.get("token") || "";
    const id = (url.searchParams.get("id") || "").trim();
    if (token !== "admin-ok") return new Response("Unauthorized", { status: 401 });
    if (!id) return new Response("Missing vehicle", { status: 400 });
    const sql = await getSql();
    const rows = await sql<{ specs_json: string }>`
      select specs_json from vehicles where id = ${id} and status = 'active' limit 1
    `;
    const preview = parsePreview(parseSpecs(rows[0]?.specs_json || "{}").preview34);
    if (!preview) return new Response(null, { status: 404 });
    const comma = preview.image.indexOf(",");
    const buf = Buffer.from(preview.image.slice(comma + 1), "base64");
    return new Response(buf, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (request.method !== "POST") return Response.json({ ok: false, error: "POST only" }, { status: 405 });
  let body: { token?: string; vehicleId?: string; action?: string } = {};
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
    year: number;
    make: string;
    model: string;
    trim: string;
    exterior_color: string;
    interior_color: string;
    body_style: string;
    photo_urls: string;
    dealer_listing_url: string;
    specs_json: string;
    dealer_name: string;
    thumbnail_url: string;
  }>`
    select v.id, v.slug, v.year, v.make, v.model, v.trim, v.exterior_color, v.interior_color, v.body_style,
           v.photo_urls, v.dealer_listing_url, v.specs_json, v.thumbnail_url, d.name as dealer_name
    from vehicles v
    join dealerships d on d.id = v.dealership_id
    where v.id = ${vehicleId} and v.status = 'active'
    limit 1
  `;
  const row = rows[0];
  if (!row) return Response.json({ ok: false, error: "Vehicle not found" }, { status: 404 });
  const specs = parseSpecs(row.specs_json || "{}");

  if (body.action === "clear") {
    delete specs.preview34;
    await sql`update vehicles set specs_json = ${JSON.stringify(specs)}, updated_at = now() where id = ${vehicleId}`;
    return Response.json({ ok: true, cleared: true });
  }

  const photos = listingPhotosInDealerOrder(
    await mergeLiveGallery(parsePhotos(row.photo_urls), row.dealer_listing_url, { limit: 24 }),
    24,
  );
  const rendered = await generateThreeQuarterPreview({
    car: {
      year: Number(row.year),
      make: row.make,
      model: row.model,
      trim: row.trim,
      exteriorColor: row.exterior_color,
      interiorColor: row.interior_color,
      bodyStyle: row.body_style,
    },
    referencePhotoUrls: photos,
    storedPicks: specs.tilePickJson,
    vehicle: { id: row.id, slug: row.slug, dealer: row.dealer_name, listingUrl: row.dealer_listing_url },
  });

  if (rendered.url?.startsWith("data:image/")) {
    const preview: Preview34 = {
      rev: THREE_QUARTER_PROMPT_REV,
      image: rendered.url,
      qc: rendered.tileQc || (rendered.ok ? "pass" : "fail"),
      reason: (rendered.tileQcReason || rendered.qa || rendered.error || "").slice(0, 180),
      updatedAt: new Date().toISOString(),
    };
    specs.preview34 = JSON.stringify(preview);
    if (rendered.picks) specs.tilePickJson = JSON.stringify(rendered.picks);
    await sql`update vehicles set specs_json = ${JSON.stringify(specs)}, updated_at = now() where id = ${vehicleId}`;
  }

  return Response.json({
    ok: rendered.ok,
    error: rendered.error,
    previewQc: rendered.tileQc || (rendered.ok ? "pass" : "fail"),
    previewReason: rendered.tileQcReason || rendered.qa || rendered.error || "",
    liveTileUnchanged: true,
  });
}

export const Route = createFileRoute("/api/admin/preview-34")({
  server: {
    handlers: {
      GET: async ({ request }) => handle(request),
      POST: async ({ request }) => handle(request),
    },
  },
});
