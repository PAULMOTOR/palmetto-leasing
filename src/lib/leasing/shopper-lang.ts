/**
 * Shopper language. PR #31's i18n is not on main yet; this path/lang check is
 * enough for French footnotes and can be swapped for useI18n() later.
 */
export type ShopperLocale = "en" | "fr";

export function localeFromPathname(pathname: string | null | undefined): ShopperLocale {
  const path = String(pathname || "");
  if (path === "/fr" || path.startsWith("/fr/")) return "fr";
  return "en";
}

export function shopperLocale(): ShopperLocale {
  if (typeof window === "undefined") return "en";
  const fromPath = localeFromPathname(window.location.pathname);
  if (fromPath === "fr") return "fr";
  const lang = String(document.documentElement.lang || "").toLowerCase();
  return lang.startsWith("fr") ? "fr" : "en";
}
