/**
 * One-time shopper DB readiness. Schema maintenance belongs in migrations;
 * this only confirms seed/schema once per warm instance.
 */
import { ensureSeededInventory } from "@/lib/crawler/run";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";

let ready: Promise<void> | null = null;

export function ensureShopperReady(): Promise<void> {
  ready ??= (async () => {
    await ensurePortalSchema();
    await ensureSeededInventory();
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}
