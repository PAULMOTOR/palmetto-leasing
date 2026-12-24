import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { VehicleQuotePanel } from "@/components/inventory/vehicle-card";
import { DEFAULT_QUOTE_SETTINGS, type QuoteSettings } from "@/lib/leasing/calc";
import { SITE_ORIGIN } from "@/lib/leasing/contact";
import { calculatePublicLease, PLUS_APPLICABLE_TAX } from "@/lib/leasing/public-quote";
import { getVehicleBySlug } from "@/lib/leasing/queries";
import { getQuoteSettings } from "@/lib/leasing/settings";
import type { VehicleCard } from "@/lib/leasing/types";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { offeredBy } from "@/lib/brand";
import { formatCad, formatCadExact, formatNumber } from "@/lib/utils";

function vehicleCanonical(slug: string) {
  return `${SITE_ORIGIN}/vehicle/${slug}`;
}

function vehicleOgImage(vehicle: VehicleCard) {
  const thumb = vehicle.thumbnail_url || "";
  if (thumb.startsWith("http")) return thumb;
  if (thumb.startsWith("/")) return `${SITE_ORIGIN}${thumb}`;
  return `${SITE_ORIGIN}/og.jpg`;
}

export const Route = createFileRoute("/vehicle/$slug")({
  loader: async ({ params }) => {
    const vehicle = await getVehicleBySlug({ data: { slug: params.slug } });
    if (!vehicle) throw notFound();
    return vehicle;
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return { meta: [{ title: "Vehicle | Palmetto Leasing" }] };
    }
    const title = vehicleDisplayTitle(loaderData);
    const monthly = formatCadExact(loaderData.monthly_payment_cents);
    const dealer = offeredBy(loaderData.dealer_name);
    const description = `Lease the ${title} through Palmetto. ${dealer}. From ${monthly}/mo ${PLUS_APPLICABLE_TAX}. Buy from your dealer, lease through Palmetto.`;
    const url = vehicleCanonical(loaderData.slug);
    const image = vehicleOgImage(loaderData);
    return {
      meta: [
        { title: `${title} | Palmetto Leasing` },
        { name: "description", content: description },
        { property: "og:title", content: `${title} | Palmetto Leasing` },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:type", content: "website" },
        { property: "og:image", content: image },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `${title} | Palmetto Leasing` },
        { name: "twitter:description", content: description },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  component: VehicleDetailPage,
  notFoundComponent: VehicleNotFound,
});

function VehicleNotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <p className="text-xs tracking-[0.14em] text-fg-subtle uppercase">404</p>
      <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-fg">
        Vehicle not available
      </h1>
      <p className="mt-2 text-sm text-fg-muted">
        This car is no longer listed for lease on Palmetto.
      </p>
      <Link
        to="/inventory"
        className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-fg px-5 text-sm font-medium text-primary-fg"
      >
        Browse inventory
      </Link>
    </div>
  );
}

function VehicleDetailPage() {
  const vehicle = Route.useLoaderData();
  const navigate = useNavigate();
  const [quoteSettings, setQuoteSettings] = useState<QuoteSettings>(DEFAULT_QUOTE_SETTINGS);

  useEffect(() => {
    void getQuoteSettings()
      .then(setQuoteSettings)
      .catch(() => undefined);
  }, []);

  if (!vehicle) return <VehicleNotFound />;
  const title = vehicleDisplayTitle(vehicle);
  const quote = calculatePublicLease(vehicle.price_cents, quoteSettings);

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 sm:py-10">
      <Link
        to="/inventory"
        className="text-[12px] font-medium tracking-[0.14em] text-fg-muted uppercase transition-colors hover:text-fg"
      >
        ← Inventory
      </Link>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,42%)_minmax(0,1fr)] lg:gap-8">
        <div>
          <div className="overflow-hidden rounded-[var(--radius-xl)] border border-border/80 bg-white shadow-[var(--shadow-card)]">
            <div className="relative aspect-square bg-white">
              {vehicle.thumbnail_url ? (
                <img
                  src={vehicle.thumbnail_url}
                  alt={title}
                  className="h-full w-full object-cover object-center"
                />
              ) : null}
            </div>
          </div>
          <p className="mt-4 text-[12px] font-medium tracking-wide text-fg-muted">
            {offeredBy(vehicle.dealer_name)}
          </p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight text-fg sm:text-3xl">{title}</h1>
          <p className="mt-2 text-sm tabular-nums text-fg-muted">
            {formatCad(vehicle.price_cents)}
            <span className="mx-1.5 text-fg-subtle">·</span>
            {formatNumber(vehicle.mileage)} KM
          </p>
          <p className="mt-3 text-lg font-medium tabular-nums text-fg">
            From {formatCadExact(quote.monthlyPaymentCents)}/mo
          </p>
          <p className="text-[12px] text-fg-subtle">{PLUS_APPLICABLE_TAX}</p>
          {vehicle.description ? (
            <p className="mt-4 text-sm leading-relaxed text-fg-muted">{vehicle.description}</p>
          ) : null}
        </div>

        <div className="min-h-[32rem] overflow-hidden rounded-[var(--radius-xl)] border border-border bg-surface shadow-[var(--shadow-card)]">
          <VehicleQuotePanel
            vehicle={vehicle}
            baseSettings={quoteSettings}
            onClose={() => {
              void navigate({ to: "/" });
            }}
          />
        </div>
      </div>
    </div>
  );
}
