import type { Locale } from "./locale";

const NBSP = "\u00a0";

function frNumber(n: number, fractionDigits: number): string {
  return new Intl.NumberFormat("fr-CA", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
    .format(n)
    .replace(/\u202f/g, NBSP)
    .replace(/ /g, NBSP);
}

/** English keeps `$ 279,000`. French uses Quebec style: `279 000 $`. */
export function formatCadLocale(cents: number, locale: Locale): string {
  if (locale !== "fr") {
    const n = new Intl.NumberFormat("en-CA", { maximumFractionDigits: 0 }).format(cents / 100);
    return `$ ${n}`;
  }
  return `${frNumber(cents / 100, 0)}${NBSP}$`;
}

/** English keeps `$ 4,677.86`. French uses `4 677,86 $`. */
export function formatCadExactLocale(cents: number, locale: Locale): string {
  if (locale !== "fr") {
    const n = new Intl.NumberFormat("en-CA", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
    return `$ ${n}`;
  }
  return `${frNumber(cents / 100, 2)}${NBSP}$`;
}

export function formatNumberLocale(n: number, locale: Locale): string {
  if (locale !== "fr") return new Intl.NumberFormat("en-CA").format(n);
  return frNumber(n, 0);
}

export function formatKmLocale(n: number, locale: Locale, unit: "KM" | "km" = "km"): string {
  const value = formatNumberLocale(n, locale);
  if (locale !== "fr") return `${value} ${unit}`;
  return `${value}${NBSP}km`;
}
