/**
 * Static education-page figures. Calls the existing public quote engine.
 * Does not change calculator defaults, residuals, or rates.
 */
import {
  BASE_KM_PER_YEAR,
  defaultDownRateForPrice,
  estimateBuyout,
} from "./calc";
import { calculatePublicLease, PUBLIC_APR } from "./public-quote";

export const COLLECTOR_EXAMPLE_PRICE_CENTS = 30_000_000;
export const COLLECTOR_EXAMPLE_TERM_MONTHS = 37;
export const COLLECTOR_EXAMPLE_KM_PER_YEAR = BASE_KM_PER_YEAR;

/** Hypothetical end-of-term market values used only as illustrations. */
export const COLLECTOR_SCENARIO_VALUES = {
  higher: 36_000_000,
  unchanged: 30_000_000,
  /** Below the $156,000 residual so the down case shows a shortfall. */
  lower: 12_000_000,
} as const;

export type CollectorLeaseExample = {
  priceCents: number;
  downRate: number;
  downPaymentCents: number;
  capitalKeptFreeCents: number;
  termMonths: number;
  kmPerYear: number;
  apr: number;
  residualRate: number;
  residualCents: number;
  monthlyPaymentCents: number;
  paymentsTotalCents: number;
  buyoutAtTermCents: number;
  cashOutIfBoughtCents: number;
};

export function collectorLeaseExample(): CollectorLeaseExample {
  const priceCents = COLLECTOR_EXAMPLE_PRICE_CENTS;
  const downRate = defaultDownRateForPrice(priceCents);
  const settings = {
    termMonths: COLLECTOR_EXAMPLE_TERM_MONTHS,
    downPaymentRate: downRate,
    kmPerYear: COLLECTOR_EXAMPLE_KM_PER_YEAR,
  };
  const quote = calculatePublicLease(priceCents, settings);
  const buyoutAtTermCents = estimateBuyout(priceCents, quote.termMonths, {
    ...settings,
    baseInterestRate: PUBLIC_APR,
  });
  const paymentsTotalCents = quote.monthlyPaymentCents * quote.termMonths;
  const cashOutBeforeBuyoutCents = quote.downPaymentCents + paymentsTotalCents;
  return {
    priceCents,
    downRate,
    downPaymentCents: quote.downPaymentCents,
    capitalKeptFreeCents: priceCents - quote.downPaymentCents,
    termMonths: quote.termMonths,
    kmPerYear: quote.kmPerYear,
    apr: PUBLIC_APR,
    residualRate: quote.residualRate,
    residualCents: quote.residualCents,
    monthlyPaymentCents: quote.monthlyPaymentCents,
    paymentsTotalCents,
    buyoutAtTermCents,
    cashOutIfBoughtCents: cashOutBeforeBuyoutCents + buyoutAtTermCents,
  };
}
