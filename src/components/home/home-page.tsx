import { Link } from "@tanstack/react-router";
import { BRAND_TAGLINE, HOME_DIRECTION_META, type HomeDirectionId } from "@/lib/brand";
import { CONTACT, telHref } from "@/lib/leasing/contact";
import { MarketplacePreview } from "./marketplace-preview";
import { QuoteDesk } from "./quote-desk";
import { TrustStrip } from "./trust-strip";
import { useHomeInventory } from "./use-home-inventory";

export function HomePage({
  direction,
  preview = false,
}: {
  direction: HomeDirectionId;
  preview?: boolean;
}) {
  const { vehicles, quoteSettings, loading } = useHomeInventory();
  const meta = HOME_DIRECTION_META[direction];

  return (
    <div>
      {preview ? <PreviewBar current={direction} /> : null}
      {direction === "ledger" ? (
        <LedgerHome vehicles={vehicles} quoteSettings={quoteSettings} loading={loading} />
      ) : null}
      {direction === "statement" ? (
        <StatementHome vehicles={vehicles} quoteSettings={quoteSettings} loading={loading} />
      ) : null}
      {direction === "exchange" ? (
        <ExchangeHome vehicles={vehicles} quoteSettings={quoteSettings} loading={loading} />
      ) : null}
      {preview ? (
        <p className="mx-auto max-w-[1280px] px-4 pb-8 text-center text-[12px] text-fg-subtle sm:px-6">
          Preview direction: {meta.name}. {meta.summary}
        </p>
      ) : null}
    </div>
  );
}

function PreviewBar({ current }: { current: HomeDirectionId }) {
  const items: HomeDirectionId[] = ["ledger", "statement", "exchange"];
  return (
    <div className="border-b border-border bg-ink text-ivory">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 px-4 py-2 text-[12px] sm:px-6">
        <p className="tracking-wide uppercase">Homepage preview · noindex</p>
        <div className="flex flex-wrap gap-2">
          {items.map((id) => (
            <Link
              key={id}
              to="/preview/$direction"
              params={{ direction: id }}
              className={
                id === current
                  ? "rounded-full bg-ivory px-3 py-1 font-medium text-ink"
                  : "rounded-full border border-white/20 px-3 py-1 text-ivory/80"
              }
            >
              {HOME_DIRECTION_META[id].name}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

function LedgerHome({
  vehicles,
  quoteSettings,
  loading,
}: {
  vehicles: ReturnType<typeof useHomeInventory>["vehicles"];
  quoteSettings: ReturnType<typeof useHomeInventory>["quoteSettings"];
  loading: boolean;
}) {
  return (
    <>
      <section className="bg-ink text-ivory">
        <div className="mx-auto grid max-w-[1280px] gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:py-16">
          <div>
            <p className="text-[11px] font-medium tracking-[0.22em] text-ivory/60 uppercase">
              Dealer-neutral lease finance
            </p>
            <h1 className="mt-4 max-w-xl font-display text-4xl tracking-tight sm:text-5xl">
              See the payment before you choose the car.
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-ivory/75 sm:text-[15px]">
              {BRAND_TAGLINE} Palmetto quotes luxury, exotic, and collector leases in Canada with
              transparent rates, a secure application, and a person on the file.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="#quote"
                className="inline-flex h-11 items-center rounded-full bg-ivory px-5 text-sm font-medium text-ink"
              >
                Run a live quote
              </a>
              <a
                href={telHref()}
                className="inline-flex h-11 items-center rounded-full border border-white/20 px-5 text-sm font-medium text-ivory"
              >
                {CONTACT.phoneDisplay}
              </a>
            </div>
            <div className="mt-10">
              <TrustStrip tone="ink" />
            </div>
          </div>
          <QuoteDesk
            vehicles={vehicles}
            quoteSettings={quoteSettings}
            loading={loading}
            tone="ink"
          />
        </div>
      </section>
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
        <MarketplacePreview vehicles={vehicles} loading={loading} />
      </div>
    </>
  );
}

function StatementHome({
  vehicles,
  quoteSettings,
  loading,
}: {
  vehicles: ReturnType<typeof useHomeInventory>["vehicles"];
  quoteSettings: ReturnType<typeof useHomeInventory>["quoteSettings"];
  loading: boolean;
}) {
  return (
    <div className="mx-auto max-w-[880px] px-4 py-12 sm:px-6">
      <p className="text-center text-[11px] font-medium tracking-[0.22em] text-accent uppercase">
        Palmetto statement
      </p>
      <h1 className="mt-3 text-center font-display text-4xl tracking-tight text-fg sm:text-5xl">
        Your lease, written as a payment.
      </h1>
      <p className="mx-auto mt-4 max-w-xl text-center text-sm leading-relaxed text-fg-muted">
        {BRAND_TAGLINE} Start with the monthly. Inventory follows, credited to the selling dealer.
      </p>
      <div className="mt-8">
        <QuoteDesk vehicles={vehicles} quoteSettings={quoteSettings} loading={loading} />
      </div>
      <div className="mt-8">
        <TrustStrip />
      </div>
      <MarketplacePreview
        vehicles={vehicles}
        loading={loading}
        heading="Then choose from dealer inventory"
      />
    </div>
  );
}

function ExchangeHome({
  vehicles,
  quoteSettings,
  loading,
}: {
  vehicles: ReturnType<typeof useHomeInventory>["vehicles"];
  quoteSettings: ReturnType<typeof useHomeInventory>["quoteSettings"];
  loading: boolean;
}) {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6">
      <div className="max-w-2xl">
        <p className="text-[11px] font-medium tracking-[0.22em] text-accent uppercase">
          Finance desk
        </p>
        <h1 className="mt-3 font-display text-4xl tracking-tight text-fg">
          Quote on the left. Dealer cars on the right.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-fg-muted">
          {BRAND_TAGLINE} The desk prices the lease. The marketplace shows who offers each car.
        </p>
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <QuoteDesk vehicles={vehicles} quoteSettings={quoteSettings} loading={loading} />
        </div>
        <MarketplacePreview
          vehicles={vehicles}
          loading={loading}
          limit={8}
          heading="Offered by partner dealers"
        />
      </div>
      <TrustStrip />
    </div>
  );
}
