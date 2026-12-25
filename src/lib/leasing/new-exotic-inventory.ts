/**
 * New-exotic landing inventory: brand + model matching, hero pick, and fallbacks.
 */
import { canonicalMake } from "./makes";
import { vehicleMatchesModel } from "./inventory-query";
import { screeningFromVehicle } from "./screening";
import { isPhotographedStudioTile } from "@/lib/imagine/thumb-source";
import {
  NEW_EXOTIC_BRANDS,
  brandName,
  type NewExoticBrandSlug,
} from "./new-exotic";

export const NEW_EXOTIC_MODELS: Record<NewExoticBrandSlug, readonly string[]> = {
  "rolls-royce": ["Cullinan", "Ghost", "Spectre", "Phantom"],
  ferrari: ["296", "Roma", "Purosangue", "12Cilindri", "SF90"],
  lamborghini: ["Revuelto", "Temerario", "Urus"],
  mclaren: ["Artura", "750S", "GTS"],
  "aston-martin": ["DB12", "Vantage", "DBX"],
  bentley: ["Continental GT", "Flying Spur", "Bentayga"],
  porsche: ["911 GT3", "911 GT3 RS", "911 Turbo S", "911 Carrera", "718 GT4 RS", "Taycan Turbo GT"],
  "g-wagon": ["G 63 AMG", "G 580 EQ", "G 550"],
};

export type NewExoticStockRule = "new" | "recent";

export type NewExoticStockCar = {
  id: string;
  year: number;
  make: string;
  model: string;
  trim?: string | null;
  slug?: string | null;
  mileage: number;
  price_cents: number;
  monthly_payment_cents: number;
  thumbnail_url?: string | null;
  thumbnail_source?: string | null;
  specs_json?: string | null;
  description?: string | null;
  dealer_listing_url?: string | null;
};

const MAKE_BY_SLUG: Record<NewExoticBrandSlug, string> = {
  mclaren: "McLaren",
  "aston-martin": "Aston Martin",
  "rolls-royce": "Rolls-Royce",
  ferrari: "Ferrari",
  lamborghini: "Lamborghini",
  bentley: "Bentley",
  porsche: "Porsche",
  "g-wagon": "Mercedes-Benz",
};

export function newExoticMakeName(brand: NewExoticBrandSlug): string {
  return MAKE_BY_SLUG[brand];
}

export function newExoticCurrentYear(now = new Date()): number {
  return now.getFullYear();
}

export function isNewExoticStock(
  car: { year: number; mileage: number },
  rule: NewExoticStockRule,
  year = newExoticCurrentYear(),
): boolean {
  const mileage = Number(car.mileage) || 0;
  const modelYear = Number(car.year) || 0;
  if (rule === "new") return modelYear >= year - 1 && mileage < 500;
  return modelYear >= year - 2 && mileage < 5000;
}

export function isGClassListing(car: {
  make?: string | null;
  model?: string | null;
  trim?: string | null;
}): boolean {
  if (canonicalMake(car.make || "") !== "Mercedes-Benz") return false;
  const hay = `${car.model || ""} ${car.trim || ""}`.toLowerCase();
  return (
    /\bg[\s-]?class\b/.test(hay) ||
    /\bg[\s-]?wagon\b/.test(hay) ||
    /\bg[\s-]?63\b/.test(hay) ||
    /\bg63\b/.test(hay) ||
    /\bg[\s-]?550\b/.test(hay) ||
    /\bg550\b/.test(hay) ||
    /\bg[\s-]?580\b/.test(hay) ||
    /\bg580\b/.test(hay)
  );
}

export function carMatchesBrand(
  car: { make: string; model?: string | null; trim?: string | null },
  brand: NewExoticBrandSlug,
): boolean {
  if (brand === "g-wagon") return isGClassListing(car);
  return canonicalMake(car.make) === newExoticMakeName(brand);
}

function modelKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function parseNewExoticModel(
  raw: string | null | undefined,
  brand?: NewExoticBrandSlug | "",
): { brand: NewExoticBrandSlug; model: string } | null {
  const text = String(raw || "").trim();
  if (!text) return null;
  const hay = modelKey(text);
  const brands = brand ? NEW_EXOTIC_BRANDS.filter((item) => item.slug === brand) : NEW_EXOTIC_BRANDS;
  let best: { brand: NewExoticBrandSlug; model: string; size: number } | null = null;
  for (const item of brands) {
    for (const model of NEW_EXOTIC_MODELS[item.slug]) {
      const key = modelKey(model);
      if (!key) continue;
      if (hay === key || hay.includes(key)) {
        if (!best || key.length > best.size) best = { brand: item.slug, model, size: key.length };
      }
    }
  }
  return best ? { brand: best.brand, model: best.model } : null;
}

export function carMatchesModel(car: NewExoticStockCar, model: string): boolean {
  if (vehicleMatchesModel(car, model)) return true;
  const want = modelKey(model);
  if (!want) return false;
  const hay = modelKey(`${car.model} ${car.trim || ""}`);
  if (hay.includes(want)) return true;
  const wantTokens = model.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const hayTokens = `${car.model} ${car.trim || ""}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return wantTokens.length > 0 && wantTokens.every((token) => hayTokens.includes(token) || hay.includes(token));
}

export function pickNewExoticHero<T extends NewExoticStockCar>(cars: T[]): T | null {
  if (!cars.length) return null;
  return [...cars].sort((a, b) => {
    const studio = Number(isPhotographedStudioTile(b)) - Number(isPhotographedStudioTile(a));
    if (studio) return studio;
    const tierA =
      Number(screeningFromVehicle(b).tier === "A") - Number(screeningFromVehicle(a).tier === "A");
    if (tierA) return tierA;
    return b.price_cents - a.price_cents || a.id.localeCompare(b.id);
  })[0]!;
}

export function sortNewExoticGrid<T extends { price_cents: number; id: string }>(cars: T[]): T[] {
  return [...cars].sort((a, b) => b.price_cents - a.price_cents || a.id.localeCompare(b.id));
}

export type NewExoticLandingSelection<T extends NewExoticStockCar> = {
  brand: NewExoticBrandSlug | "";
  model: string;
  rule: NewExoticStockRule | "none";
  cars: T[];
  hero: T | null;
  count: number;
  fromMonthlyCents: number;
  brandCounts: Record<NewExoticBrandSlug, number>;
};

export function selectNewExoticLanding<T extends NewExoticStockCar>(input: {
  cars: T[];
  brand?: NewExoticBrandSlug | "";
  model?: string;
  year?: number;
}): NewExoticLandingSelection<T> {
  const year = input.year ?? newExoticCurrentYear();
  const brand = input.brand || "";
  const model = String(input.model || "").trim();
  const brandCounts = Object.fromEntries(
    NEW_EXOTIC_BRANDS.map((item) => [
      item.slug,
      input.cars.filter((car) => carMatchesBrand(car, item.slug) && isNewExoticStock(car, "new", year)).length,
    ]),
  ) as Record<NewExoticBrandSlug, number>;

  const pool = brand ? input.cars.filter((car) => carMatchesBrand(car, brand)) : input.cars.filter((car) =>
    NEW_EXOTIC_BRANDS.some((item) => carMatchesBrand(car, item.slug)),
  );

  const pick = (rule: NewExoticStockRule, modelName: string) => {
    const stock = pool.filter((car) => isNewExoticStock(car, rule, year));
    const scoped = modelName ? stock.filter((car) => carMatchesModel(car, modelName)) : stock;
    return scoped;
  };

  let rule: NewExoticStockRule | "none" = "none";
  let cars: T[] = [];
  if (model) {
    cars = pick("new", model);
    if (cars.length) rule = "new";
  }
  if (!cars.length) {
    cars = pick("new", "");
    if (cars.length) rule = "new";
  }
  if (!cars.length) {
    cars = model ? pick("recent", model) : [];
    if (!cars.length) cars = pick("recent", "");
    if (cars.length) rule = "recent";
  }

  const sorted = sortNewExoticGrid(cars);
  const monthlies = sorted.map((car) => car.monthly_payment_cents).filter((n) => n > 0);
  return {
    brand,
    model: rule !== "none" && model && sorted.some((car) => carMatchesModel(car, model)) ? model : "",
    rule,
    cars: sorted,
    hero: pickNewExoticHero(sorted),
    count: sorted.length,
    fromMonthlyCents: monthlies.length ? Math.min(...monthlies) : 0,
    brandCounts,
  };
}

export function newExoticBrandLabel(brand: NewExoticBrandSlug | ""): string {
  return brand ? brandName(brand) : "";
}
