export type Locale = "en" | "fr";

export function isFrenchPath(pathname: string): boolean {
  return pathname === "/fr" || pathname.startsWith("/fr/");
}

export function localeFromPath(pathname: string): Locale {
  return isFrenchPath(pathname) ? "fr" : "en";
}

export function htmlLang(locale: Locale): string {
  return locale === "fr" ? "fr-CA" : "en";
}
