import { Outlet, createFileRoute, useMatches } from "@tanstack/react-router";
import { InventoryPage } from "@/components/inventory/inventory-page";
import { parseInventorySearch } from "@/lib/leasing/inventory-search";
import { shopperHomeHead } from "@/lib/leasing/buy-view-head";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/fr/_shopper")({
  validateSearch: parseInventorySearch,
  head: ({ match }) => ({
    ...shopperHomeHead("fr", match.search),
    links: hreflangLinks("/", "/fr"),
  }),
  component: FrenchInventoryLayout,
});

function FrenchInventoryLayout() {
  const matches = useMatches();
  const missingVehicle = matches.some((match) => match.status === "notFound");
  if (missingVehicle) return <Outlet />;
  return (
    <>
      <InventoryPage />
      <Outlet />
    </>
  );
}
