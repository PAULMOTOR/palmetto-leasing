/**
 * Consumer brand constants. Confirm the legal lessor name before merge,
 * then swap LEGAL_LESSOR_LINE. Consumer Paul Motor mentions are limited to
 * the muted header attribution and the footer legal-lessor line.
 */
export const BRAND_NAME = "Palmetto";

export const BRAND_TAGLINE = "Buy from your dealer. Lease through Palmetto.";

/** Understated header attribution. Not a logo lockup. */
export const POWERED_BY_LINE = "Powered by Paul Motor Leasing";

/** Exact legal-lessor sentence for the site footer. */
export const LEGAL_LESSOR_LINE = "Leases are provided by Paul Motor Leasing";

export const HOME_DIRECTIONS = ["ledger", "statement", "exchange"] as const;
export type HomeDirectionId = (typeof HOME_DIRECTIONS)[number];

export const HOME_DIRECTION_META: Record<
  HomeDirectionId,
  { name: string; summary: string }
> = {
  ledger: {
    name: "Ledger",
    summary:
      "Private-bank homepage: ink hero, live payment first, quote desk, then a dealer-credited marketplace.",
  },
  statement: {
    name: "Statement",
    summary:
      "Ivory editorial homepage: the monthly payment as a financial statement, quote beneath, inventory as a quiet catalog.",
  },
  exchange: {
    name: "Exchange",
    summary:
      "Split finance desk: quote controls on the left, dealer-credited inventory on the right.",
  },
};

export function isHomeDirection(value: string): value is HomeDirectionId {
  return (HOME_DIRECTIONS as readonly string[]).includes(value);
}

export function offeredBy(dealerName: string | null | undefined): string {
  const name = (dealerName || "").trim();
  return name ? `Offered by ${name}` : "Offered by partner dealer";
}
