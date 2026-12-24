/**
 * Re-render shopper-visible tiles to three-quarter v2 in small batches.
 * The old tile stays live until the new tile passes QC.
 */
import { getSql } from "@/lib/db";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import { generateVehicleThumbById } from "./batch-thumbs";
import { parseSpecs } from "@/lib/leasing/types";
import { STUDIO_PROMPT_REV } from "./thumb-prompt";
import { pickImagineBatch } from "./queue";
import {
  liveRerenderAlreadyCurrent,
  liveRerenderInScope,
  liveRerenderNeedsPhotos,
  liveRerenderStillNeeded,
} from "./live-rerender-scope";
import {
  LIVE_RERENDER_CALLS,
  LIVE_RERENDER_META_KEY,
  MAX_RERENDER_DAILY_CAP,
  clampInt,
  parseLiveRerenderState,
  utcDay,
  type LiveRerenderState,
} from "./live-rerender-state";

export {
  DEFAULT_RERENDER_BATCH,
  DEFAULT_RERENDER_DAILY_CAP,
  MAX_RERENDER_DAILY_CAP,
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

const LIVE_RERENDER_LOCK_KEY = "live_tile_rerender_lock";
/** A crashed batch must not hold the queue past this. One batch is capped at 5 minutes. */
const LIVE_RERENDER_LOCK_STALE_MS = 8 * 60 * 1000;

function rowIsShopperVisible(row: LiveRow): boolean {
  return liveRerenderInScope(row);
}

function alreadyLive34(row: LiveRow): boolean {
  return liveRerenderAlreadyCurrent(row, STUDIO_PROMPT_REV);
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
  return rows.filter((row) => liveRerenderStillNeeded(row, STUDIO_PROMPT_REV));
}

async function acquireLiveRerenderLock(sql: Awaited<ReturnType<typeof getSql>>): Promise<string | null> {
  const token = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const staleBefore = new Date(Date.now() - LIVE_RERENDER_LOCK_STALE_MS).toISOString();
  await sql`
    insert into app_meta (key, value, updated_at)
    values (${LIVE_RERENDER_LOCK_KEY}, '', now())
    on conflict (key) do nothing
  `;
  const claimed = await sql<{ key: string }>`
    update app_meta
    set value = ${token}, updated_at = now()
    where key = ${LIVE_RERENDER_LOCK_KEY}
      and (value = '' or updated_at < ${staleBefore})
    returning key
  `;
  return claimed[0] ? token : null;
}

async function releaseLiveRerenderLock(sql: Awaited<ReturnType<typeof getSql>>, token: string): Promise<void> {
  await sql`
    update app_meta
    set value = '', updated_at = now()
    where key = ${LIVE_RERENDER_LOCK_KEY} and value = ${token}
  `;
}

async function prefetchBatchGalleries(
  sql: Awaited<ReturnType<typeof getSql>>,
  batch: LiveRow[],
): Promise<void> {
  const { mergeLiveGallery } = await import("@/lib/leasing/fetch-listing-gallery");
  const { parsePhotos } = await import("@/lib/leasing/types");
  for (const row of batch) {
    if (!row.dealer_listing_url?.startsWith("http")) continue;
    const stored = parsePhotos(row.photo_urls);
    const merged = await mergeLiveGallery(stored, row.dealer_listing_url, { limit: 24, timeoutMs: 8_000 });
    if (merged.join("\0") === stored.join("\0")) continue;
    row.photo_urls = JSON.stringify(merged);
    await sql`
      update vehicles set photo_urls = ${row.photo_urls}, updated_at = now()
      where id = ${row.id}
    `;
  }
}

async function markRerenderFailed(
  sql: Awaited<ReturnType<typeof getSql>>,
  id: string,
  reason: string,
): Promise<void> {
  const specs = parseSpecs(
    (await sql<{ specs_json: string }>`select specs_json from vehicles where id = ${id} limit 1`)[0]?.specs_json || "{}",
  );
  specs.tileRerender = "fail";
  specs.handsOffRev = "2";
  if (reason) specs.tileQcAttempt = reason.slice(0, 180);
  if (reason && !specs.tileQcReason) specs.tileQcReason = reason.slice(0, 180);
  await sql`update vehicles set specs_json = ${JSON.stringify(specs)}, updated_at = now() where id = ${id}`;
}

async function refreshCounts(
  sql: Awaited<ReturnType<typeof getSql>>,
  state: LiveRerenderState,
): Promise<LiveRerenderState> {
  const visible = await listShopperVisible(sql);
  const remaining = remainingRows(visible);
  const done = visible.filter(alreadyLive34).length;
  const failedRows = visible.filter((row) => parseSpecs(row.specs_json || "{}").tileRerender === "fail");
  const willRetry = failedRows.filter((row) => liveRerenderStillNeeded(row, STUDIO_PROMPT_REV)).length;
  const failedFinal = failedRows.length - willRetry;
  const failed = failedRows.length;
  const next = { ...state, done, failed, failedFinal, willRetry, remaining: remaining.length };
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
  if (opts.dailyCap != null) state.dailyCap = clampInt(opts.dailyCap, state.dailyCap, 1, MAX_RERENDER_DAILY_CAP);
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
  if (opts?.dailyCap != null) state.dailyCap = clampInt(opts.dailyCap, state.dailyCap, 1, MAX_RERENDER_DAILY_CAP);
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

export async function enqueueLiveRerenderAfterCrawl(): Promise<LiveRerenderState> {
  await ensurePortalSchema();
  const sql = await getSql();
  const state = await refreshCounts(sql, await readState(sql));
  if (state.status === "done" && state.remaining > 0) {
    state.status = "running";
    state.lastError = "";
  }
  await writeState(sql, state);
  return state;
}

export async function prefetchUpcomingGalleries(opts?: { limit?: number }): Promise<{ fetched: number }> {
  await ensurePortalSchema();
  const sql = await getSql();
  const visible = await listShopperVisible(sql);
  const need = remainingRows(visible).slice(0, opts?.limit ?? 8);
  await prefetchBatchGalleries(sql, need);
  return { fetched: need.length };
}

export async function processLiveRerenderBatch(opts?: {
  budgetMs?: number;
  fillBudget?: boolean;
}): Promise<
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

  const lock = await acquireLiveRerenderLock(sql);
  if (!lock) {
    return { ...state, ...empty, skipped: 1, errors: ["batch already in flight"] };
  }

  let succeeded = 0;
  let rejected = 0;
  let skipped = 0;
  const errors: string[] = [];
  let attempted = 0;
  const started = Date.now();
  const budgetMs = opts?.budgetMs ?? 240_000;
  const reserveMs = Math.min(60_000, Math.floor(budgetMs / 2));
  const fillBudget = Boolean(opts?.fillBudget);
  try {
    while (true) {
      state = await readState(sql);
      if (state.status !== "running") break;
      const today = utcDay();
      if (state.day !== today) {
        state.day = today;
        state.dayCount = 0;
      }
      const roomNow = Math.max(0, state.dailyCap - state.dayCount);
      if (roomNow <= 0) {
        state.lastError = `Daily cap reached (${state.dailyCap})`;
        break;
      }
      if (Date.now() - started > Math.max(5_000, budgetMs - reserveMs)) {
        state.lastError = "Batch stopped before the function time limit";
        break;
      }

      const visible = await listShopperVisible(sql);
      const need = remainingRows(visible);
      const batch = pickImagineBatch(need, Math.min(state.batchSize, roomNow));
      if (!batch.length) break;
      await prefetchBatchGalleries(sql, batch);

      for (const row of batch) {
        if (Date.now() - started > Math.max(5_000, budgetMs - reserveMs)) {
          state.lastError = "Batch stopped before the function time limit";
          break;
        }
        attempted += 1;
        try {
          const result = await generateVehicleThumbById(row.id);
          const reason = result.tileNeeds || result.tileQcReason || result.error || "re-render failed";
          if (result.ok) {
            state.dayCount += 1;
            succeeded += 1;
            continue;
          }
          if (result.tileNeeds || liveRerenderNeedsPhotos(reason)) {
            skipped += 1;
            await markRerenderFailed(sql, row.id, reason);
            errors.push(`${row.make} ${row.model}: ${reason}`);
            continue;
          }
          state.dayCount += 1;
          rejected += 1;
          await markRerenderFailed(sql, row.id, reason);
          errors.push(`${row.make} ${row.model}: ${reason}`);
        } catch (err) {
          skipped += 1;
          const reason = (err instanceof Error ? err.message : String(err)).slice(0, 180);
          if (/timeout|timed out|aborted|fetch failed/i.test(reason)) {
            errors.push(`${row.make} ${row.model}: ${reason}; will retry`);
            continue;
          }
          await markRerenderFailed(sql, row.id, reason);
          errors.push(`${row.make} ${row.model}: ${reason}`);
        }
      }

      await writeState(sql, state);
      if (!fillBudget) break;
    }

    state = await refreshCounts(sql, state);
    if (errors[0]) state.lastError = errors[0]!;
    await writeState(sql, state);
  } finally {
    await releaseLiveRerenderLock(sql, lock);
  }
  return {
    ...state,
    attempted,
    succeeded,
    rejected,
    skipped,
    errors: errors.slice(0, 12),
    calls: LIVE_RERENDER_CALLS,
  };
}
