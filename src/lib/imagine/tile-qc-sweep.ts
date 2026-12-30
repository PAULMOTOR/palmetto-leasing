/**
 * Sweep QC for new or changed studio tiles only.
 * Legacy tiles with no tileQc stamp are left untouched.
 */
import { getSql } from "@/lib/db";
import { parseSpecs } from "@/lib/leasing/types";
import { TILE_QC } from "./tile-qc-config";
import { qcNewStudioTile, stampTileQc } from "./tile-qc";
import { isStudioThumbUrl } from "./persist-image";

export async function sweepNewTileQc(opts?: { limit?: number }): Promise<{
  checked: number;
  passed: number;
  fixed: number;
  failed: number;
  skipped: number;
}> {
  const limit = Math.min(Math.max(opts?.limit ?? TILE_QC.sweepBatch, 1), 8);
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    year: number;
    make: string;
    model: string;
    trim: string;
    exterior_color: string;
    interior_color: string;
    body_style: string;
    thumbnail_url: string;
    tile_rev: number | null;
    specs_json: string;
  }>`
    select id, year, make, model, trim, exterior_color, interior_color, body_style,
           thumbnail_url, coalesce(tile_rev, 1) as tile_rev, specs_json
    from vehicles
    where status = 'active'
      and thumbnail_url like 'data:image/%'
    order by updated_at desc
    limit 200
  `;

  const pending = rows.filter((r) => {
    if (!isStudioThumbUrl(r.thumbnail_url)) return false;
    const specs = parseSpecs(r.specs_json || "{}");
    // Only tiles the new pipeline marked pending, or a checked rev that no longer matches.
    if (specs.tileQcPending === "1" || specs.tileQc === "pending") return true;
    if (!specs.tileQc) return false;
    const checked = Number(specs.tileQcRev || 0);
    const rev = Math.max(1, Number(r.tile_rev) || 1);
    return checked > 0 && checked !== rev;
  }).slice(0, limit);

  let passed = 0;
  let fixed = 0;
  let failed = 0;
  const apiKey = process.env.XAI_API_KEY?.trim();

  for (const r of pending) {
    const verdict = await qcNewStudioTile({
      dataUri: r.thumbnail_url,
      car: {
        year: Number(r.year),
        make: r.make,
        model: r.model,
        trim: r.trim,
        exteriorColor: r.exterior_color,
        interiorColor: r.interior_color,
        bodyStyle: r.body_style,
      },
      apiKey,
      skipVision: !apiKey,
    });
    const specs = stampTileQc(parseSpecs(r.specs_json || "{}"), verdict, Number(r.tile_rev) || 1);
    if (verdict.ok || verdict.status === "pending") {
      const changed = verdict.dataUri !== r.thumbnail_url;
      await sql`
        update vehicles
        set thumbnail_url = ${verdict.dataUri},
            specs_json = ${JSON.stringify(specs)},
            tile_rev = case when ${changed} then coalesce(tile_rev, 1) + 1 else tile_rev end,
            updated_at = now()
        where id = ${r.id}
      `;
      if (changed) {
        const { scheduleTilePrebuild } = await import("@/lib/images/prebuild.server");
        scheduleTilePrebuild(r.id);
        fixed += 1;
      } else passed += 1;
    } else {
      specs.tileQc = "fail";
      specs.tileQcAction = "regenerate";
      await sql`
        update vehicles
        set specs_json = ${JSON.stringify(specs)},
            updated_at = now()
        where id = ${r.id}
      `;
      failed += 1;
    }
  }

  return {
    checked: pending.length,
    passed,
    fixed,
    failed,
    skipped: Math.max(0, rows.length - pending.length),
  };
}
