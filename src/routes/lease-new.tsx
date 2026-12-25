import { createFileRoute } from "@tanstack/react-router";
import { NewExoticPage } from "@/components/shopper/new-exotic-page";
import { hreflangLinks } from "@/lib/i18n/head";
import { newExoticHero, newExoticText } from "@/lib/i18n/new-exotic-copy";
import { parseNewExoticSearch } from "@/lib/leasing/new-exotic";
import { getNewExoticFrLive } from "@/lib/leasing/new-exotic-fr.functions";

export const Route = createFileRoute("/lease-new")({
  validateSearch: (raw: Record<string, unknown>) => parseNewExoticSearch(raw),
  loader: () => getNewExoticFrLive(),
  head: ({ match, loaderData }) => {
    const brand = match.search.brand || "";
    return {
      meta: [
        { title: brand ? `${newExoticHero("en", brand)} | Palmetto` : newExoticText("en", "title") },
        { name: "description", content: newExoticText("en", "description") },
        { name: "robots", content: "index,follow" },
      ],
      links: loaderData ? hreflangLinks("/lease-new", "/fr/credit-bail-neuf") : [],
    };
  },
  component: LeaseNewRoute,
});

function LeaseNewRoute() {
  const search = Route.useSearch();
  return <NewExoticPage search={search} />;
}
