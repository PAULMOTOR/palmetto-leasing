import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { VehicleNotFound } from "@/components/inventory/vehicle-not-found";
import { SITE_ORIGIN } from "@/lib/leasing/contact";
import { PLUS_APPLICABLE_TAX } from "@/lib/leasing/public-quote";
import { getAdSafeVehicleGate, getVehicleBySlug } from "@/lib/leasing/queries";
import type { VehicleCard } from "@/lib/leasing/types";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { formatCad, formatCadExact } from "@/lib/utils";
import { hreflangLinks } from "@/lib/i18n/head";
import { shopperVehicleBuyMeta } from "@/lib/leasing/buy-view-head";

function vehicleCanonical(slug: string) {
  return `${SITE_ORIGIN}/vehicle/${slug}`;
}

function vehicleOgImage(vehicle: VehicleCard) {
  const thumb = vehicle.thumbnail_url || "";
  if (thumb.startsWith("http")) return thumb;
  if (thumb.startsWith("/")) return `${SITE_ORIGIN}${thumb}`;
  return `${SITE_ORIGIN}/og.jpg`;
}

export const Route = createFileRoute("/_shopper/vehicle/$slug")({
  loader: async ({ params }) => {
    const vehicle = await getVehicleBySlug({ data: { slug: params.slug } });
    if (!vehicle) throw notFound();
    const gate = await getAdSafeVehicleGate({ data: { slug: params.slug } });
    if (gate.excluded) throw redirect({ to: "/" });
    return vehicle;
  },
  head: ({ loaderData, match }) => {
    if (!loaderData) {
      return { meta: [{ title: "Vehicle | Palmetto Leasing" }] };
    }
    const title = vehicleDisplayTitle(loaderData);
    const monthly = formatCadExact(loaderData.monthly_payment_cents);
    const leaseDescription = `Lease the ${title} with Palmetto. From ${monthly}/mo ${PLUS_APPLICABLE_TAX}. Canada-wide leasing and delivery.`;
    const buyMeta = shopperVehicleBuyMeta({
      locale: "en",
      search: match.search,
      title,
      price: formatCad(loaderData.price_cents),
      leaseDescription,
    });
    const description = buyMeta.description;
    const url = vehicleCanonical(loaderData.slug);
    const image = vehicleOgImage(loaderData);
    return {
      meta: [
        { title: `${title} | Palmetto Leasing` },
        { name: "description", content: description },
        ...(buyMeta.robots ? [{ name: "robots", content: buyMeta.robots }] : []),
        { property: "og:title", content: `${title} | Palmetto Leasing` },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:type", content: "website" },
        { property: "og:image", content: image },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `${title} | Palmetto Leasing` },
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
