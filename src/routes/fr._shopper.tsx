import { Outlet, createFileRoute, useMatches } from "@tanstack/react-router";
import { InventoryPage } from "@/components/inventory/inventory-page";
import { parseInventorySearch } from "@/lib/leasing/inventory-search";
import { shopperHomeHead } from "@/lib/leasing/buy-view-head";
import { hreflangLinks } from "@/lib/i18n/head";
import {
  loadShopperPage,
  shopperPreloadHref,
  shopperSlugRedirect,
} from "@/lib/leasing/shopper-loader";

export const Route = createFileRoute("/fr/_shopper")({
  validateSearch: parseInventorySearch,
  loader: async ({ location }) => {
    const search = parseInventorySearch((location.search || {}) as Record<string, unknown>);
    const data = await loadShopperPage({ search, pathname: location.pathname });
    const bounce = shopperSlugRedirect({ search, pathname: location.pathname, data });
    if (bounce) throw bounce;
    return data;
  },
  head: ({ match, loaderData }) => {
    const preload = shopperPreloadHref(loaderData);
    return {
      ...shopperHomeHead("fr", match.search),
      links: [
        ...hreflangLinks("/", "/fr"),
        ...(preload
          ? [{ rel: "preload", as: "image", href: preload, fetchPriority: "high" as const }]
          : []),
      ],
    };
  },
  component: FrenchInventoryLayout,
});

function FrenchInventoryLayout() {
  const matches = useMatches();
  const data = Route.useLoaderData();
  const missingVehicle = matches.some((match) => match.status === "notFound");
  if (missingVehicle) return <Outlet />;
  return (
    <>
      <InventoryPage initialInventory={data.inventory} initialQuoteSettings={data.quoteSettings} />
      <Outlet />
    </>
  );
}
