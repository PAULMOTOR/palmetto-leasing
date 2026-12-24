import { Outlet, createFileRoute, useMatches } from "@tanstack/react-router";
import { InventoryPage } from "@/components/inventory/inventory-page";
import { parseInventorySearch } from "@/lib/leasing/inventory-search";

export const Route = createFileRoute("/_shopper")({
  validateSearch: parseInventorySearch,
  component: InventoryLayout,
});

function InventoryLayout() {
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
