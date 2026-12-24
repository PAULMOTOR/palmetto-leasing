import { createFileRoute } from "@tanstack/react-router";
import { InventoryCatalog } from "@/components/inventory/inventory-catalog";
import { parseInventorySearch, type InventorySearch } from "@/lib/leasing/inventory-search";

export const Route = createFileRoute("/inventory")({
  validateSearch: (search: Record<string, unknown>) => parseInventorySearch(search),
  component: InventoryRoute,
  head: () => ({
    meta: [
      { title: "Inventory | Palmetto" },
      {
        name: "description",
        content:
          "Browse luxury, exotic, and collector cars offered by partner dealers. Buy from your dealer, lease through Palmetto.",
      },
    ],
  }),
});

function InventoryRoute() {
  const navigate = Route.useNavigate();
  const search = Route.useSearch();

  const onSearchChange = (next: InventorySearch) => {
    void navigate({
      search: {
        dealer: next.dealer || undefined,
        make: next.make || undefined,
        model: next.model || undefined,
        year: next.year || undefined,
        monthly: next.monthly || undefined,
        q: next.q || undefined,
        sort: next.sort && next.sort !== "price_desc" ? next.sort : undefined,
        page: next.page && next.page > 1 ? next.page : undefined,
      },
      replace: true,
    });
  };

  return <InventoryCatalog search={search} onSearchChange={onSearchChange} />;
}
