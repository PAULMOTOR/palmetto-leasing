import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { t, type CopyKey } from "./copy";
import {
  formatCadExactLocale,
  formatCadLocale,
  formatKmLocale,
  formatNumberLocale,
} from "./format";
import { localeFromPath, type Locale } from "./locale";
import { equivalentPath, homePath, pagePath, vehiclePathFor } from "./paths";

type I18nValue = {
  locale: Locale;
  pathname: string;
  t: (key: CopyKey, vars?: Record<string, string | number>) => string;
  formatCad: (cents: number) => string;
  formatCadExact: (cents: number) => string;
  formatNumber: (n: number) => string;
  formatKm: (n: number, unit?: "KM" | "km") => string;
  homePath: string;
  pagePath: (page: Parameters<typeof pagePath>[0]) => string;
  vehiclePath: (slug: string, search?: string) => string;
  switchPath: (target: Locale) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const href = useRouterState({ select: (s) => s.location.href });
  const locale = localeFromPath(pathname);

  const value = useMemo<I18nValue>(
    () => ({
      locale,
      pathname,
      t: (key, vars) => t(locale, key, vars),
      formatCad: (cents) => formatCadLocale(cents, locale),
      formatCadExact: (cents) => formatCadExactLocale(cents, locale),
      formatNumber: (n) => formatNumberLocale(n, locale),
      formatKm: (n, unit) => formatKmLocale(n, locale, unit),
      homePath: homePath(locale),
      pagePath: (page) => pagePath(page, locale),
      vehiclePath: (slug, search) => vehiclePathFor(locale, slug, search),
      switchPath: (target) => equivalentPath((href || pathname).split("#")[0], target),
    }),
    [href, locale, pathname],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  return ctx;
}

export function useI18nOptional(): I18nValue | null {
  return useContext(I18nContext);
}
