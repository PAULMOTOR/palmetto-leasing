import { Link } from "@tanstack/react-router";
import { offeredBy } from "@/lib/brand";
import { PLUS_APPLICABLE_TAX } from "@/lib/leasing/public-quote";
import type { VehicleCard } from "@/lib/leasing/types";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { formatCad, formatCadExact, formatNumber } from "@/lib/utils";

export function MarketplacePreview({
  vehicles,
  loading,
  limit = 6,
  heading = "Dealer marketplace",
}: {
  vehicles: VehicleCard[];
  loading: boolean;
  limit?: number;
  heading?: string;
}) {
  const preview = vehicles.slice(0, limit);

  return (
    <section className="py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium tracking-[0.18em] text-accent uppercase">Inventory</p>
          <h2 className="mt-2 font-display text-2xl tracking-tight text-fg sm:text-3xl">{heading}</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-fg-muted">
            Secondary to the payment. Each car is offered by the selling dealer. Palmetto provides
            the lease.
          </p>
        </div>
        <Link
          to="/inventory"
          className="inline-flex h-10 items-center rounded-full border border-border px-4 text-sm font-medium text-fg"
        >
          View all inventory
        </Link>
      </div>

      {loading ? (
        <p className="mt-8 text-sm text-fg-muted">Loading marketplace…</p>
      ) : preview.length === 0 ? (
        <p className="mt-8 text-sm text-fg-muted">No photographed listings are available yet.</p>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {preview.map((vehicle) => {
            const title = vehicleDisplayTitle(vehicle);
            return (
              <Link
                key={vehicle.id}
                to="/vehicle/$slug"
                params={{ slug: vehicle.slug }}
                className="group overflow-hidden rounded-[var(--radius-xl)] border border-border bg-surface shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-card-hover)]"
              >
                <div className="aspect-[4/3] bg-white">
                  {vehicle.thumbnail_url ? (
                    <img
                      src={vehicle.thumbnail_url}
                      alt={title}
                      className="h-full w-full object-cover object-center"
                    />
                  ) : null}
                </div>
                <div className="px-4 py-4">
                  <p className="text-[12px] text-fg-muted">{offeredBy(vehicle.dealer_name)}</p>
                  <h3 className="mt-1 text-sm font-medium text-fg">{title}</h3>
                  <p className="mt-1 text-[12px] tabular-nums text-fg-muted">
                    {formatCad(vehicle.price_cents)} · {formatNumber(vehicle.mileage)} km
                  </p>
                  <p className="mt-2 font-medium tabular-nums text-price">
                    From {formatCadExact(vehicle.monthly_payment_cents)}/mo
                  </p>
                  <p className="text-[11px] text-fg-subtle">{PLUS_APPLICABLE_TAX}</p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
