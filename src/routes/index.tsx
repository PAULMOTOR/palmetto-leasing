import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronDown, ChevronLeft, ChevronRight, Loader2, Phone, Search, X } from "lucide-react";
import { z } from "zod";
import { VehicleCard } from "@/components/inventory/vehicle-card";
import { bootstrapInventory, listVehicles } from "@/lib/leasing/queries";
import {
  MONTHLY_RANGES,
  type MonthlyRangeId,
  inMonthlyRange,
  DEFAULT_QUOTE_SETTINGS,
  type QuoteSettings,
} from "@/lib/leasing/calc";
import { CONTACT, telHref, whatsappHref } from "@/lib/leasing/contact";
import { getQuoteSettings } from "@/lib/leasing/settings";
import type { VehicleCard as VehicleCardType } from "@/lib/leasing/types";
import { cn } from "@/lib/utils";
import { canonicalMake, uniqueCanonicalMakes } from "@/lib/leasing/makes";

const SORT_OPTIONS = [
  { value: "price_desc", label: "Price: high to low" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "newest", label: "Newest" },
  { value: "monthly", label: "Monthly payment" },
] as const;

type SortId = (typeof SORT_OPTIONS)[number]["value"];

const MONTHLY_IDS = MONTHLY_RANGES.map((r) => r.id);

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>) => {
    const dealer =
      typeof search.dealer === "string" && /^[a-z0-9-]{2,64}$/i.test(search.dealer)
        ? search.dealer.toLowerCase()
        : undefined;
    const make = typeof search.make === "string" && search.make.trim() ? search.make.trim() : undefined;
    const model =
      typeof search.model === "string" && search.model.trim() ? search.model.trim() : undefined;
    const year =
      typeof search.year === "string" && /^(19|20)\d{2}$/.test(search.year)
        ? search.year
        : typeof search.year === "number" && search.year >= 1980
          ? String(search.year)
          : undefined;
    const monthly =
      typeof search.monthly === "string" && MONTHLY_IDS.includes(search.monthly as MonthlyRangeId)
        ? (search.monthly as MonthlyRangeId)
        : undefined;
    const q = typeof search.q === "string" && search.q.trim() ? search.q.trim().slice(0, 80) : undefined;
    const sort =
      typeof search.sort === "string" && SORT_OPTIONS.some((s) => s.value === search.sort)
        ? (search.sort as SortId)
        : undefined;
    const pageRaw = typeof search.page === "number" ? search.page : Number(search.page);
    const page = Number.isFinite(pageRaw) && pageRaw > 1 ? Math.floor(pageRaw) : undefined;
    return z
      .object({
        dealer: z.string().optional(),
        make: z.string().optional(),
        model: z.string().optional(),
        year: z.string().optional(),
        monthly: z.enum(["1000-1999", "2000-2999", "3000-3999", "4000-4999", "5000+"]).optional(),
        q: z.string().optional(),
        sort: z.enum(["price_asc", "price_desc", "newest", "monthly"]).optional(),
        page: z.number().optional(),
      })
      .parse({ dealer, make, model, year, monthly, q, sort, page });
  },
  component: InventoryPage,
});

/** Cards per page. Full catalog stays in memory so filters still run over every car. */
const PAGE_SIZE_OPTIONS = [12, 24, 48, 96] as const;
const DEFAULT_PAGE_SIZE = 24;

type InventorySearch = {
  dealer?: string;
  make?: string;
  model?: string;
  year?: string;
  monthly?: MonthlyRangeId;
  q?: string;
  sort?: SortId;
  page?: number;
};

function InventoryPage() {
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const [vehicles, setVehicles] = useState<VehicleCardType[]>([]);
  const [quoteSettings, setQuoteSettings] = useState<QuoteSettings>(DEFAULT_QUOTE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [queryDraft, setQueryDraft] = useState(search.q || "");
  const gridRef = useRef<HTMLDivElement>(null);

  const dealer = search.dealer || "";
  const year = search.year || "";
  const make = search.make || "";
  const model = search.model || "";
  const monthly = search.monthly || "";
  const q = search.q || "";
  const sort: SortId = search.sort || "price_desc";
  const page = search.page || 1;

  const patchSearch = (patch: InventorySearch, resetPage = true) => {
    const next: InventorySearch = {
      dealer: dealer || undefined,
      make: make || undefined,
      model: model || undefined,
      year: year || undefined,
      monthly: monthly || undefined,
      q: q || undefined,
      sort: sort === "price_desc" ? undefined : sort,
      page: page > 1 ? page : undefined,
      ...patch,
    };
    if (resetPage) next.page = undefined;
    void navigate({
      search: {
        dealer: next.dealer || undefined,
        make: next.make || undefined,
        model: next.model || undefined,
        year: next.year || undefined,
        monthly: next.monthly || undefined,
        q: next.q || undefined,
        sort: next.sort && next.sort !== "price_desc" ? next.sort : undefined,
        page: next.page && next.page > 1 ? next.page : undefined,
      },
      replace: true,
    });
  };

  useEffect(() => {
    setQueryDraft(search.q || "");
  }, [search.q]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [list, qs] = await Promise.all([
          listVehicles({ data: { sort: "price_desc" } }),
          getQuoteSettings().catch(() => DEFAULT_QUOTE_SETTINGS),
        ]);
        if (cancelled) return;
        setVehicles(list);
        setQuoteSettings(qs);
        void bootstrapInventory();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const dealers = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of vehicles) {
      if (!v.dealership_id || map.has(v.dealership_id)) continue;
      map.set(v.dealership_id, v.dealer_name || v.dealership_id);
    }
    return [...map.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
  }, [vehicles]);

  const dealerPool = useMemo(() => {
    if (!dealer) return vehicles;
    return vehicles.filter((v) => v.dealership_id === dealer);
  }, [vehicles, dealer]);

  const years = useMemo(
    () => [...new Set(dealerPool.map((v) => v.year))].sort((a, b) => b - a),
    [dealerPool],
  );
  const makes = useMemo(
    () => uniqueCanonicalMakes(dealerPool.map((v) => v.make)),
    [dealerPool],
  );
  const models = useMemo(() => {
    const pool = make
      ? dealerPool.filter((v) => canonicalMake(v.make) === make)
      : dealerPool;
    return [...new Set(pool.map((v) => v.model))].sort();
  }, [dealerPool, make]);

  const filtered = useMemo(() => {
    let list = dealerPool;
    if (year) list = list.filter((v) => String(v.year) === year);
    if (make) list = list.filter((v) => canonicalMake(v.make) === make);
    if (model) list = list.filter((v) => v.model === model);
    if (monthly) list = list.filter((v) => inMonthlyRange(v.monthly_payment_cents, monthly));
    if (q) {
      const needle = q.toLowerCase();
      list = list.filter((v) =>
        `${v.year} ${v.make} ${v.model} ${v.trim} ${v.exterior_color} ${v.dealer_name}`
          .toLowerCase()
          .includes(needle),
      );
    }
    const sorted = list.slice();
    switch (sort) {
      case "price_asc":
        sorted.sort((a, b) => a.price_cents - b.price_cents);
        break;
      case "newest":
        sorted.sort((a, b) => b.year - a.year || b.price_cents - a.price_cents);
        break;
      case "monthly":
        sorted.sort((a, b) => a.monthly_payment_cents - b.monthly_payment_cents);
        break;
      default:
        sorted.sort((a, b) => b.price_cents - a.price_cents);
    }
    return sorted;
  }, [dealerPool, year, make, model, monthly, q, sort]);

  const catalogCount = vehicles.length;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * pageSize;
  const paged = useMemo(
    () => filtered.slice(pageStart, pageStart + pageSize),
    [filtered, pageStart, pageSize],
  );
  const rangeFrom = filtered.length === 0 ? 0 : pageStart + 1;
  const rangeTo = Math.min(pageStart + pageSize, filtered.length);
  const columns = useGridColumns();
  const ordered = useMemo(() => {
    if (!expandedId) return paged;
    const index = paged.findIndex((v) => v.id === expandedId);
    if (index < 0) return paged;
    const rowStart = index - (index % columns);
    if (rowStart === index) return paged;
    const next = paged.slice();
    const [item] = next.splice(index, 1);
    if (!item) return paged;
    next.splice(rowStart, 0, item);
    return next;
  }, [paged, expandedId, columns]);

  useEffect(() => {
    setExpandedId(null);
  }, [dealer, year, make, model, monthly, q, sort, pageSize, currentPage]);

  const goToPage = (next: number) => {
    const clamped = Math.min(Math.max(1, next), pageCount);
    if (clamped === currentPage) return;
    patchSearch({ page: clamped > 1 ? clamped : undefined }, false);
    setExpandedId(null);
    requestAnimationFrame(() => {
      gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const hasFilters = Boolean(dealer || year || make || model || monthly || q || sort !== "price_desc");
  const heroThumbs = useMemo(
    () => paged.slice(0, 3).map((v) => v.thumbnail_url).filter(Boolean),
    [paged],
  );
  const clearFilters = () => {
    setQueryDraft("");
    void navigate({ search: {}, replace: true });
  };

  const wa = whatsappHref();

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-10 sm:px-6">
      <HeroImagePreloads urls={heroThumbs} />

      <section className="border-b border-border/70 pt-8 pb-8 sm:pt-10 sm:pb-10">
        <p className="text-[11px] font-medium tracking-[0.22em] text-palmetto uppercase">
          Secure application · transparent payment
        </p>
        <h1 className="mt-3 max-w-2xl font-display text-3xl font-medium tracking-tight text-fg sm:text-4xl">
          Lease a luxury, exotic, or collector car in Canada.
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-fg-muted sm:text-[15px]">
          Photographed inventory, a live monthly quote, and 5-minute approval — with Canada-wide
          leasing and delivery from Palmetto.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <a
            href="#inventory-grid"
            className="inline-flex h-11 items-center justify-center rounded-full bg-palmetto px-5 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            Browse inventory
          </a>
          <a
            href={telHref()}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-brass px-5 text-sm font-medium text-palmetto transition-colors hover:bg-surface"
          >
            <Phone className="size-4" aria-hidden />
            {CONTACT.phoneDisplay}
          </a>
          {wa ? (
            <a
              href={wa}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center rounded-full border border-border px-5 text-sm font-medium text-fg-muted transition-colors hover:text-fg"
            >
              WhatsApp
            </a>
          ) : null}
        </div>
      </section>

      <section
        aria-label="Why Palmetto"
        className="grid gap-4 border-b border-border/70 py-6 sm:grid-cols-2 lg:grid-cols-4"
      >
        {[
          { title: "Secure application", body: "Apply online with a live monthly quote, plus applicable tax." },
          { title: "5-minute approval", body: "Apply online and hear back while the car is still in view." },
          { title: "Canada-wide", body: "Leasing and delivery for buyers from coast to coast." },
          {
            title: "Talk to us",
            body: CONTACT.phoneDisplay,
            href: telHref(),
          },
        ].map((item) => (
          <div key={item.title} className="rounded-[var(--radius-lg)] bg-surface px-4 py-4 shadow-[var(--shadow-card)]">
            <p className="text-[11px] font-medium tracking-[0.16em] text-brass uppercase">{item.title}</p>
            {item.href ? (
              <a href={item.href} className="mt-1 block text-sm font-medium text-palmetto hover:underline">
                {item.body}
              </a>
            ) : (
              <p className="mt-1 text-sm leading-relaxed text-fg-muted">{item.body}</p>
            )}
          </div>
        ))}
      </section>

      <div
        id="inventory-filters"
        className="sticky top-[4.75rem] z-30 border-b border-border/70 bg-[var(--color-bg)]/95 py-4 backdrop-blur-md sm:top-[5.25rem]"
      >
        <p className="mb-2.5 text-[13px] text-fg-muted">
          {loading
            ? "Loading…"
            : `${filtered.length} Available Vehicle${filtered.length === 1 ? "" : "s"}`}
          {hasFilters && catalogCount > 0 && filtered.length !== catalogCount ? (
            <span className="text-fg-subtle"> · of {catalogCount}</span>
          ) : null}
          {!loading && filtered.length > pageSize ? (
            <span className="text-fg-subtle">
              {" "}
              · {rangeFrom}–{rangeTo}
            </span>
          ) : null}
        </p>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="relative inline-flex min-w-[12rem] flex-1 items-center gap-2 text-[13px] text-fg-muted sm:max-w-xs">
            <Search className="size-3.5 opacity-60" aria-hidden />
            <input
              type="search"
              value={queryDraft}
              onChange={(e) => setQueryDraft(e.target.value)}
              onBlur={() => patchSearch({ q: queryDraft.trim() || undefined })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  patchSearch({ q: queryDraft.trim() || undefined });
                }
              }}
              placeholder="Search make, model, colour…"
              className="h-8 w-full bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-subtle"
              aria-label="Search inventory"
            />
          </label>
          <FilterSelect
            label="Dealer"
            value={dealer}
            onChange={(v) =>
              patchSearch({ dealer: v || undefined, year: undefined, make: undefined, model: undefined })
            }
            options={dealers}
          />
          <FilterSelect
            label="Year"
            value={year}
            onChange={(v) => patchSearch({ year: v || undefined })}
            options={years.map((y) => ({ value: String(y), label: String(y) }))}
          />
          <FilterSelect
            label="Make"
            value={make}
            onChange={(v) => patchSearch({ make: v || undefined, model: undefined })}
            options={makes.map((m) => ({ value: m, label: m }))}
          />
          <FilterSelect
            label="Model"
            value={model}
            onChange={(v) => patchSearch({ model: v || undefined })}
            options={models.map((m) => ({ value: m, label: m }))}
          />
          <FilterSelect
            label="Monthly Pmnt"
            value={monthly}
            onChange={(v) => patchSearch({ monthly: (v as MonthlyRangeId) || undefined })}
            options={MONTHLY_RANGES.map((r) => ({ value: r.id, label: r.label }))}
          />
          <FilterSelect
            label="Sort"
            value={sort}
            onChange={(v) => patchSearch({ sort: (v as SortId) || "price_desc" })}
            options={SORT_OPTIONS.map((s) => ({ value: s.value, label: s.label }))}
            allowEmpty={false}
          />
          <FilterSelect
            label="Per page"
            value={String(pageSize)}
            onChange={(v) => setPageSize(Number(v) || DEFAULT_PAGE_SIZE)}
            options={PAGE_SIZE_OPTIONS.map((n) => ({
              value: String(n),
              label: `${n} per page`,
            }))}
            allowEmpty={false}
          />
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-[13px] text-fg-muted transition-colors hover:text-fg"
            >
              <X className="size-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="pt-6">
        {loading ? (
          <div className="flex min-h-[40vh] items-center justify-center text-fg-muted">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-[var(--radius-xl)] border border-border bg-surface px-6 py-16 text-center">
            <p className="text-sm text-fg-muted">No vehicles match these filters.</p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 text-sm font-medium text-accent hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div ref={gridRef} id="inventory-grid" className="scroll-mt-36 sm:scroll-mt-44">
            <div
              key={currentPage}
              className="grid min-w-0 grid-cols-1 gap-4 overflow-x-clip sm:grid-cols-2 sm:gap-5 lg:grid-cols-3"
            >
              {ordered.map((v, i) => (
                <VehicleCard
                  key={v.id}
                  vehicle={v}
                  index={i}
                  expanded={expandedId === v.id}
                  onToggleLease={() => {
                    setExpandedId((id) => (id === v.id ? null : v.id));
                  }}
                  quoteSettings={quoteSettings}
                />
              ))}
            </div>
            <InventoryPager
              page={currentPage}
              pageCount={pageCount}
              from={rangeFrom}
              to={rangeTo}
              total={filtered.length}
              pageSize={pageSize}
              onPage={goToPage}
              onPageSize={(n) => setPageSize(n)}
            />
          </div>
        )}
      </div>

      <p className="mt-8 text-center text-[12px] text-fg-subtle">
        New to leasing?{" "}
        <Link to="/how-it-works" className="text-fg-muted underline-offset-2 hover:underline">
          See how it works
        </Link>
      </p>
    </div>
  );
}

function useGridColumns() {
  const [cols, setCols] = useState(1);
  useEffect(() => {
    const read = () => {
      const width = window.innerWidth;
      setCols(width >= 1024 ? 3 : width >= 640 ? 2 : 1);
    };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return cols;
}

function paginationItems(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const items: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) items.push("ellipsis");
  for (let p = start; p <= end; p++) items.push(p);
  if (end < total - 1) items.push("ellipsis");
  items.push(total);
  return items;
}

function InventoryPager({
  page,
  pageCount,
  from,
  to,
  total,
  pageSize,
  onPage,
  onPageSize,
}: {
  page: number;
  pageCount: number;
  from: number;
  to: number;
  total: number;
  pageSize: number;
  onPage: (n: number) => void;
  onPageSize: (n: number) => void;
}) {
  const items = paginationItems(page, pageCount);
  return (
    <nav
      className="mt-8 flex flex-col items-center gap-3 sm:mt-10"
      aria-label="Inventory pages"
    >
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <p className="text-[13px] text-fg-muted">
          {from}–{to} of {total}
        </p>
        <FilterSelect
          label="Per page"
          value={String(pageSize)}
          onChange={(v) => onPageSize(Number(v) || DEFAULT_PAGE_SIZE)}
          options={PAGE_SIZE_OPTIONS.map((n) => ({
            value: String(n),
            label: `${n} per page`,
          }))}
          allowEmpty={false}
        />
      </div>
      {pageCount > 1 ? (
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
          className="inline-flex size-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:pointer-events-none disabled:opacity-30"
        >
          <ChevronLeft className="size-4" />
        </button>

        <p className="min-w-[7.5rem] text-center text-[13px] text-fg sm:hidden">
          Page {page} of {pageCount}
        </p>

        <div className="hidden items-center gap-0.5 sm:flex">
          {items.map((item, i) =>
            item === "ellipsis" ? (
              <span
                key={`e-${i}`}
                className="inline-flex h-10 min-w-8 items-center justify-center px-1 text-[13px] text-fg-subtle"
                aria-hidden
              >
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPage(item)}
                aria-label={`Page ${item}`}
                aria-current={item === page ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 min-w-10 items-center justify-center rounded-full px-3 text-[13px] transition-colors",
                  item === page
                    ? "bg-primary text-primary-fg"
                    : "text-fg-muted hover:bg-surface-2 hover:text-fg",
                )}
              >
                {item}
              </button>
            ),
          )}
        </div>

        <button
          type="button"
          onClick={() => onPage(page + 1)}
          disabled={page >= pageCount}
          aria-label="Next page"
          className="inline-flex size-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:pointer-events-none disabled:opacity-30"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      ) : null}
    </nav>
  );
}

function HeroImagePreloads({ urls }: { urls: string[] }) {
  useEffect(() => {
    const links: HTMLLinkElement[] = [];
    urls.slice(0, 3).forEach((href, i) => {
      if (!href || href.startsWith("data:")) return;
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "image";
      link.href = href;
      link.setAttribute("fetchpriority", "high");
      if (i === 1) link.media = "(min-width: 640px)";
      if (i === 2) link.media = "(min-width: 1024px)";
      document.head.appendChild(link);
      links.push(link);
    });
    return () => {
      for (const link of links) link.remove();
    };
  }, [urls.join("\n")]);
  return null;
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  allowEmpty = true,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  allowEmpty?: boolean;
}) {
  return (
    <label className="relative inline-flex cursor-pointer items-center gap-1 text-[13px] text-fg-muted transition-colors hover:text-fg">
      <span className={cn("font-medium", value ? "text-fg" : "text-fg-muted")}>
        {value ? options.find((o) => o.value === value)?.label || value : label}
      </span>
      <ChevronDown className="size-3.5 opacity-50" aria-hidden />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0"
        aria-label={label}
      >
        {allowEmpty ? <option value="">{label}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
