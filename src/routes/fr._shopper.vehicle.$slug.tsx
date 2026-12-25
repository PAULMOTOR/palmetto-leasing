import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { VehicleNotFound } from "@/components/inventory/vehicle-not-found";
import { SITE_ORIGIN } from "@/lib/leasing/contact";
import { getAdSafeVehicleGate, getVehicleBySlug } from "@/lib/leasing/queries";
import type { VehicleCard } from "@/lib/leasing/types";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { t } from "@/lib/i18n/copy";
import { formatCadExactLocale } from "@/lib/i18n/format";
import { hreflangLinks } from "@/lib/i18n/head";
import { shopperVehicleBuyMeta } from "@/lib/leasing/buy-view-head";
import { formatCadLocale } from "@/lib/i18n/format";

function vehicleCanonical(slug: string) {
  return `${SITE_ORIGIN}/fr/vehicle/${slug}`;
}

function vehicleOgImage(vehicle: VehicleCard) {
  const thumb = vehicle.thumbnail_url || "";
  if (thumb.startsWith("http")) return thumb;
  if (thumb.startsWith("/")) return `${SITE_ORIGIN}${thumb}`;
  return `${SITE_ORIGIN}/og.jpg`;
}

export const Route = createFileRoute("/fr/_shopper/vehicle/$slug")({
  loader: async ({ params }) => {
    const vehicle = await getVehicleBySlug({ data: { slug: params.slug } });
    if (!vehicle) throw notFound();
    const gate = await getAdSafeVehicleGate({ data: { slug: params.slug } });
    if (gate.excluded) throw redirect({ to: "/fr" });
    return vehicle;
  },
  head: ({ loaderData, match }) => {
    if (!loaderData) {
      return { meta: [{ title: t("fr", "vehicleFallbackTitle") }] };
    }
    const title = vehicleDisplayTitle(loaderData);
    const monthly = formatCadExactLocale(loaderData.monthly_payment_cents, "fr");
    const leaseDescription = t("fr", "vehicleMeta", {
      title,
      monthly,
      tax: t("fr", "plusApplicableTax"),
    });
    const buyMeta = shopperVehicleBuyMeta({
      locale: "fr",
      search: match.search,
      title,
      price: formatCadLocale(loaderData.price_cents, "fr"),
      leaseDescription,
    });
    const description = buyMeta.description;
    const url = vehicleCanonical(loaderData.slug);
    const image = vehicleOgImage(loaderData);
    return {
      meta: [
        { title: t("fr", "vehicleTitle", { title }) },
        { name: "description", content: description },
        ...(buyMeta.robots ? [{ name: "robots", content: buyMeta.robots }] : []),
        { property: "og:title", content: t("fr", "vehicleTitle", { title }) },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:type", content: "website" },
        { property: "og:image", content: image },
        { property: "og:locale", content: "fr_CA" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: t("fr", "vehicleTitle", { title }) },
        { name: "twitter:description", content: description },
      ],
      links: [
        { rel: "canonical", href: url },
        ...hreflangLinks(`/vehicle/${loaderData.slug}`, `/fr/vehicle/${loaderData.slug}`),
      ],
    };
  },
  component: () => null,
  notFoundComponent: VehicleNotFound,
});
