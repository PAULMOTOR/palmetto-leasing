import { Link } from "@tanstack/react-router";
import {
  COLLECTOR_SCENARIO_VALUES,
  collectorLeaseExample,
} from "@/lib/leasing/collector-lease-example";
import { formatCad, formatCadExact } from "@/lib/utils";

const HAGERTY_INDEX_URL =
  "https://www.hagerty.com/media/market-trends/this-buffett-of-cars-outperformed-berkshire-hathaway-stock-since-2006/";
const HAGERTY_P1_URL =
  "https://www.hagerty.com/media/market-trends/hagerty-insider/hybrid-hypercar-market-have-the-laferrari-p1-and-918-kept-their-halos/";

const EXAMPLE = collectorLeaseExample();

function residualGapCents(marketCents: number): number {
  return marketCents - EXAMPLE.residualCents;
}

const TOTAL_PAID_CENTS = EXAMPLE.downPaymentCents + EXAMPLE.paymentsTotalCents;

function leasePicture(marketCents: number): string {
  const gap = residualGapCents(marketCents);
  const left =
    gap >= 0
      ? `${formatCad(gap)} is left`
      : `there is a ${formatCad(-gap)} shortfall`;
  return `Total paid over the lease: ${formatCad(EXAMPLE.downPaymentCents)} down + ${formatCadExact(EXAMPLE.paymentsTotalCents)} payments = ${formatCadExact(TOTAL_PAID_CENTS)}, plus tax. If you sell at the illustrated value after paying off the ${formatCad(EXAMPLE.residualCents)} residual, ${left}.`;
}

const SCENARIOS = [
  {
    id: "higher",
    title: "Higher market",
    marketCents: COLLECTOR_SCENARIO_VALUES.higher,
    cash: `You still own the car. In this illustration it is worth ${formatCad(COLLECTOR_SCENARIO_VALUES.higher)}. The full ${formatCad(EXAMPLE.priceCents)} stayed in the vehicle for the whole term. A cash buyer who sells at the same value gets ${formatCad(COLLECTOR_SCENARIO_VALUES.higher)} back on ${formatCad(EXAMPLE.priceCents)} spent.`,
    lease: `At the end of the lease you are responsible for the ${formatCad(EXAMPLE.residualCents)} residual. In this illustration the car is worth ${formatCad(COLLECTOR_SCENARIO_VALUES.higher)}. You can buy it at the ${formatCad(EXAMPLE.buyoutAtTermCents)} buyout, or sell it and keep the ${formatCad(residualGapCents(COLLECTOR_SCENARIO_VALUES.higher))} above the residual. ${leasePicture(COLLECTOR_SCENARIO_VALUES.higher)}`,
  },
  {
    id: "unchanged",
    title: "Flat market",
    marketCents: COLLECTOR_SCENARIO_VALUES.unchanged,
    cash: `You still own the car. In this illustration it is worth ${formatCad(COLLECTOR_SCENARIO_VALUES.unchanged)}, the same as the starting price. The full purchase price stayed in the vehicle. A cash buyer who sells at the same value gets ${formatCad(COLLECTOR_SCENARIO_VALUES.unchanged)} back on ${formatCad(EXAMPLE.priceCents)} spent.`,
    lease: `At the end of the lease you are responsible for the ${formatCad(EXAMPLE.residualCents)} residual. In this illustration the car is worth ${formatCad(COLLECTOR_SCENARIO_VALUES.unchanged)}. You can buy it at the ${formatCad(EXAMPLE.buyoutAtTermCents)} buyout, or sell it and keep the ${formatCad(residualGapCents(COLLECTOR_SCENARIO_VALUES.unchanged))} above the residual. ${leasePicture(COLLECTOR_SCENARIO_VALUES.unchanged)}`,
  },
  {
    id: "lower",
    title: "Lower market",
    marketCents: COLLECTOR_SCENARIO_VALUES.lower,
    cash: `You still own the car. In this illustration it is worth ${formatCad(COLLECTOR_SCENARIO_VALUES.lower)}. The ${formatCad(EXAMPLE.priceCents - COLLECTOR_SCENARIO_VALUES.lower)} decline sits with you, because the cash is already in the vehicle. A cash buyer who sells at the same value gets ${formatCad(COLLECTOR_SCENARIO_VALUES.lower)} back on ${formatCad(EXAMPLE.priceCents)} spent.`,
    lease: `At the end of the lease you are responsible for the ${formatCad(EXAMPLE.residualCents)} residual. In this illustration the car is worth ${formatCad(COLLECTOR_SCENARIO_VALUES.lower)}, which is less than the residual. You can buy it at the ${formatCad(EXAMPLE.buyoutAtTermCents)} buyout, or sell it and cover the ${formatCad(EXAMPLE.residualCents - COLLECTOR_SCENARIO_VALUES.lower)} shortfall. ${leasePicture(COLLECTOR_SCENARIO_VALUES.lower)}`,
  },
] as const;

export function CollectorCarLeasingPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
      <p className="text-center text-[11px] tracking-[0.18em] text-fg-subtle uppercase">Palmetto</p>
      <h1 className="mt-2 text-center text-2xl font-medium tracking-tight text-fg sm:text-3xl">
        Collector car leasing and keeping capital free
      </h1>
      <p className="mx-auto mt-4 max-w-2xl text-center text-sm leading-relaxed text-fg-muted">
        Some collector cars hold their value, and some lose it. Paying cash puts the full price into
        one vehicle. A lease uses a down payment and monthly payments, so more of that capital can
        stay available for other uses. This page explains that trade-off with the same quote figures
        Palmetto shows on a listing.
      </p>

      <section className="mt-10">
        <h2 className="text-lg font-medium tracking-tight text-fg">How a Palmetto quote is built</h2>
        <ul className="mt-4 space-y-4">
          <li className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]">
            <p className="text-sm leading-relaxed text-fg-muted">
              <span className="font-medium text-fg">Cash down.</span> The public quote starts at 20%
              down. Cars priced at $300,000 or more require at least 20% down. Cars priced at
              $1,000,000 or more require at least 30% down.
            </p>
          </li>
          <li className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]">
            <p className="text-sm leading-relaxed text-fg-muted">
              <span className="font-medium text-fg">Term and residual.</span> Shoppers can quote 25,
              37, 49, or 61 months. The residual follows the term schedule: 63%, 52%, 41%, or 32% of
              price at 6,000 km a year. Extra kilometres reduce that residual. The live quote uses
              7.99% APR. Taxes are extra.
            </p>
          </li>
          <li className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]">
            <p className="text-sm leading-relaxed text-fg-muted">
              <span className="font-medium text-fg">End of term.</span> The customer is responsible for the residual at the end of the lease. The quoted residual is the estimated buyout. You can buy the car at that buyout, or sell it, keep anything above the residual, and cover any shortfall. Final terms are only those in the signed lease. Collector listings use this same public quote. There is no separate collector calculator on the site.
            </p>
          </li>
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-medium tracking-tight text-fg">
          Paying $300,000 cash, or putting 20% down
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-fg-muted">
          These figures come from the existing public quote engine. Inputs: price{" "}
          {formatCad(EXAMPLE.priceCents)}, {Math.round(EXAMPLE.downRate * 100)}% down,{" "}
          {EXAMPLE.termMonths} months, {EXAMPLE.kmPerYear.toLocaleString("en-CA")} km a year,{" "}
          {(EXAMPLE.apr * 100).toFixed(2)}% APR. The monthly payment is {formatCadExact(EXAMPLE.monthlyPaymentCents)}{" "}
          plus applicable tax. Residual is {Math.round(EXAMPLE.residualRate * 100)}% (
          {formatCad(EXAMPLE.residualCents)}). The end-of-term buyout from the quote engine is{" "}
          {formatCad(EXAMPLE.buyoutAtTermCents)}.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]">
            <p className="text-[11px] tracking-[0.16em] text-fg-subtle uppercase">Pay cash</p>
            <p className="mt-2 text-sm leading-relaxed text-fg-muted">
              You put {formatCad(EXAMPLE.priceCents)} into the car at the start. That capital stays
              in the vehicle. If the market value later rises or falls, that change is yours because
              you own the car.
            </p>
          </div>
          <div className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]">
            <p className="text-[11px] tracking-[0.16em] text-fg-subtle uppercase">Lease with 20% down</p>
            <p className="mt-2 text-sm leading-relaxed text-fg-muted">
              You put {formatCad(EXAMPLE.downPaymentCents)} down and keep{" "}
              {formatCad(EXAMPLE.capitalKeptFreeCents)} from going into the car at signing. Monthly
              payments still come due. Over {EXAMPLE.termMonths} months those payments total{" "}
              {formatCadExact(EXAMPLE.paymentsTotalCents)} plus applicable tax. Keeping capital free
              is not the same as avoiding cost.
            </p>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-medium tracking-tight text-fg">
          Three market illustrations, same weight
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-fg-muted">
          The values below are illustrations for a {formatCad(EXAMPLE.priceCents)} car after{" "}
          {EXAMPLE.termMonths} months. They are not forecasts, quotes, or expected results. Leasing
          keeps {formatCad(EXAMPLE.capitalKeptFreeCents)} free at signing. Each card shows the cash
          path and the lease path for the same illustrated value.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {SCENARIOS.map((scenario) => (
            <article
              key={scenario.id}
              className="flex h-full flex-col rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]"
            >
              <p className="text-[11px] tracking-[0.16em] text-fg-subtle uppercase">{scenario.title}</p>
              <p className="mt-2 text-sm font-medium text-fg">
                Illustrated value {formatCad(scenario.marketCents)}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-fg-muted">
                <span className="font-medium text-fg">Cash.</span> {scenario.cash}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-fg-muted">
                <span className="font-medium text-fg">Lease.</span> {scenario.lease}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-medium tracking-tight text-fg">Market context, with the other side</h2>
        <div className="mt-4 space-y-4">
          <div className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]">
            <p className="text-sm leading-relaxed text-fg-muted">
              Hagerty reported that, over the past 20 years, its Price Guide Ferrari Index grew 560%
              and its Blue Chip Index grew 311%. The same article notes that the price guide goes
              back to late 2006, and it was published on 2 December 2026.{" "}
              <a
                href={HAGERTY_INDEX_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-fg underline decoration-border underline-offset-2 hover:decoration-fg"
              >
                Hagerty: This Buffet(t) of Cars Outperformed Berkshire Hathaway Stock Since 2006
              </a>
              . Those index moves are history. They are not a forecast for any one car, and they are
              not a Palmetto result.
            </p>
          </div>
          <div className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]">
            <p className="text-sm leading-relaxed text-fg-muted">
              Collector values can also fall. Hagerty wrote that McLaren P1 values lost 49% from the
              beginning of 2018 to the beginning of 2021.{" "}
              <a
                href={HAGERTY_P1_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-fg underline decoration-border underline-offset-2 hover:decoration-fg"
              >
                Hagerty: Hybrid Hypercar Market
              </a>
              . In the 2026 index article, Hagerty also wrote that collector cars “generally don’t make good investments.” Past prices do not tell you what a car will be worth at the end of a lease.
            </p>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-medium tracking-tight text-fg">Approval and next step</h2>
        <p className="mt-3 text-sm leading-relaxed text-fg-muted">
          Approval is for qualified buyers. Apply online in minutes. Applications receive a fast credit review by our team. Quotes on this site are estimates only. Final terms are only those in the signed lease.
        </p>
      </section>

      <p className="mt-8 rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 text-center text-sm leading-relaxed text-fg">
        Not investment advice; past performance doesn't guarantee future results.
      </p>

      <div className="mt-8 flex flex-col items-center gap-3">
        <Link
          to="/"
          search={{ tier: "A" }}
          className="inline-flex h-11 items-center justify-center rounded-full bg-fg px-5 text-sm font-medium text-primary-fg"
        >
          Browse collector cars
        </Link>
        <Link to="/why-lease" className="text-sm text-fg-muted underline-offset-2 hover:text-fg hover:underline">
          Why lease
        </Link>
      </div>
    </div>
  );
}
