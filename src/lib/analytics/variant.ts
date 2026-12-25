export type LandingVariant = "payment" | "heritage" | "inventory" | "classic";

export const LANDING_VARIANT_KEY = "palmetto.landingVariant";

export function variantFromPath(pathname: string): LandingVariant | null {
  if (pathname === "/lp/heritage" || pathname.startsWith("/lp/heritage/")) return "heritage";
  if (pathname === "/fr/lp/heritage" || pathname.startsWith("/fr/lp/heritage/")) return "heritage";
  if (pathname === "/" || pathname.startsWith("/vehicle/") || pathname.startsWith("/fr")) {
    return "payment";
  }
  return null;
}

export function rememberLandingVariant(pathname: string): LandingVariant {
  const fromPath = variantFromPath(pathname);
  if (fromPath === "heritage") {
    try {
      sessionStorage.setItem(LANDING_VARIANT_KEY, "heritage");
    } catch {
      /* private mode */
    }
    return "heritage";
  }
  try {
    const stored = sessionStorage.getItem(LANDING_VARIANT_KEY);
    if (stored === "heritage") return "heritage";
  } catch {
    /* private mode */
  }
  return fromPath || "payment";
}

export function newExoticLayoutVariant(search = ""): LandingVariant {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return params.get("layout") === "classic" ? "classic" : "inventory";
}

export function landingVariant(pathname: string): LandingVariant {
  if (pathname === "/lease-new" || pathname === "/fr/credit-bail-neuf") {
    const search = typeof window === "undefined" ? "" : window.location.search;
    return newExoticLayoutVariant(search);
  }
  return rememberLandingVariant(pathname);
}
