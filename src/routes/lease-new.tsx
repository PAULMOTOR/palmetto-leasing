import { createFileRoute } from "@tanstack/react-router";
import { NewExoticPage } from "@/components/shopper/new-exotic-page";
import { hreflangLinks } from "@/lib/i18n/head";
import { newExoticHero, newExoticText } from "@/lib/i18n/new-exotic-copy";
import { parseNewExoticSearch } from "@/lib/leasing/new-exotic";
import { getNewExoticFrLive } from "@/lib/leasing/new-exotic-fr.functions";
import { getNewExoticLanding } from "@/lib/leasing/queries";

export const Route = createFileRoute("/lease-new")({
  validateSearch: (raw: Record<string, unknown>) => parseNewExoticSearch(raw),
  loaderDeps: ({ search }) => ({
    brand: search.brand,
    model: search.model,
    utm_term: search.utm_term,
    layout: search.layout,
  }),
  loader: async ({ deps }) => {
    const frLive = await getNewExoticFrLive();
    if (deps.layout === "classic") return { frLive, landing: null };
    const landing = await getNewExoticLanding({
      data: { brand: deps.brand, model: deps.model, utm_term: deps.utm_term },
    });
    return { frLive, landing };
  },
  head: ({ match, loaderData }) => {
    const brand = match.search.brand || "";
    return {
      meta: [
        { title: brand ? `${newExoticHero("en", brand)} | Palmetto` : newExoticText("en", "title") },
        { name: "description", content: newExoticText("en", "description") },
        { name: "robots", content: "index,follow" },
      ],
      links: loaderData?.frLive ? hreflangLinks("/lease-new", "/fr/credit-bail-neuf") : [],
    };
  },
  component: LeaseNewRoute,
});

function LeaseNewRoute() {
  const search = Route.useSearch();
  const { landing } = Route.useLoaderData();
  return <NewExoticPage search={search} landing={landing} />;
}
