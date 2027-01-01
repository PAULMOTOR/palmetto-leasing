import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  COLLECTOR_END_VALUES,
  collectorCaseOutcome,
  collectorCaseSeries,
  collectorLeaseExample,
  type CollectorEndValueId,
} from "@/lib/leasing/collector-lease-example";
import { formatCad, formatCadExact } from "@/lib/utils";

const HAGERTY_INDEX_URL =
  "https://www.hagerty.com/media/market-trends/this-buffett-of-cars-outperformed-berkshire-hathaway-stock-since-2006/";
const HAGERTY_P1_URL =
  "https://www.hagerty.com/media/market-trends/hagerty-insider/hybrid-hypercar-market-have-the-laferrari-p1-and-918-kept-their-halos/";

const EXAMPLE = collectorLeaseExample();

const END_OPTIONS: Array<{ id: CollectorEndValueId; label: string }> = [
  { id: "up", label: "Up" },
  { id: "flat", label: "Flat" },
  { id: "down", label: "Down" },
];

function signedCad(cents: number): string {
  const abs = formatCad(Math.abs(cents));
  if (cents > 0) return `+${abs}`;
  if (cents < 0) return `-${abs}`;
  return abs;
}

export function CollectorCarLeasingPage() {
  const [returnPct, setReturnPct] = useState(8);
  const [endId, setEndId] = useState<CollectorEndValueId>("flat");
  const [chartOn, setChartOn] = useState(false);
  const chartRef = useRef<HTMLDivElement>(null);
  const annualRate = returnPct / 100;
  const endValueCents = COLLECTOR_END_VALUES[endId];

  const outcome = useMemo(
    () => collectorCaseOutcome({ annualRate, endValueCents }),
    [annualRate, endValueCents],
  );
  const series = useMemo(
    () => collectorCaseSeries({ annualRate, endValueCents }),
    [annualRate, endValueCents],
  );
  const yDomain = useMemo(() => {
    const values = series.flatMap((point) => [point.cash, point.lease]);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = Math.max(20_000, (max - min) * 0.12);
    return [Math.max(0, Math.floor((min - pad) / 1000) * 1000), Math.ceil((max + pad) / 1000) * 1000] as [
      number,
      number,
    ];
  }, [series]);

  useEffect(() => {
    const node = chartRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setChartOn(true);
      },
      { threshold: 0.35 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="mx-auto max-w-lg px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-center text-[11px] tracking-[0.18em] text-fg-subtle uppercase">Palmetto</p>
      <h1 className="mt-2 text-center text-2xl font-medium tracking-tight text-fg">Keep $400K working.</h1>
      <p className="mt-2 text-center text-sm text-fg-muted">
        {formatCad(EXAMPLE.priceCents)} · {formatCad(EXAMPLE.downPaymentCents)} down ·{" "}
        {EXAMPLE.termMonths} mo
      </p>

      <p className="mt-6 text-center text-[11px] tracking-[0.16em] text-fg-subtle uppercase">Lease vs cash</p>
      <p
        className={`mt-1 text-center text-4xl font-medium tracking-tight tabular-nums ${
          outcome.deltaCents < 0 ? "text-fg" : "text-fg"
        }`}
      >
        {signedCad(outcome.deltaCents)}
      </p>

      <div
        ref={chartRef}
        className="mt-5 rounded-[var(--radius-xl)] border border-border bg-surface px-2 py-3 shadow-[var(--shadow-card)]"
      >
        <div className="h-56 w-full sm:h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--color-border)" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--color-fg-subtle)" }} />
              <YAxis
                domain={yDomain}
                tick={{ fontSize: 11, fill: "var(--color-fg-subtle)" }}
                tickFormatter={(value: number) => `$${Math.round(value / 1000)}k`}
                width={42}
              />
              <Tooltip
                formatter={(value) => formatCad(Math.round(Number(value) * 100))}
                labelFormatter={(month) => `${month} mo`}
              />
              <Line
                type="monotone"
                dataKey="cash"
                name="Cash"
                stroke="#9a9a9a"
                strokeWidth={2}
                dot={false}
                isAnimationActive={chartOn}
                animationDuration={900}
              />
              <Line
                type="monotone"
                dataKey="lease"
                name="Lease"
                stroke="#1a1a1a"
                strokeWidth={2}
                dot={false}
                isAnimationActive={chartOn}
                animationDuration={900}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-1 flex justify-center gap-4 text-[12px]">
          <span className="text-fg-subtle">Cash</span>
          <span className="text-fg">Lease</span>
        </div>
      </div>

      <label className="mt-5 block">
        <span className="flex items-center justify-between text-sm text-fg">
          <span>Return</span>
          <span className="tabular-nums text-fg-muted">{returnPct.toFixed(1)}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={15}
          step={0.1}
          value={returnPct}
          onChange={(event) => setReturnPct(Number(event.target.value))}
          className="mt-2 w-full accent-fg"
          aria-label="Return"
        />
      </label>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {END_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setEndId(option.id)}
            className={`h-11 rounded-full border text-sm font-medium ${
              endId === option.id
                ? "border-fg bg-fg text-primary-fg"
                : "border-border bg-surface text-fg-muted"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-[12px] tabular-nums text-fg-subtle">
        {formatCad(endValueCents)}
      </p>

      <p className="mt-5 text-center text-[12px] leading-relaxed text-fg-muted">
        {formatCadExact(EXAMPLE.monthlyPaymentCents)}/mo · {formatCad(EXAMPLE.buyoutAtTermCents)} buyout ·{" "}
        {(EXAMPLE.apr * 100).toFixed(2)}%
      </p>

      <div className="mt-6 flex justify-center">
        <Link
          to="/"
          search={{ tier: "A" }}
          className="inline-flex h-11 items-center justify-center rounded-full bg-fg px-5 text-sm font-medium text-primary-fg"
        >
          Browse collector cars
        </Link>
      </div>

      <p className="mt-6 text-center text-[12px] leading-relaxed text-fg">
        Illustrative example. Not investment advice; past performance doesn't guarantee future results.
      </p>
      <p className="mt-3 text-center text-[11px] text-fg-subtle">
        <a
          href={HAGERTY_INDEX_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-border underline-offset-2"
        >
          Hagerty indexes
        </a>
        <span className="mx-2">·</span>
        <a
          href={HAGERTY_P1_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-border underline-offset-2"
        >
          Hagerty P1
        </a>
      </p>
    </div>
  );
}
