/**
 * Admin/DB apply for the 76-dealer CSV. Dry-run never writes.
 */
import { createServerFn } from "@tanstack/react-start";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import onboardCsv from "../../../data/dealers/onboard-76.csv?raw";
import { getSql } from "@/lib/db";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import {
  formatImportPlan,
  parseCsv,
  planDealerImport,
  shouldKeepUrl,
  type ExistingDealer,
  type ImportPlan,
} from "@/lib/admin/dealer-import";

export function loadOnboardCsv() {
  if (typeof onboardCsv === "string" && onboardCsv.trim()) return parseCsv(onboardCsv);
  try {
    return parseCsv(readFileSync(join(process.cwd(), "data/dealers/onboard-76.csv"), "utf8"));
  } catch {
    throw new Error("Could not read data/dealers/onboard-76.csv");
  }
}

async function loadExistingDealers(): Promise<ExistingDealer[]> {
  await ensurePortalSchema();
  const sql = await getSql();
  return sql<ExistingDealer>`
    select id, name, city, province, website_url, inventory_url,
           coalesce(autotrader_dealer_id, '') as autotrader_dealer_id,
           active
    from dealerships
    order by name
  `;
}

export async function previewDealerImport(): Promise<ImportPlan & { text: string }> {
  const plan = planDealerImport(loadOnboardCsv(), await loadExistingDealers());
  return { ...plan, text: formatImportPlan(plan) };
}

export async function applyDealerImport(): Promise<
  ImportPlan & { created: number; matched: number; text: string }
> {
  const existing = await loadExistingDealers();
  const plan = planDealerImport(loadOnboardCsv(), existing);
  const sql = await getSql();
  const byId = new Map(existing.map((d) => [d.id, d]));
  let created = 0;
  let matched = 0;

  for (const row of plan.creates) {
    await sql`
      insert into dealerships (
        id, name, city, province, brands, website_url, inventory_url, active,
        autotrader_dealer_id, crawl_enabled, gallery_allowed, source_status, import_rank,
        contact_email, portal_pin
      ) values (
        ${row.id}, ${row.name}, ${row.city}, ${row.province}, '',
        ${row.inventoryUrl}, ${row.inventoryUrl}, false,
        ${row.autotraderDealerId}, false, true, ${"imported"}, ${row.rank},
        '', null
      )
      on conflict (id) do nothing
    `;
    created += 1;
  }

  for (const row of plan.matches) {
    const cur = byId.get(row.id);
    if (!cur) continue;
    const nextInventory = shouldKeepUrl(cur.inventory_url, row.autotraderDealerId)
      ? cur.inventory_url
      : cur.inventory_url?.trim()
        ? cur.inventory_url
        : row.inventoryUrl;
    const nextWebsite = shouldKeepUrl(cur.website_url, row.autotraderDealerId)
      ? cur.website_url
      : cur.website_url?.trim()
        ? cur.website_url
        : row.inventoryUrl;
    await sql`
      update dealerships set
        autotrader_dealer_id = case
          when coalesce(autotrader_dealer_id, '') = '' then ${row.autotraderDealerId}
          else autotrader_dealer_id
        end,
        source_status = case
          when coalesce(source_status, '') = '' then ${"imported"}
          else source_status
        end,
        import_rank = coalesce(import_rank, ${row.rank}),
        inventory_url = ${nextInventory},
        website_url = ${nextWebsite}
      where id = ${row.id}
    `;
    matched += 1;
  }

  return { ...plan, created, matched, text: formatImportPlan(plan) };
}

export async function enableTopRankedDealers(n: number): Promise<{
  enabled: Array<{ id: string; name: string; rank: number }>;
}> {
  await ensurePortalSchema();
  const sql = await getSql();
  const cap = Math.max(1, Math.min(76, Math.round(n)));
  const rows = await sql<{ id: string; name: string; import_rank: number }>`
    select id, name, import_rank
    from dealerships
    where import_rank is not null
    order by import_rank asc
    limit ${cap}
  `;
  for (const row of rows) {
    await sql`
      update dealerships
      set crawl_enabled = true, active = true
      where id = ${row.id}
    `;
  }
  return {
    enabled: rows.map((r) => ({ id: r.id, name: r.name, rank: Number(r.import_rank) })),
  };
}

export const previewOnboardDealers = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ token: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    if (data.token !== "admin-ok") throw new Error("Unauthorized");
    return previewDealerImport();
  });

export const applyOnboardDealers = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ token: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    if (data.token !== "admin-ok") throw new Error("Unauthorized");
    return applyDealerImport();
  });

export const enableTopOnboardDealers = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z.object({ token: z.string().min(1), n: z.number().int().min(1).max(76) }).parse(input),
  )
  .handler(async ({ data }) => {
    if (data.token !== "admin-ok") throw new Error("Unauthorized");
    return enableTopRankedDealers(data.n);
  });
