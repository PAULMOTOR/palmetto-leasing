import { t } from "@/lib/i18n/copy";
import type { Locale } from "@/lib/i18n/locale";
import { isBuyView, type InventorySearch } from "@/lib/leasing/inventory-search";

export function shopperHomeHead(locale: Locale, search: InventorySearch) {
  const buy = isBuyView(search);
  const title = buy ? t(locale, "buyHomeTitle") : t(locale, "homeTitle");
  const description = buy ? t(locale, "buyHomeDescription") : t(locale, "homeDescription");
  return {
    meta: [
      { title },
      { name: "description", content: description },
      ...(buy ? [{ name: "robots", content: "noindex,follow" }] : []),
    ],
  };
}

export function shopperVehicleBuyMeta(input: {
  locale: Locale;
  search: InventorySearch;
  title: string;
  price: string;
  leaseDescription: string;
}) {
  if (!isBuyView(input.search)) {
    return {
      description: input.leaseDescription,
      robots: undefined as string | undefined,
    };
  }
  return {
    description: t(input.locale, "buyVehicleMeta", { title: input.title, price: input.price }),
    robots: "noindex,follow",
  };
}
