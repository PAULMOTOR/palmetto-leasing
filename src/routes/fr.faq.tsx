import { createFileRoute } from "@tanstack/react-router";
import { FaqPage } from "@/components/shopper/faq-page";
import { t } from "@/lib/i18n/copy";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/fr/faq")({
  component: FaqPage,
  head: () => ({
    meta: [
      { title: t("fr", "faqPageTitle") },
      { name: "description", content: t("fr", "faqPageDescription") },
    ],
    links: hreflangLinks("/faq", "/fr/faq"),
  }),
});
