/** Unique shopper URL for a car. Search keeps active inventory filters. */
export function vehiclePath(slug: string, search = "", locale: "en" | "fr" = "en"): string {
  const encoded = encodeURIComponent(slug);
  const path = locale === "fr" ? `/fr/vehicle/${encoded}` : `/vehicle/${encoded}`;
  if (!search) return path;
  return `${path}${search.startsWith("?") ? search : `?${search}`}`;
}

export function gridPath(search = "", locale: "en" | "fr" = "en"): string {
  const home = locale === "fr" ? "/fr" : "/";
  if (!search) return home;
  return `${home}${search.startsWith("?") ? search : `?${search}`}`;
}

export function slugFromVehiclePath(pathname: string): string | null {
  const match = /^\/(?:fr\/)?(?:vehicle|vehicule)\/([^/]+)\/?$/.exec(pathname || "");
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export const EXPAND_HISTORY_KEY = "palmettoExpand";
