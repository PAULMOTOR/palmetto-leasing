import { createFileRoute, redirect } from "@tanstack/react-router";
import { HeritagePage, heritageSearch } from "@/components/shopper/heritage-page";
import { heritageText } from "@/lib/i18n/heritage-copy";

export const Route = createFileRoute("/lp/heritage")({
  validateSearch: heritageSearch,
  beforeLoad: ({ search }) => {
    if (!search.tier && !search.make && !search.q && !search.dealer && !search.model && !search.year && !search.monthly) {
      throw redirect({ to: "/lp/heritage", search: { tier: "A" } as never, replace: true });
    }
  },
  head: () => ({
    meta: [
      { title: heritageText("en", "title") },
      { name: "description", content: heritageText("en", "description") },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: HeritagePage,
});
