import { createFileRoute } from "@tanstack/react-router";
import { TermsCopy } from "@/components/legal/terms-copy";
import { t } from "@/lib/i18n/copy";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/fr/conditions")({
  component: TermsCopy,
  head: () => ({
    meta: [
      { title: t("fr", "termsTitle") },
      { name: "description", content: t("fr", "termsDescription") },
    ],
    links: hreflangLinks("/terms", "/fr/conditions"),
  }),
});
