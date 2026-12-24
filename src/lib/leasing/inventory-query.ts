/**
 * Shopper keyword and model matching.
 * Numeric queries such as 812 / 911 stay strings and match title, model,
 * version, and trim — never mileage, price, or VIN.
 */
import { parseSpecs } from "./types";
import { resolveVehicleModel, vehicleDisplayTitle } from "./vehicle-label";

export type SearchableVehicle = {
  year?: number | string | null;
  make?: string | null;
  model?: string | null;
  trim?: string | null;
  slug?: string | null;
  description?: string | null;
  dealer_listing_url?: string | null;
  title?: string | null;
  version?: string | null;
  specs_json?: string | null;
  specs?: { version?: string | null; [key: string]: string | undefined | null } | null;
};

const YEAR_MIN = 1900;
const YEAR_MAX = 2100;

export function searchParamText(value: unknown, max = 80): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    const text = String(value).trim();
    return text ? text.slice(0, max) : undefined;
  }
  if (typeof value === "string" && value.trim()) return value.trim().slice(0, max);
  return undefined;
}

export function tokenizeSearch(raw: string | null | undefined): string[] {
  return String(raw || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function normalizeModelKey(raw: string | null | undefined): string {
  return tokenizeSearch(raw).join("");
}

function vehicleVersion(vehicle: SearchableVehicle): string {
  const explicit = String(vehicle.version || vehicle.specs?.version || "").trim();
  if (explicit) return explicit;
  if (!vehicle.specs_json) return "";
  try {
    return String(parseSpecs(vehicle.specs_json).version || "").trim();
  } catch {
    return "";
  }
}

export function vehicleSearchFields(vehicle: SearchableVehicle): string[] {
  const title = String(vehicle.title || "").trim() || vehicleDisplayTitle(vehicle);
  const model = resolveVehicleModel(vehicle);
  const version = vehicleVersion(vehicle);
  const trim = String(vehicle.trim || "").trim();
  return [title, model, version, trim].filter(Boolean);
}

function tokenMatchesHaystack(token: string, haystackTokens: string[]): boolean {
  return haystackTokens.some((part) => part === token || part.startsWith(token));
}

export function isYearSearchToken(token: string): boolean {
  if (!/^\d{4}$/.test(token)) return false;
  const year = Number(token);
  return year >= YEAR_MIN && year <= YEAR_MAX;
}

export function vehicleMatchesQuery(vehicle: SearchableVehicle, rawQuery: string | null | undefined): boolean {
  const query = String(rawQuery || "").trim();
  if (!query) return true;
  const queryTokens = tokenizeSearch(query);
  if (!queryTokens.length) return true;

  const haystackTokens = vehicleSearchFields(vehicle).flatMap((field) => tokenizeSearch(field));
  const year = Number(vehicle.year);

  return queryTokens.every((token) => {
    if (tokenMatchesHaystack(token, haystackTokens)) return true;
    return isYearSearchToken(token) && Number.isFinite(year) && year === Number(token);
  });
}

export function vehicleMatchesModel(
  vehicle: SearchableVehicle,
  rawModel: string | number | null | undefined,
): boolean {
  const want = String(rawModel ?? "").trim();
  if (!want) return true;
  const model = resolveVehicleModel(vehicle);
  const wantKey = normalizeModelKey(want);
  if (!wantKey) return true;
  if (normalizeModelKey(model) === wantKey) return true;
  const modelTokens = tokenizeSearch(model);
  const wantTokens = tokenizeSearch(want);
  if (!wantTokens.length) return true;
  if (modelTokens.length >= wantTokens.length) {
    const head = modelTokens.slice(0, wantTokens.length).join("");
    if (head === wantKey) return true;
  }
  return modelTokens[0] === wantTokens[0] && wantTokens.length === 1;
}
