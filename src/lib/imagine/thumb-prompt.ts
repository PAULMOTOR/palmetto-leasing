/**
 * Studio tile recipe (rev 20).
 * Image 0 front, Image 1 rear, Image 2 seats when present, last image the empty studio.
 * Dealer photos are identity only. The studio image has no car.
 * The F430 Scuderia lighting photo is documentation only — it is never sent to Imagine.
 */
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { STUDIO_TEMPLATE_34_VERSION, STUDIO_TEMPLATE_VERSION } from "./studio-template";

/** Overhead recipe kept in code for rollback. Unused by default. */
export const OVERHEAD_PROMPT_REV = "21";

/** Live shopper-grid recipe. */
export const THREE_QUARTER_PROMPT_REV = "34-v5";

/** Bump when the live recipe changes so dealer batches can skip already-good tiles. */
export const STUDIO_PROMPT_REV = THREE_QUARTER_PROMPT_REV;

export type ThumbSubject = {
  year: number;
  make: string;
  model: string;
  trim?: string;
  exteriorColor?: string;
  interiorColor?: string;
  bodyStyle?: string;
};

function bodyInstruction(car: ThumbSubject): string {
  const blob = `${car.make} ${car.model} ${car.trim || ""} ${car.bodyStyle || ""}`.toLowerCase();
  if (/g-?class|g-?wagen|gwagen|g550|g\s*550|g63|g\s*63|g500/.test(blob)) {
    return ` BOXY Mercedes G-Class — flat roof, vertical sides, rectangular greenhouse, square tail. Copy Image 0's roof (small lip only if it is there). NEVER a Lamborghini Urus, never rounded SUV haunches, never a fastback wing, never Y headlights.`;
  }
  if (/\burus\b/.test(blob)) {
    return ` Lamborghini Urus crossover — rounded haunches and Y headlights — never a boxy G-Wagen, never a coupe.`;
  }
  if (/porsche/.test(blob) && /911|718|cayman|boxster|gt3|gt2|carrera|targa|turbo/.test(blob)) {
    return ` LOW Porsche sports car — short greenhouse, round four-point headlights, engine in the REAR — NEVER a Lamborghini Urus, NEVER an SUV or crossover. Copy Image 0's silhouette.`;
  }
  if (/revuelto|aventador|huracan|temerario|gallardo|murcielago|countach|sian/.test(blob)) {
    return ` LOW mid-engine supercar — Y headlights, hexagonal engine cover — never a Urus SUV.`;
  }
  if (/coupe|convertible|spyder|spider|roadster/.test(blob)) {
    return ` Low sports-car greenhouse — never an SUV, never a Urus, never a crossover.`;
  }
  if (/suv|crossover|utility/.test(blob)) {
    return ` Copy Image 0's SUV silhouette exactly — NEVER a Lamborghini Urus unless Image 0 is a Urus.`;
  }
  return "";
}

function eraInstruction(car: ThumbSubject): string {
  const y = Number(car.year);
  if (Number.isFinite(y) && y > 1900 && y < 1990) {
    return ` Period-correct ${y} body and proportions — a classic of that decade, not a current ${car.make} 296/Roma/SF90/911.`;
  }
  return "";
}

export function buildThumbEditPrompt(
  car: ThumbSubject,
  opts?: {
    fromUploads?: boolean;
    hasRear?: boolean;
    hasSeats?: boolean;
    studioIndex?: number;
    spoiler?: "raised" | "lip" | "none" | "unclear" | "yes" | "no";
  },
): string {
  const label = vehicleDisplayTitle(car);
  const raw = car.exteriorColor?.trim() || "";
  const named = raw && !/^(grey|gray|silver|n\/a|na|-)$/i.test(raw) ? raw : "";
  const hint = named ? ` Listing text says ${named}, but Image 0 wins if they disagree.` : "";
  const seats = opts?.hasSeats
    ? ` Image 2 is the INTERIOR SEATS of THIS listed car. Copy exact seat color, interior color, stitching, and cabin materials. The camera looks down the windshield into the cabin — those seats MUST match Image 2.`
    : ` No seats photo was provided. Dark greenhouse glass — never invent yellow, cream, or tan seats.`;
  const spoiler =
    opts?.spoiler === "raised" || opts?.spoiler === "yes"
      ? ` SPOILER RULE: Image 1 clearly shows a raised rear wing. Copy that wing at the same size. Do not enlarge it.`
      : opts?.spoiler === "lip"
        ? ` SPOILER RULE: Image 1 shows a small integrated lip or ducktail, not a raised wing. Copy that lip only. Do NOT add a raised wing, stalks, or a spoiler standing above the deck.`
        : ` SPOILER RULE (Image 1 is the only authority): a raised wing is ALLOWED only if it is unmistakably visible as a physical part standing above the deck on Image 1. A small lip or ducktail is not a raised wing. If Image 1 is ambiguous or shows no wing, render a clean factory rear with NO raised wing. NEVER invent a spoiler.`;
  const studioIndex = opts?.studioIndex ?? (opts?.hasSeats ? 3 : 2);
  const studio =
    ` Image ${studioIndex} is the empty studio: copy its floor, light and camera only; it contains no car. It is the empty Palmetto studio template ${STUDIO_TEMPLATE_VERSION}, a slightly elevated front-camera view of the floor. Do not invent a vehicle from Image ${studioIndex}.`;

  return (
    `IDENTITY LOCK: There is no template car. Image 0 is the FRONT 3/4 photograph of THIS listed ${label}. Copy EXACT exterior paint color, body shape, grille, headlights, front bumper, badges, hood, vents, stripes, and mirrors from Image 0.${hint} ` +
    `Image 0 is the authority for livery: every stripe, racing band, and two-tone panel keeps one consistent colour and finish end to end, exactly as in the photos, with no fading or recolouring along its length. ` +
    `Image 1 is the REAR 3/4 photograph of THIS listed car. Copy tail lights, exhaust tips, rear bumper, rear fenders, and wheels from Image 1.${spoiler}${seats}${studio} ` +
    `The dealer photographs are for car identity only: body, paint, stripes, wheels, wing or lip, and cabin. Ignore their floor, walls, sky, buildings, lighting colour, and logos. ` +
    `${eraInstruction(car)}${bodyInstruction(car)} ` +
    `Elevated front-camera catalog still of this exact ${label}. Slight front angle from a boom in front of the nose, looking down: front fascia, both headlights, and the front bumper must be readable below the hood, and the roof readable. A roof-only view with no bumper and no headlights is wrong. Not a pure top-down, not a vertical satellite or nadir shot, not a 3/4 hero. ` +
    `ONE car, right-side up: wheels on the floor, roof toward the camera, nose pointing to the BOTTOM edge of the square. Never invert, never a collage. ` +
    `Studio light is directional: a large softbox key camera-left, with crisp sharp-edged softbox reflections and highlights along the left flank, bonnet, and glass. Soft shadow falls to the right of the car and slightly toward the bottom, with gentle contact darkening under the body. No symmetric halo shadow. ` +
    `Clear high-gloss automotive glass with crisp studio light reflections and highlights. Glossy clearcoat with specular highlights on the paint, unless the photos show matte or satin paint. ` +
    `Car centered. Long-axis fill about 86% of the square — even floor on all four sides, bumpers/mirrors/spoiler fully visible with air around them. Not a tiny toy, not clipped, not a close crop. Wheels straight, headlights off. Square, no text. Copy the empty studio floor: smooth light grey with a subtle gradient, camera-left slightly brighter, no frame lines or grey bands.`
  );
}

export function buildThumbTextPrompt(car: ThumbSubject): string {
  return buildThumbEditPrompt(car);
}

/**
 * Locked bird's-eye three-quarter pose. Live shopper-grid recipe.
 * Image order: front, rear, optional seats, empty studio.
 */
export function buildThreeQuarterPrompt(
  car: ThumbSubject,
  opts?: {
    hasSeats?: boolean;
    studioIndex?: number;
    spoiler?: "raised" | "lip" | "none" | "unclear" | "yes" | "no";
    topSurface?: {
      facts?: string;
      stripes?: "yes" | "none" | "unclear";
      stripeColour?: string;
      rearDeck?: "glass" | "louvres" | "unclear";
      variant?: string;
    };
    rearKind?: "rear_3_4" | "rear_fallback" | "side" | "none";
  },
): string {
  const label = vehicleDisplayTitle(car);
  const photoVariant = opts?.topSurface?.variant?.trim();
  const identity = photoVariant || label;
  const raw = car.exteriorColor?.trim() || "";
  const named = raw && !/^(grey|gray|silver|n\/a|na|-)$/i.test(raw) ? raw : "";
  const hint = named ? ` Listing text says ${named}, but Image 0 wins if they disagree.` : "";
  const seats = opts?.hasSeats
    ? ` Image 2 is the INTERIOR SEATS of THIS listed car. Copy exact seat color, interior color, stitching, and cabin materials.`
    : ` No seats photo was provided. Dark greenhouse glass — never invent yellow, cream, or tan seats.`;
  const spoiler =
    opts?.spoiler === "raised" || opts?.spoiler === "yes"
      ? ` SPOILER RULE: Image 1 clearly shows a raised rear wing. Copy that wing at the same size. Do not enlarge it.`
      : opts?.spoiler === "lip"
        ? ` SPOILER RULE: Image 1 shows a small integrated lip or ducktail, not a raised wing. Copy that lip only. Do NOT add a raised wing, stalks, or a spoiler standing above the deck.`
        : ` SPOILER RULE (Image 1 is the only authority): a raised wing is ALLOWED only if it is unmistakably visible as a physical part standing above the deck on Image 1. A small lip or ducktail is not a raised wing. If Image 1 is ambiguous or shows no wing, render a clean factory rear with NO raised wing. NEVER invent a spoiler.`;
  const studioIndex = opts?.studioIndex ?? (opts?.hasSeats ? 3 : 2);
  return (
    `IDENTITY LOCK: There is no template car. Image 0 is the FRONT 3/4 photograph of THIS listed car. Copy EXACT exterior paint color, body shape, grille, headlights, front bumper, badges, hood, vents, stripes, hood blade, and mirrors from Image 0.${hint} ` +
    `The dealer photos override the listing title and any habit about what this model usually looks like. Image 0 is the authority for livery: every stripe, racing band, hood blade, and two-tone panel keeps one consistent colour and finish end to end, exactly as in the photos, with no fading or recolouring along its length. Keep the exact colour of every body panel, wing endplate and aero piece as in the photos. ` +
    rearReferenceLine(opts?.rearKind) +
    `${spoiler}${seats} ` +
    `Image ${studioIndex} is the empty studio template ${STUDIO_TEMPLATE_34_VERSION}: copy its floor and light only; it contains no car. Do not invent a vehicle from Image ${studioIndex}. ` +
    `The dealer photographs are for car identity only. Ignore their floor, walls, sky, buildings, lighting colour, and logos. Re-stage this same car. Do not invent a roof, deck, wing, stripe, rear window, or livery that the photos do not show. ` +
    topSurfaceConstraint(opts?.topSurface) +
    `${eraInstruction(car)}${bodyInstruction(car)} ` +
    `LOCKED POSE three-quarter v2: elevated front three-quarter of this exact ${identity}, matching the viewpoint of Image 0 but from a higher camera. GEOMETRY: camera 32 degrees above the horizontal floor plane, turned 38 degrees around the car from a straight-on front view toward the car's left side, so the camera sees the front and the car's LEFT flank (the flank on the viewer's right). ORIENTATION IN FRAME: the car's long axis runs on a diagonal of about 40 degrees from vertical; the nose tip points toward the LOWER-LEFT corner and the tail points toward the UPPER-RIGHT corner. VISIBLE: the front fascia, both headlights, the front bumper and the hood from above; the full left-side profile with the front-left and rear-left wheels and the left door; the roof and part of the rear deck. The right flank is mostly hidden behind the body. Same viewpoint as a front three-quarter photo taken from a ladder, never straight down, never eye level. Studio light is directional: one large rectangular softbox key high on camera-left, giving long crisp straight-edged softbox reflection strips along the left flank, the bonnet edge, and the windshield and side glass, with the right side of the body slightly darker. A soft, clearly visible shadow is cast on the floor to the RIGHT of the car and slightly toward the bottom, plus a darker contact shadow directly under the tyres, sills and underside so the car sits on the floor. No symmetric halo shadow, no floating cut-out look. Clear, untinted-looking high-gloss glass with bright crisp studio reflections on the windshield, and glossy clearcoat with bright specular highlights, unless the photos show matte or satin paint. Headlights off. Square, no text. Long-axis fill about 86% of the square, with about 8% empty floor on the tightest side. Copy the empty studio: a seamless infinity cove (cyclorama) where the back wall and the floor blend in one continuous smooth gradient. No horizon line, no wall corner, no hard line where a wall meets the floor, no frame lines or grey bands. Match the empty studio lightness: far cove about RGB 200, near floor about RGB 232, camera-left slightly brighter. Do not render a dark grey or charcoal cove.`
  );
}

function rearReferenceLine(kind?: "rear_3_4" | "rear_fallback" | "side" | "none"): string {
  if (kind === "side") {
    return `Image 1 is a SIDE photograph of THIS listed car, not a rear view. Copy the visible flank, wheels, and any wing or deck edge that is actually visible. Do not invent rear-deck details, a rear window, louvres, exhaust tips, or a wing that Image 1 does not show. `;
  }
  if (kind === "none") {
    return `No rear photograph was available. Image 1 repeats the front three-quarter. Copy only what those photos show. Do not invent rear-deck details, a rear window, louvres, exhaust tips, or a raised wing. `;
  }
  if (kind === "rear_fallback") {
    return `Image 1 is the best rear-facing photograph of THIS listed car, which may be a straight rear, rear-side, or high rear shot rather than a rear three-quarter. Copy tail lights, exhaust tips, rear bumper, rear fenders, rear deck, rear glass or louvres, and wheels from Image 1. `;
  }
  return `Image 1 is the highest rear three-quarter photograph of THIS listed car. Copy tail lights, exhaust tips, rear bumper, rear fenders, rear deck, rear glass or louvres, and wheels from Image 1.`;
}

/** Hard constraints from the identify facts. Unclear facts stay silent so the photos still decide. */
export function topSurfaceConstraint(top?: {
  facts?: string;
  stripes?: "yes" | "none" | "unclear";
  stripeColour?: string;
  rearDeck?: "glass" | "louvres" | "unclear";
  variant?: string;
}): string {
  if (!top) {
    return `TOP-SURFACE RULE: copy roof and rear-deck livery only from the photos. Do not add racing stripes or a rear window the photos do not show. `;
  }
  const bits = [
    `TOP-SURFACE FACTS from the dealer photos, which override the listing title: ${top.facts || "use the photos only"}.`,
  ];
  if (top.stripes === "none") bits.push(`HARD CONSTRAINT: no stripes on roof or rear deck.`);
  if (top.stripes === "yes") {
    bits.push(
      `HARD CONSTRAINT: copy the roof and rear-deck stripes exactly${top.stripeColour ? `, colour ${top.stripeColour}` : ""}. Do not add extra stripes.`,
    );
  }
  if (top.rearDeck === "louvres") bits.push(`HARD CONSTRAINT: no rear window, body-colour louvred rear deck.`);
  if (top.rearDeck === "glass") bits.push(`HARD CONSTRAINT: keep the rear glass shown in the photos. Do not replace it with louvres.`);
  if (top.variant) bits.push(`The photos show ${top.variant}. Do not substitute a different variant.`);
  return `${bits.join(" ")} `;
}

export function buildStyleLockAddendum(): string {
  return "";
}

export function buildDealerRefsAddendum(): string {
  return "";
}
