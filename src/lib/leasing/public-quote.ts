/**
 * Public D2C lease quote. Residual, down, and km still follow the Palmetto
 * program schedule in `calculateLease`. The monthly payment itself comes from
 * the CRM engine (`quoteCrm` / Excel PMT) at 7.99% APR, pre-tax.
 *
 * Dealer desk continues to call `quoteCrm` directly with provincial tax.
 */
import {
  calculateLease,
  DESK_DEFAULT_APR,
  type LeaseQuote,
  type QuoteSettings,
} from "./calc";
import { quoteCrm } from "./crm-quote";

export const PUBLIC_APR = DESK_DEFAULT_APR;
export const PUBLIC_APR_PCT = 7.99;
export const PLUS_APPLICABLE_TAX = "plus applicable tax";

export function calculatePublicLease(
  priceCents: number,
  settings: Partial<QuoteSettings> = {},
): LeaseQuote {
  const structured = calculateLease(priceCents, {
    ...settings,
    baseInterestRate: PUBLIC_APR,
  });
  const crm = quoteCrm({
    cost: structured.priceCents / 100,
    cashDown: structured.downPaymentCents / 100,
    residual: structured.residualCents / 100,
    annualRate: PUBLIC_APR,
    term: structured.termMonths,
    // Pre-tax monthly does not depend on province. Leave blank — never assume QC.
    province: "",
  });
  const monthlyPaymentCents = Math.round(crm.monthlyBeforeTax * 100);
  const depMonthly = Math.round(
    structured.depreciationCents / Math.max(1, structured.termMonths),
  );
  return {
    ...structured,
    baseInterestRate: PUBLIC_APR,
    monthlyPaymentCents,
    financeChargeCents: Math.max(0, monthlyPaymentCents - depMonthly),
  };
}
