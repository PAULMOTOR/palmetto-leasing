/**
 * Re-render shopper-visible tiles to three-quarter v2 in small batches.
 * The old tile stays live until the new tile passes QC.
 */
import { getSql } from "@/lib/db";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import { generateVehicleThumbById } from "./batch-thumbs";
import { STUDIO_PROMPT_REV } from "./thumb-prompt";
import { parsePhotos, parseSpecs } from "@/lib/leasing/types";
import { listingHasActualDealerPhotos, isPhotographedStudioTile, isPlaceholderListing } from "./thumb-source";
import { tileQcBlocksShopper } from "./tile-qc-policy";
import { isShopperEligible } from "@/lib/leasing/screening";
import { pickImagineBatch } from "./queue";
import {
  LIVE_RERENDER_CALLS,
  LIVE_RERENDER_META_KEY,
  clampInt,
  parseLiveRerenderState,
  utcDay,
  type LiveRerenderState,
} from "./live-rerender-state";

export {
  DEFAULT_RERENDER_BATCH,
  DEFAULT_RERENDER_DAILY_CAP,
  LIVE_RERENDER_CALLS,
  LIVE_RERENDER_META_KEY,
  liveRerenderCallSummary,
  parseLiveRerenderState,
  type LiveRerenderState,
  type LiveRerenderStatus,
} from "./live-rerender-state";

type LiveRow = {
  id: string;
  dealership_id: string;
  year: number;
  make: string;
  model: string;
  trim: string;
  slug: string;
  description: string;
  dealer_listing_url: string;
  price_cents: number;
  photo_urls: string;
  specs_json: string;
  thumbnail_url: string;
  thumbnail_source: string;
};

function rowIsShopperVisible(row: LiveRow): boolean {
  if (!isPhotographedStudioTile(row)) return false;
  const photos = parsePhotos(row.photo_urls || "");
  if (
    !listingHasActualDealerPhotos(photos, {
      placeholder: isPlaceholderListing(row.specs_json),
      source: parseSpecs(row.specs_json || "{}").source,
    })
  ) {
    return false;
  }
  if (tileQcBlocksShopper(parseSpecs(row.specs_json || "{}"))) return false;
  return isShopperEligible(row);
}

function alreadyLive34(row: LiveRow): boolean {
  const specs = parseSpecs(row.specs_json || "{}");
  return specs.imagineRev === STUDIO_PROMPT_REV && specs.tileQc !== "fail";
}

async function readState(sql: Awaited<ReturnType<typeof getSql>>): Promise<LiveRerenderState> {
  const rows = await sql<{ value: string }>`
    select value from app_meta where key = ${LIVE_RERENDER_META_KEY} limit 1
  `;
  return parseLiveRerenderState(rows[0]?.value);
}

async function writeState(sql: Awaited<ReturnType<typeof getSql>>, state: LiveRerenderState): Promise<void> {
  const value = JSON.stringify({ ...state, updatedAt: new Date().toISOString() });
  await sql`
    insert into app_meta (key, value, updated_at)
    values (${LIVE_RERENDER_META_KEY}, ${value}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
}

async function listShopperVisible(sql: Awaited<ReturnType<typeof getSql>>): Promise<LiveRow[]> {
  const rows = await sql<LiveRow>`
    select v.id, v.dealership_id, v.year, v.make, v.model, v.trim, v.slug, v.description,
           coalesce(v.dealer_listing_url, '') as dealer_listing_url, v.price_cents,
           v.photo_urls, v.specs_json, v.thumbnail_url,
           coalesce(v.thumbnail_source, '') as thumbnail_source
    from vehicles v
    join dealerships d on d.id = v.dealership_id
    where v.status = 'active' and d.active = true
    order by v.price_cents desc
  `;
  return rows.filter(rowIsShopperVisible);
}

function remainingRows(rows: LiveRow[]): LiveRow[] {
  return rows.filter((row) => {
    if (alreadyLive34(row)) return false;
    const specs = parseSpecs(row.specs_json || "{}");
    if (specs.tileRerender === "fail") return false;
    return true;
  });
}

async function refreshCounts(
  sql: Awaited<ReturnType<typeof getSql>>,
  state: LiveRerenderState,
): Promise<LiveRerenderState> {
  const visible = await listShopperVisible(sql);
  const remaining = remainingRows(visible);
  const done = visible.filter(alreadyLive34).length;
  const failed = visible.filter((row) => parseSpecs(row.specs_json || "{}").tileRerender === "fail").length;
  const next = { ...state, done, failed, remaining: remaining.length };
  if (next.status === "running" && remaining.length === 0) next.status = "done";
  return next;
}

export async function getLiveRerenderStatus(): Promise<LiveRerenderState & { calls: typeof LIVE_RERENDER_CALLS }> {
  await ensurePortalSchema();
  const sql = await getSql();
  const state = await refreshCounts(sql, await readState(sql));
  return { ...state, calls: LIVE_RERENDER_CALLS };
}

export async function updateLiveRerenderSettings(opts: {
  batchSize?: number;
  dailyCap?: number;
}): Promise<LiveRerenderState> {
  await ensurePortalSchema();
  const sql = await getSql();
  const state = await readState(sql);
  if (opts.batchSize != null) state.batchSize = clampInt(opts.batchSize, state.batchSize, 1, 8);
  if (opts.dailyCap != null) state.dailyCap = clampInt(opts.dailyCap, state.dailyCap, 1, 200);
  const next = await refreshCounts(sql, state);
  await writeState(sql, next);
  return next;
}

export async function startLiveRerender(opts?: {
  batchSize?: number;
  dailyCap?: number;
}): Promise<LiveRerenderState> {
  await ensurePortalSchema();
  const sql = await getSql();
  const state = await readState(sql);
  if (opts?.batchSize != null) state.batchSize = clampInt(opts.batchSize, state.batchSize, 1, 8);
  if (opts?.dailyCap != null) state.dailyCap = clampInt(opts.dailyCap, state.dailyCap, 1, 200);
  state.status = "running";
  state.startedAt = state.startedAt || new Date().toISOString();
  state.lastError = "";
  const next = await refreshCounts(sql, state);
  await writeState(sql, next);
  return next;
}

export async function pauseLiveRerender(): Promise<LiveRerenderState> {
  await ensurePortalSchema();
  const sql = await getSql();
  const state = await readState(sql);
  if (state.status === "running") state.status = "paused";
  const next = await refreshCounts(sql, state);
  await writeState(sql, next);
  return next;
}

export async function resumeLiveRerender(): Promise<LiveRerenderState> {
  await ensurePortalSchema();
  const sql = await getSql();
  const state = await readState(sql);
  if (state.status === "paused" || state.status === "idle" || state.status === "done") {
    state.status = "running";
    state.lastError = "";
  }
  const next = await refreshCounts(sql, state);
  await writeState(sql, next);
  return next;
}

export async function processLiveRerenderBatch(): Promise<
  LiveRerenderState & {
    attempted: number;
    succeeded: number;
    rejected: number;
    skipped: number;
    errors: string[];
    calls: typeof LIVE_RERENDER_CALLS;
  }
> {
  const empty = {
    attempted: 0,
    succeeded: 0,
    rejected: 0,
    skipped: 0,
    errors: [] as string[],
    calls: LIVE_RERENDER_CALLS,
  };
  await ensurePortalSchema();
  const sql = await getSql();
  let state = await refreshCounts(sql, await readState(sql));
  const today = utcDay();
  if (state.day !== today) {
    state.day = today;
    state.dayCount = 0;
  }
  if (state.status !== "running") {
    await writeState(sql, state);
    return { ...state, ...empty };
  }
  if (!process.env.XAI_API_KEY?.trim()) {
    state.lastError = "XAI_API_KEY is not set on this deployment";
    await writeState(sql, state);
    return { ...state, ...empty, errors: [state.lastError] };
  }
  const room = Math.max(0, state.dailyCap - state.dayCount);
  if (room <= 0) {
    state.lastError = `Daily cap reached (${state.dailyCap})`;
    await writeState(sql, state);
    return { ...state, ...empty, errors: [state.lastError] };
  }

  const visible = await listShopperVisible(sql);
  const need = remainingRows(visible);
  const batch = pickImagineBatch(need, Math.min(state.batchSize, room));
  let succeeded = 0;
  let rejected = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const row of batch) {
    try {
      const result = await generateVehicleThumbById(row.id);
      state.dayCount += 1;
      if (result.ok) {
        succeeded += 1;
      } else {
        rejected += 1;
        const specs = parseSpecs(
          (
            await sql<{ specs_json: string }>`select specs_json from vehicles where id = ${row.id} limit 1`
          )[0]?.specs_json || "{}",
        );
        specs.tileRerender = "fail";
        await sql`update vehicles set specs_json = ${JSON.stringify(specs)}, updated_at = now() where id = ${row.id}`;
        errors.push(`${row.make} ${row.model}: ${result.tileQcReason || result.error || "re-render failed"}`);
      }
    } catch (err) {
      skipped += 1;
      errors.push(`${row.make} ${row.model}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 180));
    }
  }

  state = await refreshCounts(sql, state);
  if (errors[0]) state.lastError = errors[0]!;
  await writeState(sql, state);
  return {
    ...state,
    attempted: batch.length,
    succeeded,
    rejected,
    skipped,
    errors: errors.slice(0, 12),
    calls: LIVE_RERENDER_CALLS,
  };
}
