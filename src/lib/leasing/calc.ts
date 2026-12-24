/** Live lease quote — term-linked residual schedule + admin APR/down defaults. */

/** Standard Palmetto term chips (months). */
export const LEASE_TERM_OPTIONS = [25, 37, 49, 61] as const;
export type LeaseTermMonths = (typeof LEASE_TERM_OPTIONS)[number];

/**
 * Residual % of MSRP/price by term (program schedule).
 * 25 → 63% · 37 → 52% · 49 → 41% · 61 → 32%
 */
export const RESIDUAL_BY_TERM: Record<LeaseTermMonths, number> = {
  25: 0.63,
  37: 0.52,
  49: 0.41,
  61: 0.32,
};

export function residualForTerm(termMonths: number): number {
  if ((LEASE_TERM_OPTIONS as readonly number[]).includes(termMonths)) {
    return RESIDUAL_BY_TERM[termMonths as LeaseTermMonths];
  }
  let best: LeaseTermMonths = 37;
  let bestDist = Math.abs(termMonths - best);
  for (const t of LEASE_TERM_OPTIONS) {
    const d = Math.abs(termMonths - t);
    if (d < bestDist) {
      best = t;
      bestDist = d;
    }
  }
  return RESIDUAL_BY_TERM[best];
}

/** Included km/year before residual starts dropping. */
export const BASE_KM_PER_YEAR = 6_000;
export const KM_STEP = 1_000;

/**
 * Residual % deducted from the base RV for each 1,000 km/yr above 6,000.
 * Mapped by lease year (25 mo → 2, 37 → 3, 49 → 4, 61 → 5).
 */
export const RV_DEDUCTION_PER_CLICK_BY_YEAR: Record<number, number> = {
  1: 0.01,
  2: 0.015,
  3: 0.018,
  4: 0.02,
  5: 0.0225,
  6: 0.025,
};

export function leaseTermYears(termMonths: number): number {
  if (!Number.isFinite(termMonths) || termMonths <= 0) return 3;
  return Math.max(1, Math.min(6, Math.round(termMonths / 12)));
}

export function rvDeductionPerClick(termMonths: number): number {
  return RV_DEDUCTION_PER_CLICK_BY_YEAR[leaseTermYears(termMonths)] ?? 0.02;
}

export function kmSliderClicks(kmPerYear: number): number {
  if (!Number.isFinite(kmPerYear)) return 0;
  return Math.max(0, Math.round((kmPerYear - BASE_KM_PER_YEAR) / KM_STEP));
}

export function snapKmPerYear(kmPerYear: number): number {
  if (!Number.isFinite(kmPerYear)) return BASE_KM_PER_YEAR;
  const snapped = Math.round(kmPerYear / KM_STEP) * KM_STEP;
  return Math.max(BASE_KM_PER_YEAR, snapped);
}

/** Base RV % minus mileage clicks. Never below 0. */
export function mileageAdjustedResidualRate(termMonths: number, kmPerYear: number): number {
  const base = residualForTerm(termMonths);
  const clicks = kmSliderClicks(snapKmPerYear(kmPerYear));
  return Math.max(0, base - clicks * rvDeductionPerClick(termMonths));
}

/**
 * Excess km penalty: 1% of MSRP per 1,000 km over the allowance.
 * Penalty per extra km = (MSRP × 0.01) / 1000
 * $200,000 car → $2.00 / km
 */
export function excessKmPenaltyPerKm(priceCents: number): number {
  const msrp = Math.max(0, priceCents) / 100;
  return Math.round(((msrp * 0.01) / 1000) * 100) / 100;
}

/** Price tiers for minimum cash down. */
export const PRICE_1M_CENTS = 100_000_000; // $1,000,000
export const PRICE_300K_CENTS = 30_000_000; // $300,000
export const MAX_DOWN_RATE = 0.7;
export const HIGH_VALUE_DOWN_RATE = 0.3; // floor for ≥ $1M
export const MID_VALUE_DOWN_RATE = 0.2; // floor for ≥ $300k
export const DEFAULT_MIN_DOWN_RATE = 0.1; // floor under $300k

/** @deprecated use PRICE_1M_CENTS */
export const HIGH_VALUE_PRICE_CENTS = PRICE_1M_CENTS;

export function isHighValueVehicle(priceCents: number): boolean {
  return priceCents >= PRICE_1M_CENTS;
}

/** Minimum allowed down rate for a given price. */
export function minDownRateForPrice(priceCents: number): number {
  if (priceCents >= PRICE_1M_CENTS) return HIGH_VALUE_DOWN_RATE;
  if (priceCents >= PRICE_300K_CENTS) return MID_VALUE_DOWN_RATE;
  return DEFAULT_MIN_DOWN_RATE;
}

/** Default starting down rate for a given price. */
export function defaultDownRateForPrice(priceCents: number): number {
  if (priceCents >= PRICE_1M_CENTS) return HIGH_VALUE_DOWN_RATE;
  if (priceCents >= PRICE_300K_CENTS) return MID_VALUE_DOWN_RATE;
  return DEFAULT_DOWN_PAYMENT_RATE;
}

/** Clamp requested down into [min, MAX_DOWN_RATE] for this price. */
export function effectiveDownRate(priceCents: number, requestedRate: number): number {
  const min = minDownRateForPrice(priceCents);
  return Math.min(MAX_DOWN_RATE, Math.max(min, requestedRate));
}

export const DEFAULT_TERM_MONTHS = 37;
export const DEFAULT_DOWN_PAYMENT_RATE = 0.2;
export const DEFAULT_RESIDUAL_RATE = RESIDUAL_BY_TERM[37];
/** Annual APR used for money-factor interest portion of payment. */
export const DEFAULT_BASE_INTEREST_RATE = 0.059;
/** Dealer Control Centre floors — more flexible than the public quote. */
export const DESK_MIN_APR = 0.0699;
export const DESK_MIN_APR_PCT = 6.99;
/** Desk opens here. The floor must not pull this default down. */
export const DESK_DEFAULT_APR = 0.0799;
export const DESK_DEFAULT_APR_PCT = 7.99;
export const DESK_MIN_DOWN_RATE = 0.05;
export const DESK_MIN_DOWN_PCT = 5;
/** $1 residual when a dealer drags the percent to zero. */
export const MIN_RESIDUAL_CENTS = 100;

/** Dealer desk terms. 13 months is desk-only. */
export const DESK_TERM_OPTIONS = [13, 25, 37, 49, 61] as const;

/** Ceiling residual by term. Dealers may drag down to 0%. */
export const DESK_RESIDUAL_CAP: Record<(typeof DESK_TERM_OPTIONS)[number], number> = {
  13: 0.72,
  25: 0.62,
  37: 0.53,
  49: 0.44,
  61: 0.35,
};

export function deskResidualCap(termMonths: number): number {
  if ((DESK_TERM_OPTIONS as readonly number[]).includes(termMonths)) {
    return DESK_RESIDUAL_CAP[termMonths as (typeof DESK_TERM_OPTIONS)[number]];
  }
  return DESK_RESIDUAL_CAP[37];
}

/**
 * Stated km/year allowance. It does not change the payment.
 * Under $150,000 → 16,000 · $150,000–$499,999 → 8,000 · $500,000+ → 4,000.
 */
export function maxKmForPrice(priceCents: number): number {
  const dollars = Math.max(0, priceCents) / 100;
  if (dollars >= 500_000) return 4_000;
  if (dollars >= 150_000) return 8_000;
  return 16_000;
}

export type QuoteSettings = {
  baseInterestRate: number;
  termMonths: number;
  residualRate: number;
  downPaymentRate: number;
  kmPerYear: number;
  /** When set, skips retail price-tier down floors (dealer desk). */
  minDownRate?: number;
  /** Dealer desk: km is a stated allowance and does not move residual. */
  ignoreMileage?: boolean;
  /** Dealer desk: residual the user set, 0–program cap. $1 when this is 0. */
  residualOverride?: number;
  /** Caps residualOverride. Defaults to the public term schedule. */
  programResidualRate?: number;
};

export const DEFAULT_QUOTE_SETTINGS: QuoteSettings = {
  baseInterestRate: DEFAULT_BASE_INTEREST_RATE,
  termMonths: DEFAULT_TERM_MONTHS,
  residualRate: DEFAULT_RESIDUAL_RATE,
  downPaymentRate: DEFAULT_DOWN_PAYMENT_RATE,
  kmPerYear: BASE_KM_PER_YEAR,
};

export type LeaseQuote = {
  priceCents: number;
  downPaymentCents: number;
  residualCents: number;
  capCostCents: number;
  depreciationCents: number;
  financeChargeCents: number;
  monthlyPaymentCents: number;
  termMonths: number;
  downRate: number;
  /** Effective residual rate after mileage + high-down adjustments. */
  residualRate: number;
  /** Program residual for the term (before km or down). */
  programResidualRate: number;
  /** Residual after km deduction, before high-down offset. */
  scheduledResidualRate: number;
  /** True when residual was reduced because down > scheduled depreciation. */
  residualReducedByDown: boolean;
  baseInterestRate: number;
  moneyFactor: number;
  highValueForcedDown: boolean;
  minDownRate: number;
  kmPerYear: number;
  kmSliderClicks: number;
  /** Dollars per extra km over the selected allowance. */
  excessKmPenaltyPerKm: number;
};

/**
 * monthly = depreciation/term + (cap + residual) * moneyFactor
 *
 * Residual starts from term schedule (25→63% …), then drops by a
 * term-specific % for each 1,000 km/yr above 6,000.
 * If cash down exceeds scheduled depreciation (price − scheduled residual),
 * residual falls 1:1 with the excess so financed amount never goes below residual
 * (depreciation floors at $0 — no negative cap-cost math).
 *
 * Down floors by price tier; max down 70%.
 */
export function calculateLease(
  priceCents: number,
  settings: Partial<QuoteSettings> = {},
): LeaseQuote {
  const base: QuoteSettings = { ...DEFAULT_QUOTE_SETTINGS, ...settings };
  const termMonths = base.termMonths;
  const kmPerYear = base.ignoreMileage
    ? Math.max(0, Math.round(base.kmPerYear || 0))
    : snapKmPerYear(base.kmPerYear ?? BASE_KM_PER_YEAR);
  const clicks = base.ignoreMileage ? 0 : kmSliderClicks(kmPerYear);
  const programResidualRate =
    typeof base.programResidualRate === "number" && Number.isFinite(base.programResidualRate)
      ? Math.min(1, Math.max(0, base.programResidualRate))
      : residualForTerm(termMonths);
  let scheduledResidualRate = base.ignoreMileage
    ? programResidualRate
    : mileageAdjustedResidualRate(termMonths, kmPerYear);
  const lockedResidual = typeof base.residualOverride === "number" && Number.isFinite(base.residualOverride);
  if (lockedResidual) {
    scheduledResidualRate = Math.min(programResidualRate, Math.max(0, base.residualOverride as number));
  }
  const minDownRate =
    typeof base.minDownRate === "number" && Number.isFinite(base.minDownRate)
      ? Math.min(MAX_DOWN_RATE, Math.max(0, base.minDownRate))
      : minDownRateForPrice(priceCents);
  const highValueForcedDown =
    typeof base.minDownRate === "number" ? false : isHighValueVehicle(priceCents);
  const downPaymentRate = Math.min(
    MAX_DOWN_RATE,
    Math.max(minDownRate, base.downPaymentRate),
  );

  const price = Math.max(0, Math.round(priceCents));
  const downPaymentCents = Math.round(price * downPaymentRate);
  const capCostCents = Math.max(0, price - downPaymentCents);

  const scheduledResidualCents = Math.round(price * scheduledResidualRate);
  // Max down that still preserves full scheduled residual = scheduled depreciation
  // If user puts more down, residual drops dollar-for-dollar with the excess.
  let residualCents = scheduledResidualCents;
  let residualReducedByDown = false;
  if (capCostCents < scheduledResidualCents && !lockedResidual) {
    residualCents = capCostCents; // residual = price − down; depreciation → 0
    residualReducedByDown = true;
  }
  if (lockedResidual && price > 0 && residualCents < MIN_RESIDUAL_CENTS) {
    residualCents = MIN_RESIDUAL_CENTS;
  }

  const residualRate = price > 0 ? residualCents / price : scheduledResidualRate;
  const depreciationCents = Math.max(0, capCostCents - residualCents);
  const moneyFactor = base.baseInterestRate / 2400;
  const financeChargeCents = Math.round((capCostCents + residualCents) * moneyFactor);
  const baseMonthly = Math.round(depreciationCents / Math.max(1, termMonths));
  const monthlyPaymentCents = baseMonthly + financeChargeCents;

  return {
    priceCents: price,
    downPaymentCents,
    residualCents,
    capCostCents,
    depreciationCents,
    financeChargeCents,
    monthlyPaymentCents,
    termMonths,
    downRate: downPaymentRate,
    residualRate,
    programResidualRate,
    scheduledResidualRate,
    residualReducedByDown,
    baseInterestRate: base.baseInterestRate,
    moneyFactor,
    highValueForcedDown,
    minDownRate,
    kmPerYear,
    kmSliderClicks: clicks,
    excessKmPenaltyPerKm: excessKmPenaltyPerKm(price),
  };
}

export function estimateBuyout(
  priceCents: number,
  monthsElapsed: number,
  settings: Partial<QuoteSettings> = {},
): number {
  const q = calculateLease(priceCents, settings);
  const remaining = Math.max(0, q.termMonths - Math.max(0, monthsElapsed));
  const paidDep = Math.round(
    (q.depreciationCents * Math.min(monthsElapsed, q.termMonths)) / q.termMonths,
  );
  const remainingDep = Math.max(0, q.depreciationCents - paidDep);
  return Math.round(q.residualCents + remainingDep * (remaining / q.termMonths));
}

export type MonthlyRangeId =
  | "under-5000"
  | "1000-1999"
  | "2000-2999"
  | "3000-3999"
  | "4000-4999"
  | "5000+";

export const MONTHLY_RANGES: {
  id: MonthlyRangeId;
  label: string;
  minCents: number;
  maxCents: number | null;
}[] = [
  { id: "under-5000", label: "Under $5,000", minCents: 1, maxCents: 499_999 },
  { id: "1000-1999", label: "$ 1,000–1,999", minCents: 100_000, maxCents: 199_999 },
  { id: "2000-2999", label: "$ 2,000–2,999", minCents: 200_000, maxCents: 299_999 },
  { id: "3000-3999", label: "$ 3,000–3,999", minCents: 300_000, maxCents: 399_999 },
  { id: "4000-4999", label: "$ 4,000–4,999", minCents: 400_000, maxCents: 499_999 },
  { id: "5000+", label: "$ 5,000+", minCents: 500_000, maxCents: null },
];

export function inMonthlyRange(monthlyPaymentCents: number, id: MonthlyRangeId): boolean {
  const r = MONTHLY_RANGES.find((x) => x.id === id);
  if (!r) return true;
  if (monthlyPaymentCents < r.minCents) {
    return id === "1000-1999" && monthlyPaymentCents > 0;
  }
  if (r.maxCents == null) return monthlyPaymentCents >= r.minCents;
  return monthlyPaymentCents <= r.maxCents;
}

export const LEASE_TERM_MONTHS = DEFAULT_TERM_MONTHS;
export const DOWN_PAYMENT_RATE = DEFAULT_DOWN_PAYMENT_RATE;
export const RESIDUAL_RATE = DEFAULT_RESIDUAL_RATE;
