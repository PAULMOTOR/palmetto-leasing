/**
 * Shopper tax province. Never inferred from IP, geolocation, locale, or dealer.
 * Empty until the visitor chooses one. Remembered for this browser tab session.
 */
import { LEASE_PROVINCES } from "./tax";

export const SHOPPER_PROVINCE_KEY = "palmetto.shopperTaxProvince";

export function isLeaseProvince(code: string | null | undefined): boolean {
  const value = (code || "").trim().toUpperCase();
  return LEASE_PROVINCES.some((p) => p.code === value);
}

export function readShopperProvince(): string {
  if (typeof sessionStorage === "undefined") return "";
  try {
    const raw = sessionStorage.getItem(SHOPPER_PROVINCE_KEY) || "";
    return isLeaseProvince(raw) ? raw.trim().toUpperCase() : "";
  } catch {
    return "";
  }
}

export function writeShopperProvince(code: string): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const value = code.trim().toUpperCase();
    if (!isLeaseProvince(value)) {
      sessionStorage.removeItem(SHOPPER_PROVINCE_KEY);
      return;
    }
    sessionStorage.setItem(SHOPPER_PROVINCE_KEY, value);
  } catch {
    /* private mode / blocked storage */
  }
}
