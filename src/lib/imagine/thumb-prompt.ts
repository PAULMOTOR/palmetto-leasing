/**
 * Hero-shot recipe (rev 18): Image 0 front, Image 1 rear, Image 2 seats when present.
 * No style-lock image. A spoiler is allowed only when the rear photo clearly shows one.
 * Framing stays the Palmetto square tile: slight front angle, nose down, even floor.
 */
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";

/** Bump when the recipe changes so dealer batches can skip already-good tiles. */
export const STUDIO_PROMPT_REV = "18";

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
  opts?: { fromUploads?: boolean; hasRear?: boolean; hasSeats?: boolean; spoiler?: "yes" | "no" | "unclear" },
): string {
  const label = vehicleDisplayTitle(car);
  const raw = car.exteriorColor?.trim() || "";
  const named = raw && !/^(grey|gray|silver|n\/a|na|-)$/i.test(raw) ? raw : "";
  const hint = named ? ` Listing text says ${named}, but Image 0 wins if they disagree.` : "";
  const seats = opts?.hasSeats
    ? ` Image 2 is the INTERIOR SEATS of THIS listed car. Copy exact seat color, interior color, stitching, and cabin materials. The camera looks down the windshield into the cabin — those seats MUST match Image 2.`
    : ` No seats photo was provided. Dark greenhouse glass — never invent yellow, cream, or tan seats.`;
  const spoiler =
    opts?.spoiler === "yes"
      ? ` SPOILER RULE: Image 1 clearly shows a rear spoiler or wing. Copy that wing. Do not enlarge it.`
      : ` SPOILER RULE (Image 1 is the only authority): a rear spoiler, wing, ducktail, or lip is ALLOWED only if it is unmistakably visible as a physical part on Image 1. If Image 1 is ambiguous or shows no wing, render a clean factory rear with NO spoiler, NO wing, NO ducktail, NO lip. NEVER invent a spoiler.`;

  return (
    `IDENTITY LOCK: There is no template car. Image 0 is the FRONT 3/4 photograph of THIS listed ${label}. Copy EXACT exterior paint color, body shape, grille, headlights, front bumper, badges, hood, vents, and mirrors from Image 0.${hint} ` +
    `Image 1 is the REAR 3/4 photograph of THIS listed car. Copy tail lights, exhaust tips, rear bumper, and rear fenders from Image 1.${spoiler}${seats} ` +
    `${eraInstruction(car)}${bodyInstruction(car)} ` +
    `Overhead catalog still of this exact ${label}. Slight front angle — front fascia readable, not a pure top-down. ` +
    `ONE car, right-side up: wheels on the floor, roof toward the camera, nose pointing to the BOTTOM edge of the square. Never invert, never a 3/4 hero, never a collage. ` +
    `Car centered. Fill about two-thirds of the square — even floor on all four sides, bumpers/mirrors/spoiler fully visible with air around them. Not a tiny toy, not clipped, not a close crop. Wheels straight, headlights off. Square, no text. Seamless uniform background edge to edge, no frame lines or grey bands.`
  );
}

export function buildThumbTextPrompt(car: ThumbSubject): string {
  return buildThumbEditPrompt(car);
}

export function buildStyleLockAddendum(): string {
  return "";
}

export function buildDealerRefsAddendum(): string {
  return "";
}
