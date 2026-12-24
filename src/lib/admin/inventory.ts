/**
 * Admin Inventory tab — every live car with its screening tier and reason.
 * Does not change crawler, desk, or CRM handoff.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { screeningFromVehicle, type ScreeningTier } from "@/lib/leasing/screening";

export type AdminInventoryRow = {
  id: string;
  title: string;
  dealerName: string;
  year: number;
  make: string;
  model: string;
  trim: string;
  priceCents: number;
  screeningTier: ScreeningTier;
  screeningReason: string;
  shopperEligible: boolean;
};

export const listAdminInventory = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ token: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    if (data.token !== "admin-ok") throw new Error("Unauthorized");
    await ensurePortalSchema();
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      year: number;
      make: string;
      model: string;
      trim: string;
      price_cents: number;
      slug: string;
      description: string;
      dealer_listing_url: string;
      specs_json: string;
      dealer_name: string;
    }>`
      select v.id, v.year, v.make, v.model, v.trim, v.price_cents, v.slug, v.description,
             v.dealer_listing_url, v.specs_json, d.name as dealer_name
      from vehicles v
      join dealerships d on d.id = v.dealership_id
      where v.status = 'active' and d.active = true
      order by v.price_cents desc
    `;
    return rows.map((r) => {
      const screening = screeningFromVehicle(r);
      return {
        id: r.id,
        title: vehicleDisplayTitle(r),
        dealerName: r.dealer_name,
        year: Number(r.year),
        make: r.make,
        model: r.model,
        trim: r.trim,
        priceCents: Number(r.price_cents),
        screeningTier: screening.tier,
        screeningReason: screening.reason,
        shopperEligible: screening.shopperEligible,
      } satisfies AdminInventoryRow;
    });
  });
