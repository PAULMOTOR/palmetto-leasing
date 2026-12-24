import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import { parseSpecs } from "@/lib/leasing/types";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { studioTilePath } from "@/lib/leasing/thumb-url";

async function handle(request: Request) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }
  const url = new URL(request.url);
  let token = url.searchParams.get("token") || "";
  if (request.method === "POST") {
    try {
      const body = (await request.json()) as { token?: string };
      token = body.token || token;
    } catch {
      return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
    }
  }
  if (token !== "admin-ok") {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  await ensurePortalSchema();
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    year: number;
    make: string;
    model: string;
    trim: string;
    tile_rev: number | null;
    specs_json: string;
    dealer_name: string;
  }>`
    select v.id, v.year, v.make, v.model, v.trim, coalesce(v.tile_rev, 1) as tile_rev,
           v.specs_json, d.name as dealer_name
    from vehicles v
    join dealerships d on d.id = v.dealership_id
    where v.status = 'active' and d.active = true
      and v.thumbnail_url like 'data:image/%'
    order by v.updated_at desc
    limit 400
  `;
  const flagged = rows
    .map((r) => {
      const specs = parseSpecs(r.specs_json || "{}");
      return {
        id: r.id,
        title: vehicleDisplayTitle(r),
        dealerName: r.dealer_name,
        tileUrl: studioTilePath(r.id, Number(r.tile_rev) || 1),
        tileQc: specs.tileQc || "",
        tileQcReason: specs.tileQcReason || "",
        tileQcAction: specs.tileQcAction || "",
      };
    })
    .filter((r) => r.tileQc === "fail" || r.tileQcAction === "regenerate");
  return Response.json({ ok: true, flagged, count: flagged.length });
}

export const Route = createFileRoute("/api/admin/tile-qc")({
  server: {
    handlers: {
      GET: async ({ request }) => handle(request),
      POST: async ({ request }) => handle(request),
      OPTIONS: async ({ request }) => handle(request),
    },
  },
});
