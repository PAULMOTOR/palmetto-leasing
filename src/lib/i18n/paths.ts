import { localeFromPath, type Locale } from "./locale";

export const FR_PREFIX = "/fr";

export type ShopperPageId =
  | "home"
  | "vehicle"
  | "whyLease"
  | "faq"
  | "privacy"
  | "terms"
  | "contact"
  | "howItWorks";

const EN_PATH: Record<Exclude<ShopperPageId, "vehicle">, string> = {
  home: "/",
  whyLease: "/why-lease",
  faq: "/faq",
  privacy: "/privacy",
  terms: "/terms",
  contact: "/contact",
  howItWorks: "/how-it-works",
};

const FR_PATH: Record<Exclude<ShopperPageId, "vehicle">, string> = {
  home: "/fr",
  whyLease: "/fr/pourquoi-le-credit-bail",
  faq: "/fr/faq",
  privacy: "/fr/confidentialite",
  terms: "/fr/conditions",
  contact: "/fr/contact",
  howItWorks: "/how-it-works",
};

export function homePath(locale: Locale): string {
  return locale === "fr" ? "/fr" : "/";
}

export function pagePath(page: Exclude<ShopperPageId, "vehicle">, locale: Locale): string {
  return locale === "fr" ? FR_PATH[page] : EN_PATH[page];
}

export function vehiclePathFor(locale: Locale, slug: string, search = ""): string {
  const encoded = encodeURIComponent(slug);
  const path = locale === "fr" ? `/fr/vehicle/${encoded}` : `/vehicle/${encoded}`;
  if (!search) return path;
  return `${path}${search.startsWith("?") ? search : `?${search}`}`;
}

export function gridPathFor(locale: Locale, search = ""): string {
  const home = homePath(locale);
  if (!search) return home;
  const qs = search.startsWith("?") ? search : `?${search}`;
  return `${home}${qs}`;
}

export function slugFromAnyVehiclePath(pathname: string): string | null {
  const match = /^\/(?:fr\/)?(?:vehicle|vehicule)\/([^/]+)\/?$/.exec(pathname || "");
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function stripSearch(pathname: string): { path: string; search: string; hash: string } {
  const hashIndex = pathname.indexOf("#");
  const hash = hashIndex >= 0 ? pathname.slice(hashIndex) : "";
  const withoutHash = hashIndex >= 0 ? pathname.slice(0, hashIndex) : pathname;
  const q = withoutHash.indexOf("?");
  if (q < 0) return { path: withoutHash || "/", search: "", hash };
  return { path: withoutHash.slice(0, q) || "/", search: withoutHash.slice(q), hash };
}

/** Map the current URL to the equivalent page in the other language. Query strings stay intact. */
export function equivalentPath(pathnameWithSearch: string, target: Locale): string {
  const { path, search, hash } = stripSearch(pathnameWithSearch);
  const current = localeFromPath(path);
  if (current === target) return `${path}${search}${hash}`;

  const slug = slugFromAnyVehiclePath(path);
  if (slug) return `${vehiclePathFor(target, slug)}${search}${hash}`;

  const pairs: Array<[string, string]> = [
    ["/", "/fr"],
    ["/why-lease", "/fr/pourquoi-le-credit-bail"],
    ["/collector-car-leasing", "/collector-car-leasing"],
    ["/faq", "/fr/faq"],
    ["/privacy", "/fr/confidentialite"],
    ["/terms", "/fr/conditions"],
    ["/contact", "/fr/contact"],
    ["/how-it-works", "/how-it-works"],
    ["/lp/heritage", "/fr/lp/heritage"],
    ["/lease-new", "/fr/credit-bail-neuf"],
  ];

  for (const [en, fr] of pairs) {
    if (path === en || path === fr) {
      return `${target === "fr" ? fr : en}${search}${hash}`;
    }
  }

  if (path.startsWith("/fr")) {
    const rest = path.slice(3) || "/";
    return `${target === "fr" ? path : rest}${search}${hash}`;
  }
  return `${target === "fr" ? `/fr${path === "/" ? "" : path}` : path}${search}${hash}`;
}

export function hreflangPair(enPath: string, frPath: string) {
  return { en: enPath, fr: frPath };
}
