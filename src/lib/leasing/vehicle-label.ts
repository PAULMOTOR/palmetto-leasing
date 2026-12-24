/**
 * Strip dealer marketing from year/make/model/trim so Imagine and tiles
 * show the car, not "Warranty! Full PPF!".
 */
import { canonicalMake } from "./makes";

const MARKETING_RE =
  /\b(warranty|ppf|ceramic|optioned|novitec|lowering|must\s*see|no accidents|clean carfax|loaded|rare find|price drop|make an offer|highly optioned|full ppf|ferrari warranty)\b/i;

const PLACEHOLDER_MODEL_RE =
  /^(unspecified|unknown|n\/?a|na|none|null|model|other|tbd|-|—)$/i;

export function cleanNamePart(raw: string | null | undefined): string {
  let s = String(raw || "")
    .replace(/!+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return "";
  const chunks = s.split(/\s*[|•]\s*|\s+-\s+/);
  const kept: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i]!.trim();
    if (!c) continue;
    if (i > 0 && MARKETING_RE.test(c)) continue;
    kept.push(c);
  }
  return kept.join(" ").replace(/\s+/g, " ").trim();
}

export function isPlaceholderModel(raw: string | null | undefined): boolean {
  const s = cleanNamePart(raw);
  return !s || PLACEHOLDER_MODEL_RE.test(s);
}

function titleCaseModel(raw: string): string {
  return raw
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((part) => {
      if (/^[a-z]{1,3}\d/i.test(part) || /^\d/.test(part)) return part.toUpperCase();
      if (part.length <= 3 && part === part.toUpperCase()) return part;
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join(" ");
}

function makeTokens(make: string): string[] {
  return canonicalMake(make)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/** Pull a model token out of a Palmetto slug: dealer-year-make-model-trim-id. */
export function modelFromSlug(
  slug: string | null | undefined,
  year?: number | string | null,
  make?: string | null,
): string {
  const tokens = String(slug || "")
    .toLowerCase()
    .split("-")
    .filter(Boolean);
  if (!tokens.length) return "";
  const yearStr = year != null ? String(year).trim() : "";
  let i = 0;
  if (yearStr) {
    const yearIdx = tokens.findIndex((t) => t === yearStr);
    if (yearIdx >= 0) i = yearIdx + 1;
  }
  const makes = makeTokens(make || "");
  if (makes.length && tokens.slice(i, i + makes.length).join(" ") === makes.join(" ")) {
    i += makes.length;
  } else if (makes.length === 1) {
    const makeIdx = tokens.findIndex((t, idx) => idx >= i && t === makes[0]);
    if (makeIdx >= 0) i = makeIdx + 1;
  }
  const rest: string[] = [];
  for (; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (/^\d{5,}$/.test(t) || /^[a-f0-9]{8,}$/i.test(t)) break;
    if (PLACEHOLDER_MODEL_RE.test(t)) continue;
    rest.push(t);
    if (rest.length >= 3) break;
  }
  const joined = rest.join(" ").trim();
  return joined ? titleCaseModel(joined) : "";
}

export function modelFromListingUrl(url: string | null | undefined): string {
  const raw = String(url || "");
  const at = /\/a\/[^/]+\/([^/?#]+)/i.exec(raw);
  if (at?.[1] && !PLACEHOLDER_MODEL_RE.test(at[1])) return titleCaseModel(at[1].replace(/-/g, " "));
  try {
    const path = new URL(raw).pathname;
    const parts = path.split("/").filter(Boolean);
    for (let i = 0; i < parts.length - 1; i++) {
      if (/^(19|20)\d{2}$/.test(parts[i]!)) {
        const maybeMake = parts[i + 1] || "";
        const maybeModel = parts[i + 2] || "";
        if (maybeModel && !PLACEHOLDER_MODEL_RE.test(maybeModel) && !/^\d+$/.test(maybeModel)) {
          return titleCaseModel(decodeURIComponent(maybeModel).replace(/-/g, " "));
        }
        if (maybeMake && !PLACEHOLDER_MODEL_RE.test(maybeMake)) {
          /* year/make only */
        }
      }
    }
  } catch {
    /* ignore */
  }
  return "";
}

export function modelFromDescription(
  description: string | null | undefined,
  year?: number | string | null,
  make?: string | null,
): string {
  const text = cleanNamePart(description);
  if (!text) return "";
  const yearStr = year != null ? String(year).trim() : "";
  const makeLabel = canonicalMake(make || "");
  let rest = text;
  if (yearStr) rest = rest.replace(new RegExp(`\\b${yearStr}\\b`), " ");
  if (makeLabel) {
    rest = rest.replace(new RegExp(makeLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
  }
  rest = rest.replace(/\s+/g, " ").trim();
  const first = rest.split(" ").filter(Boolean)[0] || "";
  if (!first || PLACEHOLDER_MODEL_RE.test(first) || MARKETING_RE.test(first)) return "";
  return titleCaseModel(first);
}

export function resolveVehicleModel(v: {
  year?: number | string | null;
  make?: string | null;
  model?: string | null;
  slug?: string | null;
  description?: string | null;
  dealer_listing_url?: string | null;
}): string {
  const model = cleanNamePart(v.model);
  if (!isPlaceholderModel(model)) return model;
  return (
    modelFromSlug(v.slug, v.year, v.make) ||
    modelFromListingUrl(v.dealer_listing_url) ||
    modelFromDescription(v.description, v.year, v.make) ||
    ""
  );
}

/** Drop dealer USD pricing markers from shopper-facing titles. */
export function stripUsdPriceMarkers(raw: string | null | undefined): string {
  return String(raw || "")
    .replace(/\b(?:priced|price|pricing)\s+in\s+usd\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function vehicleDisplayTitle(v: {
  year?: number | string | null;
  make?: string | null;
  model?: string | null;
  trim?: string | null;
  slug?: string | null;
  description?: string | null;
  dealer_listing_url?: string | null;
}): string {
  const year = v.year != null && String(v.year).trim() ? String(v.year).trim() : "";
  const make = canonicalMake(v.make || "");
  const model = stripUsdPriceMarkers(resolveVehicleModel(v));
  const trim = stripUsdPriceMarkers(cleanNamePart(v.trim));
  const bits = [year, make, model];
  if (trim && !isPlaceholderModel(trim) && !model.toLowerCase().includes(trim.toLowerCase())) {
    bits.push(trim);
  }
  return stripUsdPriceMarkers(bits.filter(Boolean).join(" "));
}
