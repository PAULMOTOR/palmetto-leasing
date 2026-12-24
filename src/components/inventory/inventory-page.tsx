import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Loader2, Search, SlidersHorizontal, X } from "lucide-react";
import { VehicleCard } from "@/components/inventory/vehicle-card";
import { QuoteSheet } from "@/components/inventory/quote-sheet";
import { shopperGridColumns } from "@/lib/leasing/shopper-viewport";
import { useShopperViewport } from "@/lib/leasing/use-shopper-viewport";
import { bootstrapInventory, listVehicles } from "@/lib/leasing/queries";
import {
  MONTHLY_RANGES,
  type MonthlyRangeId,
  DEFAULT_QUOTE_SETTINGS,
  type QuoteSettings,
} from "@/lib/leasing/calc";
import { telHref, whatsappHref } from "@/lib/leasing/contact";
import { getQuoteSettings } from "@/lib/leasing/settings";
import type { VehicleCard as VehicleCardType } from "@/lib/leasing/types";
import { cn } from "@/lib/utils";
import {
  SORT_OPTIONS,
  inventorySearchParams,
  type InventorySearch,
  type SortId,
} from "@/lib/leasing/inventory-search";
import type { InventoryChipFlags, InventoryFacets } from "@/lib/leasing/shopper-inventory";
import { captureLandingAttribution, readAdSession } from "@/lib/analytics/attribution";
/** Cards per page. The server returns only this page of the catalog. */
const PAGE_SIZE_OPTIONS = [12, 24, 48, 96] as const;
const DEFAULT_PAGE_SIZE = 24;
const EMPTY_FACETS: InventoryFacets = { dealers: [], years: [], makes: [], models: [] };
const EMPTY_CHIPS: InventoryChipFlags = {
  ferrari: false,
  porscheGt: false,
  lamborghini: false,
  collector: false,
  under5000: false,
};
const WELCOME_KEY = "palmetto_shopper_welcome_dismissed";
const FILTERS_OPEN_KEY = "palmetto_shopper_filters_open";

type QuickChip = {
  id: string;
  label: string;
  active: boolean;
  apply: () => void;
};

export function InventoryPage() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as InventorySearch;
  const params = useParams({ strict: false }) as { slug?: string };
  const openSlug = params.slug || null;
  const [vehicles, setVehicles] = useState<VehicleCardType[]>([]);
  const [catalogCount, setCatalogCount] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [facets, setFacets] = useState<InventoryFacets>(EMPTY_FACETS);
  const [chipFlags, setChipFlags] = useState<InventoryChipFlags>(EMPTY_CHIPS);
  const [slugPage, setSlugPage] = useState<number | null>(null);
  const [slugInCatalog, setSlugInCatalog] = useState(false);
  const [slugInFiltered, setSlugInFiltered] = useState(false);
  const [quoteSettings, setQuoteSettings] = useState<QuoteSettings>(DEFAULT_QUOTE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [queryDraft, setQueryDraft] = useState(
    search.q != null && search.q !== "" ? String(search.q) : "",
  );
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [miniBar, setMiniBar] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const gridHeaderRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const originRectRef = useRef<DOMRect | null>(null);
  const viewport = useShopperViewport();
  const revealSlug = useRef<string | null>(openSlug);
  const skipPageSizeClose = useRef(true);
  const loadedOnce = useRef(false);
  const bootstrapped = useRef(false);

  const dealer = search.dealer || "";
  const year = search.year || "";
  const make = search.make || "";
  const model = search.model != null && search.model !== "" ? String(search.model) : "";
  const monthly = search.monthly || "";
  const q = search.q != null && search.q !== "" ? String(search.q) : "";
  const sort: SortId = search.sort || "price_desc";
  const page = search.page || 1;
  const tier = search.tier === "A" ? "A" : "";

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
      tier: tier || undefined,
      ...patch,
    };
    if (resetPage) next.page = undefined;
    const nextSearch = inventorySearchParams(next);
    if (openSlug && resetPage) {
      void navigate({
        to: "/",
        search: nextSearch as never,
        replace: true,
        resetScroll: false,
      });
      return;
    }
    void navigate({
      search: nextSearch as never,
      replace: true,
      resetScroll: false,
    });
  };

  useEffect(() => {
    setQueryDraft(search.q != null && search.q !== "" ? String(search.q) : "");
  }, [search.q]);

  useEffect(() => {
    try {
      setWelcomeOpen(localStorage.getItem(WELCOME_KEY) !== "1");
    } catch {
      setWelcomeOpen(true);
    }
  }, []);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(FILTERS_OPEN_KEY) === "1") setFiltersOpen(true);
    } catch {
      /* private mode */
    }
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const compact = window.innerWidth < 640 || window.innerHeight <= 500;
      if (!compact) {
        setMiniBar(false);
        return;
      }
      const header = document.querySelector("header");
      const headerHeight = header?.getBoundingClientRect().height ?? 76;
      const bottom = gridHeaderRef.current?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY;
      setMiniBar(bottom < headerHeight);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!loadedOnce.current) setLoading(true);
      try {
        captureLandingAttribution();
        const adSafe = readAdSession();
        const [result, qs] = await Promise.all([
          listVehicles({
            data: {
              dealer: dealer || undefined,
              make: make || undefined,
              model: model || undefined,
              year: year || undefined,
              monthly: (monthly || undefined) as MonthlyRangeId | undefined,
              q: q || undefined,
              sort,
              page,
              pageSize,
              tier: tier === "A" ? "A" : undefined,
              slug: openSlug || undefined,
              adSafe: adSafe || undefined,
            },
          }),
          getQuoteSettings().catch(() => DEFAULT_QUOTE_SETTINGS),
        ]);
        if (cancelled) return;
        setVehicles(result.vehicles);
        setCatalogCount(result.catalogCount);
        setFilteredCount(result.total);
        setFacets(result.facets);
        setChipFlags(result.chips);
        setSlugPage(result.slugPage);
        setSlugInCatalog(result.slugInCatalog);
        setSlugInFiltered(result.slugInFiltered);
        setQuoteSettings(qs);
        loadedOnce.current = true;
        if (!bootstrapped.current) {
          bootstrapped.current = true;
          void bootstrapInventory();
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dealer, year, make, model, monthly, q, sort, page, pageSize, tier, openSlug]);

  const dealers = facets.dealers;
  const years = facets.years;
  const makes = facets.makes;
  const models = facets.models;

  const expandedId = useMemo(() => {
    if (!openSlug) return null;
    return vehicles.find((v) => v.slug === openSlug)?.id ?? null;
  }, [openSlug, vehicles]);

  const pageCount = Math.max(1, Math.ceil(filteredCount / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * pageSize;
  const paged = vehicles;
  const rangeFrom = filteredCount === 0 ? 0 : pageStart + 1;
  const rangeTo = Math.min(pageStart + pageSize, filteredCount);
  const columns = useGridColumns();
  const ordered = useMemo(() => {
    if (!expandedId || viewport.sheet) return paged;
    const index = paged.findIndex((v) => v.id === expandedId);
    if (index < 0) return paged;
    const rowStart = index - (index % columns);
    if (rowStart === index) return paged;
    const next = paged.slice();
    const [item] = next.splice(index, 1);
    if (!item) return paged;
    next.splice(rowStart, 0, item);
    return next;
  }, [paged, expandedId, columns, viewport.sheet]);

  useEffect(() => {
    if (skipPageSizeClose.current) {
      skipPageSizeClose.current = false;
      return;
    }
    if (!openSlug) return;
    void navigate({
      to: "/",
      search: inventorySearchParams({
        dealer: dealer || undefined,
        make: make || undefined,
        model: model || undefined,
        year: year || undefined,
        monthly: monthly || undefined,
        q: q || undefined,
        sort: sort === "price_desc" ? undefined : sort,
        page: page > 1 ? page : undefined,
        tier: tier || undefined,
      }) as never,
      replace: true,
      resetScroll: false,
    });
    // Page size is local UI state; changing it should collapse an open tile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageSize]);

  const currentSearch = inventorySearchParams({
    dealer: dealer || undefined,
    make: make || undefined,
    model: model || undefined,
    year: year || undefined,
    monthly: monthly || undefined,
    q: q || undefined,
    sort: sort === "price_desc" ? undefined : sort,
    page: page > 1 ? page : undefined,
    tier: tier || undefined,
  });

  useEffect(() => {
    if (loading || !openSlug) return;
    if (!slugInFiltered) {
      if (slugInCatalog && (dealer || year || make || model || monthly || q || tier)) {
        revealSlug.current = openSlug;
        void navigate({
          to: "/vehicle/$slug",
          params: { slug: openSlug },
          search: {} as never,
          replace: true,
          resetScroll: false,
        });
      }
      return;
    }
    const pageNeeded = slugPage || 1;
    if (pageNeeded !== currentPage) {
      revealSlug.current = openSlug;
      void navigate({
        to: "/vehicle/$slug",
        params: { slug: openSlug },
        search: inventorySearchParams({ ...currentSearch, page: pageNeeded > 1 ? pageNeeded : undefined }) as never,
        replace: true,
        resetScroll: false,
      });
      return;
    }
    revealSlug.current = null;
  }, [
    loading,
    openSlug,
    slugInFiltered,
    slugInCatalog,
    slugPage,
    pageSize,
    currentPage,
    dealer,
    year,
    make,
    model,
    monthly,
    q,
    tier,
    navigate,
    currentSearch,
  ]);

  const openVehicle = (vehicle: VehicleCardType) => {
    const tile = document.querySelector(`[data-vehicle-slug="${CSS.escape(vehicle.slug)}"] img`);
    originRectRef.current = tile instanceof HTMLElement ? tile.getBoundingClientRect() : null;
    void navigate({
      to: "/vehicle/$slug",
      params: { slug: vehicle.slug },
      search: currentSearch as never,
      resetScroll: false,
    });
  };

  const closeVehicle = () => {
    void navigate({
      to: "/",
      search: currentSearch as never,
      replace: true,
      resetScroll: false,
    });
  };

  const goToPage = (next: number) => {
    const clamped = Math.min(Math.max(1, next), pageCount);
    if (clamped === currentPage) return;
    void navigate({
      to: "/",
      search: inventorySearchParams({
        ...currentSearch,
        page: clamped > 1 ? clamped : undefined,
      }) as never,
      replace: Boolean(openSlug),
      resetScroll: false,
    });
    requestAnimationFrame(() => {
      gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const hasFilters = Boolean(dealer || year || make || model || monthly || q || tier || sort !== "price_desc");
  const activeFilterCount = [dealer, year, make, model, monthly, sort !== "price_desc" ? sort : "", pageSize !== DEFAULT_PAGE_SIZE ? String(pageSize) : ""].filter(Boolean).length;
  const chips = (() => {
    const next: QuickChip[] = [];
    if (chipFlags.ferrari) {
      next.push({
        id: "ferrari",
        label: "Ferrari",
        active: make === "Ferrari" && !q && !tier,
        apply: () =>
          patchSearch({
            make: make === "Ferrari" && !q && !tier ? undefined : "Ferrari",
            model: undefined,
            q: undefined,
            tier: undefined,
          }),
      });
    }
    if (chipFlags.porscheGt) {
      next.push({
        id: "porsche-gt",
        label: "Porsche GT",
        active: make === "Porsche" && q === "GT",
        apply: () =>
          patchSearch(
            make === "Porsche" && q === "GT"
              ? { make: undefined, q: undefined, model: undefined }
              : { make: "Porsche", q: "GT", model: undefined, tier: undefined },
          ),
      });
    }
    if (chipFlags.lamborghini) {
      next.push({
        id: "lamborghini",
        label: "Lamborghini",
        active: make === "Lamborghini" && !q && !tier,
        apply: () =>
          patchSearch({
            make: make === "Lamborghini" && !q && !tier ? undefined : "Lamborghini",
            model: undefined,
            q: undefined,
            tier: undefined,
          }),
      });
    }
    if (chipFlags.collector) {
      next.push({
        id: "collector",
        label: "Collector cars",
        active: tier === "A",
        apply: () => patchSearch({ tier: tier === "A" ? undefined : "A", make: undefined, model: undefined, q: undefined }),
      });
    }
    if (chipFlags.under5000) {
      next.push({
        id: "under-5000",
        label: "Under $5,000/mo",
        active: monthly === "under-5000",
        apply: () => patchSearch({ monthly: monthly === "under-5000" ? undefined : "under-5000" }),
      });
    }
    return next;
  })();

  const dismissWelcome = () => {
    setWelcomeOpen(false);
    try {
      localStorage.setItem(WELCOME_KEY, "1");
    } catch {
      /* private mode */
    }
  };
  const heroThumbs = useMemo(
    () => paged.slice(0, 3).map((v) => v.thumbnail_url).filter(Boolean),
    [paged],
  );
  const advisorWhatsApp = whatsappHref();
  const clearFilters = () => {
    setQueryDraft("");
    void navigate({ to: "/", search: {} as never, replace: true, resetScroll: false });
  };

  const setFiltersOpenAndRemember = (open: boolean) => {
    setFiltersOpen(open);
    try {
      sessionStorage.setItem(FILTERS_OPEN_KEY, open ? "1" : "0");
    } catch {
      /* private mode */
    }
  };

  const openFiltersFromMiniBar = () => {
    setFiltersOpenAndRemember(true);
    document.getElementById("inventory-filters")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const focusSearchFromMiniBar = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.setTimeout(() => searchInputRef.current?.focus(), 250);
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-10 sm:px-6">
      <HeroImagePreloads urls={heroThumbs} />

      <section className="border-b border-border/70 pt-3 pb-3 sm:pt-4 sm:pb-3 short:pt-2 short:pb-2">
        <p className="text-[11px] font-medium tracking-[0.22em] text-palmetto uppercase short:hidden">
          Secure application · Fast credit review · Canada-wide leasing
        </p>
        <h1 className="mt-2 font-display text-3xl font-medium tracking-tight text-fg sm:text-4xl short:mt-0 short:text-xl">
          Lease a luxury, exotic, or collector car in Canada.
        </h1>
        {welcomeOpen ? (
          <div className="mt-2 flex items-start gap-2">
            <p className="min-w-0 flex-1 text-[12px] leading-snug text-fg-muted sm:text-[13px]">
              Find a car · Tap Lease · Apply in minutes
            </p>
            <button
              type="button"
              onClick={dismissWelcome}
              className="shrink-0 rounded-full p-1 text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
              aria-label="Dismiss welcome"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}
        <p className="mt-1 text-[12px] leading-snug text-fg-muted sm:text-[13px]">
          Not sure where to start?{" "}
          <a href={telHref()} className="font-medium text-fg underline-offset-2 hover:underline">
            Call
          </a>
          {advisorWhatsApp ? (
            <>
              {" or "}
              <a
                href={advisorWhatsApp}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-fg underline-offset-2 hover:underline"
              >
                WhatsApp
              </a>
            </>
          ) : null}
          {" an advisor"}
        </p>
      </section>

      <div
        id="inventory-filters"
        className={cn(
          "border-b border-border/70 bg-[var(--color-bg)] py-2.5",
          !viewport.phone && !viewport.short && "sm:sticky sm:top-[5.25rem] sm:z-30 sm:bg-[var(--color-bg)]/95 sm:backdrop-blur-md",
        )}
      >
        <label className="relative flex h-11 w-full items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm text-fg-muted">
          <Search className="size-4 shrink-0 opacity-60" aria-hidden />
          <input
            ref={searchInputRef}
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
            placeholder="Try Ferrari 812, Porsche GT3, G-Wagon…"
            className="h-full w-full bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle"
            aria-label="Search inventory"
          />
        </label>

        {chips.length ? (
          <div className="mt-2 flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => {
                  if (chip.id === "porsche-gt") setQueryDraft(chip.active ? "" : "GT");
                  else if (chip.id === "ferrari" || chip.id === "lamborghini" || chip.id === "collector") {
                    if (!chip.active) setQueryDraft("");
                  }
                  chip.apply();
                }}
                className={cn(
                  "h-8 shrink-0 rounded-full border px-3 text-[12px] font-medium transition-colors",
                  chip.active
                    ? "border-fg bg-fg text-primary-fg"
                    : "border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg",
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        ) : null}

        <div ref={gridHeaderRef} id="inventory-grid-header" className="mt-2 flex items-center justify-between gap-3">
          <p className="text-[13px] text-fg-muted">
            {loading
              ? "Loading…"
              : `${filteredCount} Available Vehicle${filteredCount === 1 ? "" : "s"}`}
            {hasFilters && catalogCount > 0 && filteredCount !== catalogCount ? (
              <span className="text-fg-subtle"> · of {catalogCount}</span>
            ) : null}
            {!loading && filteredCount > pageSize ? (
              <span className="text-fg-subtle">
                {" "}
                · {rangeFrom}–{rangeTo}
              </span>
            ) : null}
            {!loading ? (
              <span className={cn("ml-2 hidden align-baseline", !viewport.short && "sm:inline-flex")}>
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
              </span>
            ) : null}
          </p>
          <button
            type="button"
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[12px] font-medium text-fg",
              viewport.short ? "inline-flex" : "sm:hidden",
            )}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpenAndRemember(!filtersOpen)}
          >
            <SlidersHorizontal className="size-3.5" aria-hidden />
            {filtersOpen ? "Hide filters" : "Filters"}
            {activeFilterCount ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-fg px-1 text-[10px] text-primary-fg">
                {activeFilterCount}
              </span>
            ) : null}
            {filtersOpen ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
          </button>
        </div>

        <div
          className={cn(
            "mt-2 flex-wrap items-center gap-x-5 gap-y-2",
            filtersOpen ? "flex" : "hidden",
            !viewport.phone && !viewport.short && "sm:flex",
          )}
        >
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
          <span className={viewport.short ? undefined : "sm:hidden"}>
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
          </span>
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

      {miniBar ? (
        <div
          id="inventory-mini-bar"
          className={cn(
            "sticky z-30 -mx-4 h-11 border-b border-border/70 bg-[var(--color-bg)] px-4",
            viewport.short ? "top-12" : "top-[4.75rem] sm:hidden",
          )}
        >
          <div className="flex h-full items-center justify-between gap-3">
            <button
              type="button"
              onClick={focusSearchFromMiniBar}
              className="inline-flex size-9 items-center justify-center rounded-full border border-border bg-surface text-fg"
              aria-label="Search inventory"
            >
              <Search className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[12px] font-medium text-fg"
              aria-expanded={filtersOpen}
              onClick={openFiltersFromMiniBar}
            >
              <SlidersHorizontal className="size-3.5" aria-hidden />
              Filters
              {activeFilterCount ? (
                <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-fg px-1 text-[10px] text-primary-fg">
                  {activeFilterCount}
                </span>
              ) : null}
              {filtersOpen ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
            </button>
          </div>
        </div>
      ) : null}

      <div className="pt-3">
        {loading ? (
          <div className="flex min-h-[40vh] items-center justify-center text-fg-muted">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : filteredCount === 0 ? (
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
          <div ref={gridRef} id="inventory-grid" className="scroll-mt-32 sm:scroll-mt-36">
            <div
              key={currentPage}
              className={cn(
                "grid min-w-0 overflow-x-clip",
                viewport.short
                  ? viewport.width >= 700
                    ? "grid-cols-3 gap-3"
                    : "grid-cols-2 gap-3"
                  : "grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3",
              )}
            >
              {ordered.map((v, i) => (
                <VehicleCard
                  key={v.id}
                  vehicle={v}
                  index={i}
                  expanded={expandedId === v.id}
                  sheetMode={viewport.sheet}
                  onToggleLease={() => {
                    if (expandedId === v.id) closeVehicle();
                    else openVehicle(v);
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
              total={filteredCount}
              onPage={goToPage}
            />
          </div>
        )}
      </div>

      {viewport.sheet && expandedId
        ? (() => {
            const open = vehicles.find((v) => v.id === expandedId);
            if (!open) return null;
            return (
              <QuoteSheet
                vehicle={open}
                quoteSettings={quoteSettings}
                originRect={originRectRef.current}
                onClose={closeVehicle}
              />
            );
          })()
        : null}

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
      setCols(shopperGridColumns(window.innerWidth, window.innerHeight));
    };
    read();
    window.addEventListener("resize", read);
    window.addEventListener("orientationchange", read);
    return () => {
      window.removeEventListener("resize", read);
      window.removeEventListener("orientationchange", read);
    };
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
  onPage,
}: {
  page: number;
  pageCount: number;
  from: number;
  to: number;
  total: number;
  onPage: (n: number) => void;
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
