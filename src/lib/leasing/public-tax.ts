/**
 * Public quote tax. Applied only after the shopper picks a province.
 * Uses the same statutory rates as the dealer desk (`tax.ts`).
 */
import { taxOnAmount } from "./tax";
import { isLeaseProvince } from "./shopper-province";

export type PublicTaxQuote = {
  province: string;
  taxLabel: string;
  monthlyTaxCents: number;
  monthlyAllInCents: number;
  lines: { name: string; amountCents: number }[];
};

export function publicTaxOnMonthly(
  monthlyBeforeTaxCents: number,
  priceCents: number,
  province: string,
): PublicTaxQuote | null {
  if (!isLeaseProvince(province)) return null;
  const monthly = Math.max(0, monthlyBeforeTaxCents) / 100;
  const taxed = taxOnAmount(monthly, province, { trv: Math.max(0, priceCents) / 100 });
  return {
    province: province.trim().toUpperCase(),
    taxLabel: taxed.label,
    monthlyTaxCents: Math.round(taxed.total * 100),
    monthlyAllInCents: Math.round((monthly + taxed.total) * 100),
    lines: taxed.lines.map((line) => ({
      name: line.name,
      amountCents: Math.round(line.amount * 100),
    })),
  };
}
