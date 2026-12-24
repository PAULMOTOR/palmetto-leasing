/**
 * Tile-queue order only. Shopper screening stays in PR #14 when that lands.
 * Rank likely Tier A cars first, then highest price.
 */

const TIER_A_HINT =
  /\b(carrera gt|918|959|gt2 rs|gt3 rs|gt3 touring|gt3|gt4 rs|gt4|spyder rs|718 spyder|911 s\/t|sport classic|speedster|dakar|12cilindri|laferrari|daytona sp3|812|f12|tdf|599|575|458 speciale|430 scuderia|scuderia|488 pista|sf90 xx|enzo|f40|f50|monza|aventador svj|aventador ultimae|huracan sto|huracan tecnica|huracan performante|revuelto|countach|senna|speedtail|elva|mclaren p1|600lt|675lt|765lt|ford gt|gt40|lexus lfa|gt-r nismo|bugatti|pagani|koenigsegg|black series|4x4)\b/i;

export function tileQueueTierHint(row: {
  year?: number | string | null;
  make?: string | null;
  model?: string | null;
  trim?: string | null;
}): "A" | "other" {
  const hay = [row.year, row.make, row.model, row.trim].filter(Boolean).join(" ");
  if (TIER_A_HINT.test(hay)) return "A";
  const year = Number(row.year);
  const make = String(row.make || "").toLowerCase();
  if (make.includes("ferrari") && Number.isFinite(year) && year <= 2009) return "A";
  if (make.includes("lamborghini") && Number.isFinite(year) && year <= 2010) return "A";
  if (make.includes("porsche") && /\b911\b/.test(hay.toLowerCase()) && year <= 1998) return "A";
  return "other";
}

export function compareTileQueueRows<
  T extends {
    year?: number | string | null;
    make?: string | null;
    model?: string | null;
    trim?: string | null;
    price_cents?: number | string | null;
  },
>(a: T, b: T): number {
  const ta = tileQueueTierHint(a) === "A" ? 0 : 1;
  const tb = tileQueueTierHint(b) === "A" ? 0 : 1;
  if (ta !== tb) return ta - tb;
  return Number(b.price_cents || 0) - Number(a.price_cents || 0);
}

export function imagineMaxPerCrawl(): number {
  const n = Number(process.env.IMAGINE_MAX_PER_CRAWL || 8);
  if (!Number.isFinite(n)) return 8;
  return Math.max(1, Math.min(24, Math.round(n)));
}
