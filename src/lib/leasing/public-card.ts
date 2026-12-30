/**
 * Public shopper card payload. Internal render/QC metadata stays on the server.
 */
import { parseSpecs, type Vehicle, type VehicleCard, type VehicleSpecs } from "./types";

export const PUBLIC_SPEC_KEYS = [
  "engine",
  "transmission",
  "drivetrain",
  "horsepower",
  "fuel",
  "seats",
  "doors",
  "version",
] as const;

export type PublicSpecKey = (typeof PUBLIC_SPEC_KEYS)[number];

const PUBLIC_SPEC_SET = new Set<string>(PUBLIC_SPEC_KEYS);

export function publicSpecs(
  specs: VehicleSpecs | Record<string, string | undefined> | null | undefined,
): VehicleSpecs {
  const next: VehicleSpecs = {};
  if (!specs) return next;
  for (const key of PUBLIC_SPEC_KEYS) {
    const value = specs[key];
    if (typeof value === "string" && value.trim()) next[key] = value;
  }
  return next;
}

export function publicSpecsFromJson(json: string | null | undefined): VehicleSpecs {
  return publicSpecs(parseSpecs(json || "{}"));
}

export function isInternalSpecKey(key: string): boolean {
  return !PUBLIC_SPEC_SET.has(key);
}

/** Fields the inventory cards, filters, quote sheet, and buy panel actually read. */
export function toPublicVehicleCard(
  row: Vehicle & {
    dealer_name?: string;
    dealer_city?: string;
    dealer_province?: string;
    gallery_allowed?: boolean;
    monthly_payment_cents: number;
    photos: string[];
    thumbnail_url: string;
    specs?: VehicleSpecs;
  },
): VehicleCard {
  return {
    id: row.id,
    dealership_id: row.dealership_id,
    external_id: "",
    slug: row.slug,
    year: Number(row.year),
    make: row.make,
    model: row.model,
    trim: row.trim || "",
    body_style: row.body_style || "",
    exterior_color: row.exterior_color || "",
    interior_color: row.interior_color || "",
    mileage: Number(row.mileage),
    price_cents: Number(row.price_cents),
    currency: row.currency || "CAD",
    price_usd_cents: row.price_usd_cents == null ? null : Number(row.price_usd_cents),
    fx_rate: row.fx_rate == null ? null : Number(row.fx_rate),
    fx_date: row.fx_date ?? null,
    vin: row.vin ?? null,
    stock_number: null,
    description: row.description || "",
    specs_json: "",
    thumbnail_url: row.thumbnail_url,
    photo_urls: "",
    dealer_listing_url: row.dealer_listing_url || "",
    status: "active",
    is_premium: Boolean(row.is_premium),
    first_seen_at: "",
    last_seen_at: "",
    removed_at: null,
    dealer_name: row.dealer_name,
    dealer_city: row.dealer_city,
    dealer_province: row.dealer_province,
    gallery_allowed: row.gallery_allowed !== false,
    monthly_payment_cents: Number(row.monthly_payment_cents) || 0,
    specs: publicSpecs(row.specs ?? parseSpecs(row.specs_json || "{}")),
    photos: row.photos || [],
  };
}
