/**
 * Palmetto inventory screening — owner-approved Dec 24, 2026,
 * with owner follow-up decisions on the same day.
 * Maps a listing to Tier A, Tier B, excluded, or unknown.
 * Unknown fails closed on the shopper grid.
 *
 * Precedence:
 * 1. Tier A (including Pininfarina, Czinger, Singer / Porsche reimagined by Singer)
 * 2. Mercedes-Maybach → Tier B at any price
 * 3. Mercedes-Benz / AMG / Maybach at $250,000 CAD or more → Tier B
 *    (overrides GLS, GLE, S-Class, standard G 63, AMG GT 4-door)
 * 4. Exclusions, including those Mercedes models below $250,000
 * 5. Remaining Tier B
 * 6. Unknown
 */
import { canonicalMake } from "./makes";
import {
  cleanNamePart,
  isPlaceholderModel,
  resolveVehicleModel,
  vehicleDisplayTitle,
} from "./vehicle-label";

export const SHOPPER_MIN_PRICE_CENTS = 150_000_00;
export const MERCEDES_ALLOW_MIN_CENTS = 250_000_00;

export type ScreeningTier = "A" | "B" | "excluded" | "unknown";

export type ScreeningInput = {
  year?: number | string | null;
  make?: string | null;
  model?: string | null;
  trim?: string | null;
  title?: string | null;
  slug?: string | null;
  description?: string | null;
  dealer_listing_url?: string | null;
  transmission?: string | null;
  specs_json?: string | null;
  specs?: { transmission?: string | null } | null;
  price_cents?: number | string | null;
};

export type ScreeningResult = {
  tier: ScreeningTier;
  reason: string;
  shopperEligible: boolean;
};

type Ctx = {
  year: number | null;
  make: string;
  makeKey: string;
  model: string;
  trim: string;
  title: string;
  hay: string;
  transmission: string;
  priceCents: number | null;
};

function yearOf(raw: number | string | null | undefined): number | null {
  const n = typeof raw === "number" ? raw : Number(String(raw || "").trim());
  return Number.isFinite(n) && n >= 1900 && n <= 2100 ? n : null;
}

function priceOf(raw: number | string | null | undefined): number | null {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

function transmissionOf(input: ScreeningInput): string {
  const direct = String(input.transmission || input.specs?.transmission || "").trim();
  if (direct && !/^[-—–]$/.test(direct)) return direct;
  if (input.specs_json) {
    try {
      const specs = JSON.parse(input.specs_json) as { transmission?: string };
      const t = String(specs.transmission || "").trim();
      if (t && !/^[-—–]$/.test(t)) return t;
    } catch {
      /* ignore */
    }
  }
  return "";
}

/** Fold dealer punctuation so "G 63", "G-Class", and "4x4²" match the same rules. */
export function normalizeScreeningText(raw: string | null | undefined): string {
  return String(raw || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/²/g, "2")
    .replace(/³/g, "3")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function has(hay: string, re: RegExp): boolean {
  return re.test(hay);
}

function makeKeyOf(make: string): string {
  const compact = canonicalMake(make)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  if (compact.includes("mercedes") || compact === "amg" || compact === "maybach" || compact === "mercedesamg") {
    return "mercedes";
  }
  if (compact.includes("pininfarina")) return "pininfarina";
  if (compact.includes("czinger")) return "czinger";
  if (compact.includes("singer")) return "singer";
  if (compact.includes("rolls")) return "rollsroyce";
  if (compact.includes("aston")) return "astonmartin";
  if (compact.includes("landrover") || compact.includes("rangerover")) return "landrover";
  if (compact.includes("alfa")) return "alfaromeo";
  if (compact === "chevy" || compact === "chevrolet") return "chevrolet";
  return compact;
}

function isManualTransmission(transmission: string, hay: string): boolean {
  const t = normalizeScreeningText(transmission);
  if (t) {
    if (/\b(auto|automatic|dct|pdk|dual clutch|dualclutch|tiptronic|tronic|semi auto|semiauto)\b/.test(t)) {
      return false;
    }
    if (/\b(manual|stick|gated|6 speed manual|7 speed manual|6mt|7mt)\b/.test(t) || t === "mt") {
      return true;
    }
  }
  return /\b(manual|gated 6|6 speed manual|7 speed manual|stick shift)\b/.test(hay);
}

function buildCtx(input: ScreeningInput): Ctx {
  const year = yearOf(input.year);
  const make = canonicalMake(cleanNamePart(input.make) || "");
  const resolvedModel = resolveVehicleModel(input);
  const model = resolvedModel || cleanNamePart(input.model);
  const trim = cleanNamePart(input.trim);
  const title =
    cleanNamePart(input.title) ||
    vehicleDisplayTitle({
      year,
      make,
      model: input.model,
      trim: input.trim,
      slug: input.slug,
      description: input.description,
      dealer_listing_url: input.dealer_listing_url,
    });
  const bits = [year, make, model, input.model, trim, title, input.slug];
  if (isPlaceholderModel(input.model) || !resolvedModel) {
    bits.push(input.description);
  }
  const hay = normalizeScreeningText(bits.filter(Boolean).join(" "));
  return {
    year,
    make,
    makeKey: makeKeyOf(make || hay),
    model,
    trim,
    title,
    hay,
    transmission: transmissionOf(input),
    priceCents: priceOf(input.price_cents),
  };
}

function result(tier: ScreeningTier, reason: string, priceCents: number | null): ScreeningResult {
  const overFloor = priceCents != null && priceCents > SHOPPER_MIN_PRICE_CENTS;
  return {
    tier,
    reason,
    shopperEligible: overFloor && (tier === "A" || tier === "B"),
  };
}

function porscheTierA(ctx: Ctx): string | null {
  const h = ctx.hay;
  if (has(h, /\bcarrera gt\b/)) return "Porsche Carrera GT";
  if (has(h, /\b918\b/)) return "Porsche 918";
  if (has(h, /\b959\b/)) return "Porsche 959";
  if (has(h, /\bgt2 rs\b/) || has(h, /\bgt2rs\b/)) return "Porsche GT2 RS";
  if (has(h, /\bgt3 rs\b/) || has(h, /\bgt3rs\b/)) return "Porsche GT3 RS";
  if (has(h, /\bgt3 touring\b/) || (has(h, /\bgt3\b/) && has(h, /\btouring\b/))) {
    return "Porsche GT3 Touring";
  }
  if (has(h, /\bgt3\b/)) return "Porsche GT3";
  if (has(h, /\bgt4 rs\b/) || has(h, /\bgt4rs\b/)) return "Porsche GT4 RS";
  if (has(h, /\bgt4\b/)) return "Porsche GT4";
  if (has(h, /\bspyder rs\b/)) return "Porsche Spyder RS";
  if (has(h, /\b718\b/) && has(h, /\bspyder\b/)) return "Porsche 718 Spyder";
  if (has(h, /\bs t\b/) && has(h, /\b911\b/)) return "Porsche 911 S/T";
  if (has(h, /\bsport classic\b/)) return "Porsche Sport Classic";
  if (has(h, /\bspeedster\b/) && (has(h, /\b911\b/) || ctx.makeKey === "porsche")) return "Porsche Speedster";
  if (has(h, /\bdakar\b/)) return "Porsche 911 Dakar";
  if (has(h, /\b911 r\b/) && !has(h, /\b911 rs\b/) && !has(h, /\bcarrera\b/)) return "Porsche 911 R";
  if (isPorsche911(ctx) && ctx.year != null && ctx.year <= 1998) return "Air-cooled Porsche 911 (1998 or older)";
  if (has(h, /\b(930|964|993)\b/) && ctx.year != null && ctx.year <= 1998) {
    return "Air-cooled Porsche 911 (1998 or older)";
  }
  return null;
}

function isPorsche911(ctx: Ctx): boolean {
  return has(ctx.hay, /\b911\b/) || has(ctx.hay, /\b(930|964|993|996|997|991|992)\b/);
}

function isPorsche718Family(ctx: Ctx): boolean {
  return (
    has(ctx.hay, /\b718\b/) ||
    has(ctx.hay, /\bcayman\b/) ||
    has(ctx.hay, /\bboxster\b/)
  );
}

function ferrariTierA(ctx: Ctx): string | null {
  const h = ctx.hay;
  if (has(h, /\b12 ?cilindri\b/)) return "Ferrari 12Cilindri";
  if (has(h, /\blaferrari\b/) || has(h, /\bla ferrari\b/)) return "Ferrari LaFerrari";
  if (has(h, /\bdaytona sp3\b/) || has(h, /\bsp3\b/)) return "Ferrari Daytona SP3";
  if (has(h, /\b812\b/)) return "Ferrari 812";
  if (has(h, /\bf12\b/) || has(h, /\btdf\b/)) return "Ferrari F12/tdf";
  if (has(h, /\b599\b/)) return "Ferrari 599";
  if (has(h, /\b575\b/)) return "Ferrari 575";
  if (has(h, /\b550\b/) && !has(h, /\b5500\b/)) return "Ferrari 550";
  if (has(h, /\b458 speciale\b/) || has(h, /\b458 speciale a\b/)) return "Ferrari 458 Speciale";
  if (has(h, /\b430 scuderia\b/) || has(h, /\bscuderia\b/) || has(h, /\b16m\b/)) return "Ferrari 430 Scuderia/16M";
  if (has(h, /\b488 pista\b/)) return "Ferrari 488 Pista";
  if (has(h, /\bsf90 xx\b/) || has(h, /\bsf90xx\b/)) return "Ferrari SF90 XX";
  if (has(h, /\bchallenge stradale\b/)) return "Ferrari Challenge Stradale";
  if (has(h, /\benzo\b/)) return "Ferrari Enzo";
  if (has(h, /\bf40\b/)) return "Ferrari F40";
  if (has(h, /\bf50\b/)) return "Ferrari F50";
  if (has(h, /\bmonza\b/)) return "Ferrari Monza";
  if (has(h, /\bicona\b/)) return "Ferrari Icona";
  if (isManualTransmission(ctx.transmission, h)) return "Manual Ferrari";
  if (ctx.year != null && ctx.year <= 2009) return "Ferrari from 2009 or earlier";
  return null;
}

function lamborghiniTierA(ctx: Ctx): string | null {
  const h = ctx.hay;
  if (has(h, /\baventador\b/) && has(h, /\b(svj|ultimae|sv)\b/)) {
    if (has(h, /\bsvj\b/)) return "Lamborghini Aventador SVJ";
    if (has(h, /\bultimae\b/)) return "Lamborghini Aventador Ultimae";
    return "Lamborghini Aventador SV";
  }
  if (has(h, /\bhuracan\b/) || has(h, /\bhuracán\b/)) {
    if (has(h, /\bsto\b/)) return "Lamborghini Huracán STO";
    if (has(h, /\btecnica\b/)) return "Lamborghini Huracán Tecnica";
    if (has(h, /\bperformante\b/)) return "Lamborghini Huracán Performante";
    if (has(h, /\bsterrato\b/)) return "Lamborghini Huracán Sterrato";
  }
  if (has(h, /\brevuelto\b/)) return "Lamborghini Revuelto";
  if (has(h, /\bcountach\b/)) return "Lamborghini Countach";
  if (has(h, /\bdiablo\b/)) return "Lamborghini Diablo";
  if (has(h, /\bmurcielago\b/)) return "Lamborghini Murciélago";
  if (has(h, /\bmiura\b/)) return "Lamborghini Miura";
  if (ctx.year != null && ctx.year <= 2010) return "Lamborghini from 2010 or earlier";
  return null;
}

function mclarenTierA(ctx: Ctx): string | null {
  const h = ctx.hay;
  if (has(h, /\bsenna\b/)) return "McLaren Senna";
  if (has(h, /\bspeedtail\b/)) return "McLaren Speedtail";
  if (has(h, /\belva\b/)) return "McLaren Elva";
  if (has(h, /\bp1\b/)) return "McLaren P1";
  if (has(h, /\bf1\b/) && !has(h, /\bf1 1\b/)) return "McLaren F1";
  if (has(h, /\b600lt\b/)) return "McLaren 600LT";
  if (has(h, /\b675lt\b/)) return "McLaren 675LT";
  if (has(h, /\b765lt\b/)) return "McLaren 765LT";
  return null;
}

function mercedesTierA(ctx: Ctx): string | null {
  const h = ctx.hay;
  if (has(h, /\bsls\b/)) return "Mercedes-Benz SLS AMG";
  if (has(h, /\bslr\b/)) return "Mercedes-Benz SLR";
  if (has(h, /\bamg one\b/) || has(h, /\bone hypercar\b/) || (has(h, /\bamg\b/) && has(h, /\bone\b/) && !has(h, /\bgle\b/))) {
    return "Mercedes-AMG ONE";
  }
  if (has(h, /\bblack series\b/) && (has(h, /\bamg gt\b/) || has(h, /\bgt\b/))) {
    return "Mercedes-AMG GT Black Series";
  }
  if (isGClass4x4(h)) return "Mercedes-Benz G-Class 4x4²";
  return null;
}

function isGClass4x4(hay: string): boolean {
  return (
    has(hay, /\b4x4 2\b/) ||
    has(hay, /\b4x42\b/) ||
    has(hay, /\b4x4 squared\b/) ||
    (has(hay, /\b4x4\b/) && has(hay, /\b(g class|gclass|g wagon|g wagen|g500|g 500|g550|g 550)\b/) && has(hay, /\b2\b/))
  );
}

function isStandardG63(hay: string): boolean {
  if (isGClass4x4(hay)) return false;
  return has(hay, /\bg 63\b/) || has(hay, /\bg63\b/) || has(hay, /\bg class g 63\b/);
}

function isAmgGt4Door(hay: string): boolean {
  if (has(hay, /\bblack series\b/)) return false;
  if (has(hay, /\b4 door\b/) || has(hay, /\b4door\b/) || has(hay, /\bfour door\b/)) {
    return has(hay, /\bamg gt\b/) || has(hay, /\bgt 4\b/) || has(hay, /\bgt43\b/) || has(hay, /\bgt 43\b/) || has(hay, /\bgt53\b/) || has(hay, /\bgt 53\b/) || has(hay, /\bgt63\b/) || has(hay, /\bgt 63\b/);
  }
  return has(hay, /\bgt 43\b/) || has(hay, /\bgt43\b/) || has(hay, /\bgt 53\b/) || has(hay, /\bgt53\b/);
}

function otherTierA(ctx: Ctx): string | null {
  const h = ctx.hay;
  const mk = ctx.makeKey;
  if (mk === "ford" && (has(h, /\bford gt\b/) || (has(h, /\bgt\b/) && !has(h, /\bmustang\b/) && !has(h, /\bgt40\b/)))) {
    if (has(h, /\bgt40\b/)) return "Ford GT40";
    return "Ford GT";
  }
  if (has(h, /\bgt40\b/)) return "Ford GT40";
  if (mk === "lexus" && has(h, /\blfa\b/)) return "Lexus LFA";
  if (has(h, /\blfa\b/)) return "Lexus LFA";
  if (has(h, /\bnismo\b/) && (has(h, /\bgt r\b/) || has(h, /\bgtr\b/) || mk === "nissan")) return "Nissan GT-R Nismo";
  if (has(h, /\bnsx\b/) && ctx.year != null && ctx.year <= 2005) return "First-generation Acura/Honda NSX";
  if (mk === "bugatti" || has(h, /\bbugatti\b/)) return "Bugatti";
  if (mk === "pagani" || has(h, /\bpagani\b/)) return "Pagani";
  if (mk === "koenigsegg" || has(h, /\bkoenigsegg\b/)) return "Koenigsegg";
  if (mk === "pininfarina" || has(h, /\bpininfarina\b/)) return "Pininfarina";
  if (mk === "czinger" || has(h, /\bczinger\b/)) return "Czinger";
  if (isSingerListing(ctx)) return "Singer Vehicle Design";
  return recognizedPre2000Classic(ctx);
}

function isSingerListing(ctx: Ctx): boolean {
  const h = ctx.hay;
  if (ctx.makeKey === "singer" || has(h, /\bsinger vehicle design\b/)) return true;
  if (!has(h, /\bsinger\b/)) return false;
  return (
    ctx.makeKey === "porsche" ||
    has(h, /\bporsche\b/) ||
    isPorsche911(ctx) ||
    has(h, /\breimagined by singer\b/)
  );
}

function isMercedesListing(ctx: Ctx): boolean {
  return (
    ctx.makeKey === "mercedes" ||
    has(ctx.hay, /\bmercedes\b/) ||
    has(ctx.hay, /\bamg\b/) ||
    has(ctx.hay, /\bmaybach\b/)
  );
}

function mercedesHighPriceTierB(ctx: Ctx): string | null {
  if (!isMercedesListing(ctx)) return null;
  if (ctx.priceCents == null || ctx.priceCents < MERCEDES_ALLOW_MIN_CENTS) return null;
  return "Mercedes at $250,000 CAD or more";
}

function recognizedPre2000Classic(ctx: Ctx): string | null {
  if (ctx.year == null || ctx.year > 1999) return null;
  const h = ctx.hay;
  if (has(h, /\b(e type|etype|xke|xj220|d type|c type|xkss)\b/)) return "Recognized pre-2000 classic";
  if (has(h, /\b(300sl|300 sl|190sl|190 sl)\b/)) return "Recognized pre-2000 classic";
  if (has(h, /\b(cobra|daytona coupe)\b/)) return "Recognized pre-2000 classic";
  if (has(h, /\b(356|550 spyder|904|906|910|917)\b/)) return "Recognized pre-2000 classic";
  if (ctx.makeKey === "ferrari" || ctx.makeKey === "lamborghini") return "Recognized pre-2000 classic";
  if (ctx.makeKey === "astonmartin") return "Recognized pre-2000 Aston Martin classic";
  return null;
}

function excludedReason(ctx: Ctx): string | null {
  const h = ctx.hay;
  const mk = ctx.makeKey;

  if (mk === "landrover" || has(h, /\b(range rover|land rover|defender|discovery|evoque|velar)\b/)) {
    return "Excluded: Range Rover / Land Rover";
  }
  if (mk === "bmw" || has(h, /\bbmw\b/)) return "Excluded: BMW";
  if (mk === "audi" || has(h, /\baudi\b/)) return "Excluded: Audi";
  if (mk === "lexus" && !has(h, /\blfa\b/)) return "Excluded: Lexus";
  if (has(h, /\bescalade\b/)) return "Excluded: Cadillac Escalade";

  if (mk === "mercedes" || has(h, /\bmercedes\b/) || has(h, /\bamg\b/)) {
    if (has(h, /\bmaybach\b/)) return null;
    if (has(h, /\bgls\b/)) return "Excluded: Mercedes GLS";
    if (has(h, /\bgle\b/)) return "Excluded: Mercedes GLE";
    if (has(h, /\bs class\b/) || has(h, /\bsclass\b/) || has(h, /\bs 580\b/) || has(h, /\bs580\b/) || has(h, /\bs 500\b/) || has(h, /\bs 63\b/) || has(h, /\bs63\b/) || has(h, /\bs 65\b/)) {
      return "Excluded: Mercedes S-Class";
    }
    if (isStandardG63(h)) return "Excluded: standard Mercedes G 63";
    if (isAmgGt4Door(h)) return "Excluded: Mercedes-AMG GT 4-door";
  }

  if (mk === "porsche" || has(h, /\bporsche\b/)) {
    if (has(h, /\bcayenne\b/)) return "Excluded: Porsche Cayenne";
    if (has(h, /\bmacan\b/)) return "Excluded: Porsche Macan";
    if (has(h, /\btaycan\b/)) return "Excluded: Porsche Taycan";
    if (has(h, /\bpanamera\b/)) return "Excluded: Porsche Panamera";
    if (isPorsche718Family(ctx) && !porscheTierA(ctx)) return "Excluded: non-GT Porsche 718";
  }

  if (has(h, /\bcorvette\b/) && (ctx.year == null || ctx.year >= 2014)) {
    return "Excluded: current Corvette";
  }

  if (isTruckVanOrModernMuscle(ctx)) {
    return "Excluded: truck, van, or modern muscle car";
  }
  return null;
}

function isTruckVanOrModernMuscle(ctx: Ctx): boolean {
  const h = ctx.hay;
  if (
    has(
      h,
      /\b(f 150|f150|f 250|f250|f 350|silverado|sierra|ram 1500|ram 2500|tundra|tacoma|cybertruck|raptor|trx|sprinter|transit|promaster|savana|express van|colorado|canyon|ranger|ridgeline|titan|frontier|gladiator)\b/,
    )
  ) {
    return true;
  }
  const muscle =
    has(h, /\b(mustang|camaro|challenger|charger|hellcat|firebird|trans am)\b/) &&
    !has(h, /\b(ford gt|gt350|gt500)\b/);
  if (muscle && (ctx.year == null || ctx.year >= 2000)) return true;
  return false;
}

function tierBReason(ctx: Ctx): string | null {
  const h = ctx.hay;
  const mk = ctx.makeKey;
  if (mk === "ferrari" || has(h, /\bferrari\b/)) return "Tier B: Ferrari";
  if (mk === "lamborghini" || has(h, /\blamborghini\b/)) return "Tier B: Lamborghini";
  if (mk === "mclaren" || has(h, /\bmclaren\b/)) return "Tier B: McLaren";
  if (mk === "rollsroyce" || has(h, /\brolls royce\b/)) return "Tier B: Rolls-Royce";
  if (mk === "bentley" || has(h, /\bbentley\b/)) return "Tier B: Bentley";
  if (mk === "astonmartin" || has(h, /\baston martin\b/)) return "Tier B: Aston Martin";
  if (has(h, /\bmc20\b/) || has(h, /\bmcpura\b/) || has(h, /\bmc pura\b/)) return "Tier B: Maserati MC20/MCPura";
  if (has(h, /\bmaybach\b/)) return "Tier B: Mercedes-Maybach";
  if ((mk === "porsche" || has(h, /\bporsche\b/)) && isPorsche911(ctx)) return "Tier B: Porsche 911";
  if (mk === "lotus" || has(h, /\blotus\b/)) return "Tier B: Lotus";
  return null;
}

function tierAReason(ctx: Ctx): string | null {
  const mk = ctx.makeKey;
  if (mk === "porsche" || has(ctx.hay, /\bporsche\b/)) {
    const porsche = porscheTierA(ctx);
    if (porsche) return porsche;
  }
  if (mk === "ferrari" || has(ctx.hay, /\bferrari\b/)) {
    const ferrari = ferrariTierA(ctx);
    if (ferrari) return ferrari;
  }
  if (mk === "lamborghini" || has(ctx.hay, /\blamborghini\b/)) {
    const lambo = lamborghiniTierA(ctx);
    if (lambo) return lambo;
  }
  if (mk === "mclaren" || has(ctx.hay, /\bmclaren\b/)) {
    const mac = mclarenTierA(ctx);
    if (mac) return mac;
  }
  if (mk === "mercedes" || has(ctx.hay, /\bmercedes\b/) || has(ctx.hay, /\bamg\b/) || has(ctx.hay, /\bmaybach\b/)) {
    const merc = mercedesTierA(ctx);
    if (merc) return merc;
  }
  return otherTierA(ctx);
}

/** Classify a listing. Does not apply the $150k shopper floor. */
export function classifyVehicle(input: ScreeningInput): ScreeningResult {
  const ctx = buildCtx(input);
  if (!ctx.make && !ctx.model && !ctx.hay) {
    return result("unknown", "Unknown: missing make and model", ctx.priceCents);
  }

  const a = tierAReason(ctx);
  if (a) return result("A", `Tier A: ${a}`, ctx.priceCents);

  if (has(ctx.hay, /\bmaybach\b/)) {
    return result("B", "Tier B: Mercedes-Maybach", ctx.priceCents);
  }

  const mercedesHigh = mercedesHighPriceTierB(ctx);
  if (mercedesHigh) return result("B", `Tier B: ${mercedesHigh}`, ctx.priceCents);

  const excluded = excludedReason(ctx);
  if (excluded) return result("excluded", excluded, ctx.priceCents);

  const b = tierBReason(ctx);
  if (b) return result("B", b, ctx.priceCents);

  const label = [ctx.year, ctx.make, ctx.model, ctx.trim].filter(Boolean).join(" ") || ctx.title || "listing";
  return result("unknown", `Unknown: no screening rule matched ${label}`, ctx.priceCents);
}

export function screenVehicle(input: ScreeningInput): ScreeningResult {
  return classifyVehicle(input);
}

export function isShopperEligible(input: ScreeningInput): boolean {
  return classifyVehicle(input).shopperEligible;
}

export function screeningFromVehicle(v: {
  year?: number | string | null;
  make?: string | null;
  model?: string | null;
  trim?: string | null;
  slug?: string | null;
  description?: string | null;
  dealer_listing_url?: string | null;
  specs_json?: string | null;
  price_cents?: number | string | null;
  title?: string | null;
  transmission?: string | null;
}): ScreeningResult {
  return classifyVehicle(v);
}

export function reportUnknownScreening(
  v: { id?: string; slug?: string; year?: number | string | null; make?: string | null; model?: string | null; trim?: string | null },
  screening: ScreeningResult,
): void {
  if (screening.tier !== "unknown") return;
  console.warn("[screening] unknown vehicle hidden from shopper inventory", {
    id: v.id || "",
    slug: v.slug || "",
    year: v.year ?? "",
    make: v.make || "",
    model: v.model || "",
    trim: v.trim || "",
    reason: screening.reason,
  });
}
