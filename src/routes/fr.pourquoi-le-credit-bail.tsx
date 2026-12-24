import { createFileRoute } from "@tanstack/react-router";
import { WhyLeasePage } from "@/components/shopper/why-lease-page";
import { t } from "@/lib/i18n/copy";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/fr/pourquoi-le-credit-bail")({
  component: WhyLeasePage,
  head: () => ({
    meta: [
      { title: t("fr", "whyLeasePageTitle") },
      { name: "description", content: t("fr", "whyLeasePageDescription") },
    ],
    links: hreflangLinks("/why-lease", "/fr/pourquoi-le-credit-bail"),
  }),
});
