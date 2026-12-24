/**
 * Shopper tax province. Never inferred from IP, geolocation, locale, or dealer.
 * Empty until the visitor chooses one. Remembered in this browser (localStorage).
 * Public CRM handoff always uses a 2-letter code — never a full name, never slice(0, 2).
 */
import { LEASE_PROVINCES } from "./tax";

export const SHOPPER_PROVINCE_KEY = "palmetto.shopperTaxProvince";

const NAME_TO_CODE: Record<string, string> = {
  ALBERTA: "AB",
  "BRITISH COLUMBIA": "BC",
  "B.C.": "BC",
  BC: "BC",
  MANITOBA: "MB",
  "NEW BRUNSWICK": "NB",
  "NEWFOUNDLAND AND LABRADOR": "NL",
  NEWFOUNDLAND: "NL",
  "NOVA SCOTIA": "NS",
  "NORTHWEST TERRITORIES": "NT",
  NUNAVUT: "NU",
  ONTARIO: "ON",
  "PRINCE EDWARD ISLAND": "PE",
  PEI: "PE",
  QUEBEC: "QC",
  QUÉBEC: "QC",
  SASKATCHEWAN: "SK",
  YUKON: "YT",
};

/** Uppercase 2-letter code, or "" if the value is missing or not a Canadian province/territory. */
export function normalizeShopperProvince(raw: string | null | undefined): string {
  const value = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  if (!value) return "";
  if (LEASE_PROVINCES.some((p) => p.code === value)) return value;
  const fromName = NAME_TO_CODE[value];
  if (fromName) return fromName;
  const fromLabel = LEASE_PROVINCES.find((p) => p.label.toUpperCase() === value);
  return fromLabel?.code || "";
}

export function isLeaseProvince(code: string | null | undefined): boolean {
  return Boolean(normalizeShopperProvince(code));
}

function readStoredProvince(): string {
  if (typeof localStorage !== "undefined") {
    try {
      const saved = normalizeShopperProvince(localStorage.getItem(SHOPPER_PROVINCE_KEY));
      if (saved) return saved;
    } catch {
      /* private mode / blocked storage */
    }
  }
  if (typeof sessionStorage !== "undefined") {
    try {
      return normalizeShopperProvince(sessionStorage.getItem(SHOPPER_PROVINCE_KEY));
    } catch {
      return "";
    }
  }
  return "";
}

export function readShopperProvince(): string {
  return readStoredProvince();
}

export function writeShopperProvince(code: string): void {
  const value = normalizeShopperProvince(code);
  if (typeof localStorage !== "undefined") {
    try {
      if (!value) localStorage.removeItem(SHOPPER_PROVINCE_KEY);
      else localStorage.setItem(SHOPPER_PROVINCE_KEY, value);
    } catch {
      /* private mode / blocked storage */
    }
  }
  if (typeof sessionStorage !== "undefined") {
    try {
      if (!value) sessionStorage.removeItem(SHOPPER_PROVINCE_KEY);
      else sessionStorage.setItem(SHOPPER_PROVINCE_KEY, value);
    } catch {
      /* private mode / blocked storage */
    }
  }
}
