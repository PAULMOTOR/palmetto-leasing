import { createFileRoute, redirect } from "@tanstack/react-router";
import { HomePage } from "@/components/home/home-page";
import {
  inventorySearchHasFilters,
  parseInventorySearch,
} from "@/lib/leasing/inventory-search";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>) => parseInventorySearch(search),
  beforeLoad: ({ search }) => {
    if (inventorySearchHasFilters(search)) {
      throw redirect({ to: "/inventory", search });
    }
  },
  component: HomeRoute,
  head: () => ({
    meta: [
      { title: "Palmetto | Lease finance for luxury cars in Canada" },
      {
        name: "description",
        content:
          "See the live lease payment first. Buy from your dealer, lease through Palmetto. Dealer-neutral finance for luxury, exotic, and collector cars in Canada.",
      },
    ],
  }),
});

function HomeRoute() {
  return <HomePage direction="ledger" />;
}
