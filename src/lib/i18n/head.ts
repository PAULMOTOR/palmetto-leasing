import { SITE_ORIGIN } from "@/lib/leasing/contact";

export function hreflangLinks(enPath: string, frPath: string) {
  const en = `${SITE_ORIGIN}${enPath}`;
  const fr = `${SITE_ORIGIN}${frPath}`;
  return [
    { rel: "alternate", hrefLang: "en", href: en },
    { rel: "alternate", hrefLang: "fr-CA", href: fr },
    { rel: "alternate", hrefLang: "x-default", href: en },
  ];
}
