/** Unique shopper URL for a car. Search keeps active inventory filters. */
export function vehiclePath(slug: string, search = ""): string {
  const path = `/vehicle/${encodeURIComponent(slug)}`;
  if (!search) return path;
  return `${path}${search.startsWith("?") ? search : `?${search}`}`;
}

export function gridPath(search = ""): string {
  if (!search) return "/";
  return `/${search.startsWith("?") ? search : `?${search}`}`;
}

export function slugFromVehiclePath(pathname: string): string | null {
  const match = /^\/vehicle\/([^/]+)\/?$/.exec(pathname || "");
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export const EXPAND_HISTORY_KEY = "palmettoExpand";
