import { createFileRoute, redirect } from "@tanstack/react-router";
import { HeritagePage, heritageSearch } from "@/components/shopper/heritage-page";
import { heritageText } from "@/lib/i18n/heritage-copy";

export const Route = createFileRoute("/fr/lp/heritage")({
  validateSearch: heritageSearch,
  beforeLoad: ({ search }) => {
    if (!search.tier && !search.make && !search.q && !search.dealer && !search.model && !search.year && !search.monthly) {
      throw redirect({ to: "/fr/lp/heritage", search: { tier: "A" } as never, replace: true });
    }
  },
  head: () => ({
    meta: [
      { title: heritageText("fr", "title") },
      { name: "description", content: heritageText("fr", "description") },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: HeritagePage,
});
