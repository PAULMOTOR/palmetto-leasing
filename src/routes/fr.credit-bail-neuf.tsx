import { createFileRoute, redirect } from "@tanstack/react-router";
import { NewExoticPage } from "@/components/shopper/new-exotic-page";
import { hreflangLinks } from "@/lib/i18n/head";
import { newExoticHero, newExoticText } from "@/lib/i18n/new-exotic-copy";
import { parseNewExoticSearch } from "@/lib/leasing/new-exotic";
import { getNewExoticFrLive } from "@/lib/leasing/new-exotic-fr.functions";
import { getNewExoticLanding } from "@/lib/leasing/queries";

export const Route = createFileRoute("/fr/credit-bail-neuf")({
  validateSearch: (raw: Record<string, unknown>) => parseNewExoticSearch(raw),
  loaderDeps: ({ search }) => ({
    brand: search.brand,
    model: search.model,
    utm_term: search.utm_term,
    layout: search.layout,
  }),
  beforeLoad: async ({ search }) => {
    const live = await getNewExoticFrLive();
    if (!live) {
      throw redirect({ to: "/lease-new", search, replace: true });
    }
  },
  loader: async ({ deps }) => {
    if (deps.layout === "classic") return { landing: null };
    const landing = await getNewExoticLanding({
      data: { brand: deps.brand, model: deps.model, utm_term: deps.utm_term },
    });
    return { landing };
  },
  head: ({ match }) => {
    const brand = match.search.brand || "";
    return {
      meta: [
        { title: brand ? `${newExoticHero("fr", brand)} | Palmetto` : newExoticText("fr", "title") },
        { name: "description", content: newExoticText("fr", "description") },
        { name: "robots", content: "index,follow" },
      ],
      links: hreflangLinks("/lease-new", "/fr/credit-bail-neuf"),
    };
  },
  component: CreditBailNeufRoute,
});

function CreditBailNeufRoute() {
  const search = Route.useSearch();
  const { landing } = Route.useLoaderData();
  return <NewExoticPage search={search} landing={landing} />;
}
