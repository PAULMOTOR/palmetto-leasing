import { listingIsConvertedUsd, usdCadFootnote } from "@/lib/leasing/usd-cad";
import { shopperLocale } from "@/lib/leasing/shopper-lang";
import type { Vehicle } from "@/lib/leasing/types";

export function usdCadPriceSuffix(vehicle: Pick<Vehicle, "price_usd_cents" | "fx_rate" | "model" | "trim" | "slug" | "description" | "currency" | "dealer_listing_url" | "year" | "make">): string {
  return listingIsConvertedUsd(vehicle) ? "*" : "";
}

export function UsdCadNote({
  vehicle,
  className = "",
}: {
  vehicle: Vehicle;
  className?: string;
}) {
  if (!listingIsConvertedUsd(vehicle)) return null;
  const note = usdCadFootnote(vehicle, shopperLocale());
  if (!note) return null;
  return (
    <p className={`mt-1 max-w-[36rem] text-[10px] leading-snug text-fg-subtle ${className}`.trim()}>
      {note}
    </p>
  );
}
