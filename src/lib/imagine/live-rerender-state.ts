/** Live re-render job settings and progress. No database imports. */

export const LIVE_RERENDER_META_KEY = "live_tile_rerender";
export const DEFAULT_RERENDER_BATCH = 8;
export const DEFAULT_RERENDER_DAILY_CAP = 2000;
export const MAX_RERENDER_DAILY_CAP = 3000;
export const RERENDER_THROUGHPUT_REV = "2";

/** Known Imagine and vision calls for one live re-render. Identify is extra only when picks are missing. */
export const LIVE_RERENDER_CALLS = {
  imaginePerAttempt: 1,
  visionQaPerAttempt: 1,
  maxAttempts: 2,
  identifyVisionIfUncached: 1,
} as const;

export type LiveRerenderStatus = "idle" | "running" | "paused" | "done";

export type LiveRerenderState = {
  status: LiveRerenderStatus;
  batchSize: number;
  dailyCap: number;
  day: string;
  dayCount: number;
  done: number;
  failed: number;
  failedFinal: number;
  willRetry: number;
  remaining: number;
  startedAt: string;
  updatedAt: string;
  lastError: string;
  throughputRev: string;
};

function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function defaultLiveRerenderState(): LiveRerenderState {
  return {
    status: "idle",
    batchSize: DEFAULT_RERENDER_BATCH,
    dailyCap: DEFAULT_RERENDER_DAILY_CAP,
    day: utcDay(),
    dayCount: 0,
    done: 0,
    failed: 0,
    failedFinal: 0,
    willRetry: 0,
    remaining: 0,
    startedAt: "",
    updatedAt: "",
    lastError: "",
    throughputRev: RERENDER_THROUGHPUT_REV,
  };
}

export function parseLiveRerenderState(raw: string | undefined): LiveRerenderState {
  const base = defaultLiveRerenderState();
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Partial<LiveRerenderState>;
    const status: LiveRerenderStatus =
      parsed.status === "running" || parsed.status === "paused" || parsed.status === "done"
        ? parsed.status
        : "idle";
    const migrated = parsed.throughputRev !== RERENDER_THROUGHPUT_REV;
    const storedBatch = Number(parsed.batchSize);
    const storedCap = Number(parsed.dailyCap);
    return {
      ...base,
      ...parsed,
      status,
      batchSize:
        migrated && (!Number.isFinite(storedBatch) || storedBatch === 5)
          ? DEFAULT_RERENDER_BATCH
          : clampInt(parsed.batchSize, DEFAULT_RERENDER_BATCH, 1, 8),
      dailyCap:
        migrated && (!Number.isFinite(storedCap) || storedCap <= 200)
          ? DEFAULT_RERENDER_DAILY_CAP
          : clampInt(parsed.dailyCap, DEFAULT_RERENDER_DAILY_CAP, 1, MAX_RERENDER_DAILY_CAP),
      dayCount: Math.max(0, Number(parsed.dayCount) || 0),
      done: Math.max(0, Number(parsed.done) || 0),
      failed: Math.max(0, Number(parsed.failed) || 0),
      failedFinal: Math.max(0, Number(parsed.failedFinal) || 0),
      willRetry: Math.max(0, Number(parsed.willRetry) || 0),
      remaining: Math.max(0, Number(parsed.remaining) || 0),
      throughputRev: RERENDER_THROUGHPUT_REV,
    };
  } catch {
    return base;
  }
}

export function liveRerenderCallSummary(): string {
  const { imaginePerAttempt, visionQaPerAttempt, maxAttempts, identifyVisionIfUncached } = LIVE_RERENDER_CALLS;
  return (
    `Each car: ${imaginePerAttempt} Imagine edit + ${visionQaPerAttempt} vision QA per attempt, up to ${maxAttempts} attempts. ` +
    `If photo picks are missing, identify adds ${identifyVisionIfUncached} vision call.`
  );
}

export { clampInt, utcDay };
