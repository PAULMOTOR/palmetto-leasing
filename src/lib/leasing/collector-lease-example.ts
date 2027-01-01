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

export const COLLECTOR_EXAMPLE_PRICE_CENTS = 50_000_000;
export const COLLECTOR_EXAMPLE_TERM_MONTHS = 37;
export const COLLECTOR_EXAMPLE_KM_PER_YEAR = BASE_KM_PER_YEAR;

export const COLLECTOR_END_VALUES = {
  up: 70_000_000,
  flat: 50_000_000,
  down: 40_000_000,
} as const;

export type CollectorEndValueId = keyof typeof COLLECTOR_END_VALUES;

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
  totalInterestCents: number;
  buyoutAtTermCents: number;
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
    totalInterestCents: paymentsTotalCents - quote.depreciationCents,
    buyoutAtTermCents,
  };
}

/** Monthly compounding; payment withdrawn after that month's interest. */
export function investedBalanceAfterPayments(input: {
  startDollars: number;
  annualRate: number;
  monthlyPayment: number;
  months: number;
}): number {
  let balance = input.startDollars;
  const monthlyRate = input.annualRate / 12;
  for (let month = 0; month < input.months; month++) {
    balance = balance * (1 + monthlyRate) - input.monthlyPayment;
  }
  return balance;
}

export function collectorCaseOutcome(input: {
  annualRate: number;
  endValueCents: number;
  example?: CollectorLeaseExample;
}): {
  cashEndCents: number;
  leaseEndCents: number;
  deltaCents: number;
  investedEndDollars: number;
} {
  const example = input.example ?? collectorLeaseExample();
  const investedEndDollars = investedBalanceAfterPayments({
    startDollars: example.capitalKeptFreeCents / 100,
    annualRate: input.annualRate,
    monthlyPayment: example.monthlyPaymentCents / 100,
    months: example.termMonths,
  });
  const cashEndCents = input.endValueCents;
  const leaseEndCents = Math.round(investedEndDollars * 100) + input.endValueCents - example.buyoutAtTermCents;
  return {
    cashEndCents,
    leaseEndCents,
    deltaCents: leaseEndCents - cashEndCents,
    investedEndDollars,
  };
}

export function collectorCaseSeries(input: {
  annualRate: number;
  endValueCents: number;
  example?: CollectorLeaseExample;
}): Array<{ month: number; cash: number; lease: number }> {
  const example = input.example ?? collectorLeaseExample();
  const settings = {
    termMonths: example.termMonths,
    downPaymentRate: example.downRate,
    kmPerYear: example.kmPerYear,
    baseInterestRate: example.apr,
  };
  const points: Array<{ month: number; cash: number; lease: number }> = [];
  let balance = example.capitalKeptFreeCents / 100;
  const monthlyRate = input.annualRate / 12;
  const payment = example.monthlyPaymentCents / 100;
  for (let month = 0; month <= example.termMonths; month++) {
    const carCents = Math.round(
      example.priceCents + ((input.endValueCents - example.priceCents) * month) / example.termMonths,
    );
    const buyoutCents = estimateBuyout(example.priceCents, month, settings);
    points.push({
      month,
      cash: carCents / 100,
      lease: balance + carCents / 100 - buyoutCents / 100,
    });
    if (month < example.termMonths) {
      balance = balance * (1 + monthlyRate) - payment;
    }
  }
  return points;
}
