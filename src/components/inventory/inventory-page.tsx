import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, LayoutGrid, Loader2, RectangleVertical, Search, SlidersHorizontal, X } from "lucide-react";
import { VehicleCard } from "@/components/inventory/vehicle-card";
import { QuoteSheet } from "@/components/inventory/quote-sheet";
import { shopperGridColumns } from "@/lib/leasing/shopper-viewport";
import { useShopperViewport } from "@/lib/leasing/use-shopper-viewport";
import {
  defaultShopperViewMode,
  phoneLandscape,
  readSavedShopperViewMode,
  readShopperViewHintLargeSeen,
  readShopperViewHintSeen,
  shopperViewToggleVisible,
  writeShopperViewHintLargeSeen,
  writeShopperViewHintSeen,
  writeShopperViewMode,
  type ShopperViewMode,
} from "@/lib/leasing/shopper-view-mode";
import { trackViewToggle } from "@/lib/analytics/events";
import { bootstrapInventory, listVehicles } from "@/lib/leasing/queries";
import {
  MONTHLY_RANGES,
  type MonthlyRangeId,
  DEFAULT_QUOTE_SETTINGS,
  type QuoteSettings,
} from "@/lib/leasing/calc";
import { isPhoneLineOpen, telHref, whatsappHref } from "@/lib/leasing/contact";
import { getQuoteSettings } from "@/lib/leasing/settings";
import type { VehicleCard as VehicleCardType } from "@/lib/leasing/types";
import { cn } from "@/lib/utils";
import {
  BUY_SORT_OPTIONS,
  PRICE_RANGES,
  SORT_OPTIONS,
  inventorySearchParams,
  isBuyView,
  type InventorySearch,
  type PriceRangeId,
  type SortId,
} from "@/lib/leasing/inventory-search";
import type { InventoryChipFlags, InventoryFacets, InventoryPageResult } from "@/lib/leasing/shopper-inventory";
import {
  inventoryClientKey,
  readInventoryClientCache,
  writeInventoryClientCache,
} from "@/lib/leasing/inventory-client-cache";
import { captureLandingAttribution, readAdSession } from "@/lib/analytics/attribution";
import { TILE_LARGE_SIZES, isStudioTilePath, tileDeliveryUrl, tileSrcSet } from "@/lib/images/delivery";
import { useI18n } from "@/lib/i18n/context";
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

export function InventoryPage({
  landing = "home",
  gridPathname,
  initialInventory,
  initialQuoteSettings,
}: {
  landing?: "home" | "heritage";
  gridPathname?: string;
  initialInventory?: InventoryPageResult;
  initialQuoteSettings?: QuoteSettings;
}) {
  const navigate = useNavigate();
  const { t, locale, homePath: localeHome } = useI18n();
  const homePath = gridPathname || localeHome;
  const vehicleTo = locale === "fr" ? "/fr/vehicle/$slug" : "/vehicle/$slug";
  const search = useSearch({ strict: false }) as InventorySearch;
  const params = useParams({ strict: false }) as { slug?: string };
  const openSlug = params.slug || null;
  const [vehicles, setVehicles] = useState<VehicleCardType[]>(initialInventory?.vehicles ?? []);
  const [catalogCount, setCatalogCount] = useState(initialInventory?.catalogCount ?? 0);
  const [filteredCount, setFilteredCount] = useState(initialInventory?.total ?? 0);
  const [facets, setFacets] = useState<InventoryFacets>(initialInventory?.facets ?? EMPTY_FACETS);
  const [chipFlags, setChipFlags] = useState<InventoryChipFlags>(initialInventory?.chips ?? EMPTY_CHIPS);
  const [slugPage, setSlugPage] = useState<number | null>(initialInventory?.slugPage ?? null);
  const [slugInCatalog, setSlugInCatalog] = useState(initialInventory?.slugInCatalog ?? false);
  const [slugInFiltered, setSlugInFiltered] = useState(initialInventory?.slugInFiltered ?? false);
  const [quoteSettings, setQuoteSettings] = useState<QuoteSettings>(
    initialQuoteSettings ?? DEFAULT_QUOTE_SETTINGS,
  );
  const [loading, setLoading] = useState(!initialInventory);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [queryDraft, setQueryDraft] = useState(
    search.q != null && search.q !== "" ? String(search.q) : "",
  );
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [miniBar, setMiniBar] = useState(false);
  const [viewMode, setViewMode] = useState<ShopperViewMode>("large");
  const [viewHintOpen, setViewHintOpen] = useState(false);
  const [viewHintLargeOpen, setViewHintLargeOpen] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const gridHeaderRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const originRectRef = useRef<DOMRect | null>(null);
  const viewport = useShopperViewport();
  const revealSlug = useRef<string | null>(openSlug);
  const skipPageSizeClose = useRef(true);
  const loadedOnce = useRef(Boolean(initialInventory));
  const bootstrapped = useRef(false);
  const loggedInitialView = useRef(false);
  const skipHydrateFetch = useRef(Boolean(initialInventory));

  const dealer = search.dealer || "";
  const year = search.year || "";
  const make = search.make || "";
  const model = search.model != null && search.model !== "" ? String(search.model) : "";
  const monthly = search.monthly || "";
  const price = search.price || "";
  const q = search.q != null && search.q !== "" ? String(search.q) : "";
  const sort: SortId =
    search.view === "buy" && search.sort === "monthly" ? "price_desc" : search.sort || "price_desc";
  const page = search.page || 1;
  const tier = search.tier === "A" ? "A" : "";
  const buyMode = isBuyView(search);

  const patchSearch = (patch: InventorySearch, resetPage = true) => {
    const next: InventorySearch = {
      dealer: dealer || undefined,
      make: make || undefined,
      model: model || undefined,
      year: year || undefined,
      monthly: monthly || undefined,
      price: price || undefined,
      q: q || undefined,
      sort: sort === "price_desc" ? undefined : sort,
      page: page > 1 ? page : undefined,
      tier: tier || undefined,
      view: buyMode ? "buy" : undefined,
      ...patch,
    };
    if (resetPage) next.page = undefined;
    const nextSearch = inventorySearchParams(next);
    if (openSlug && resetPage) {
      void navigate({
        to: homePath,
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
    const apply = () => {
      if (readSavedShopperViewMode()) return;
      setViewMode(
        defaultShopperViewMode({
          saved: null,
          width: window.innerWidth,
          height: window.innerHeight,
        }),
      );
    };
    setViewMode(
      defaultShopperViewMode({
        saved: readSavedShopperViewMode(),
        width: window.innerWidth,
        height: window.innerHeight,
      }),
    );
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);
    return () => {
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
    };
  }, []);

  useEffect(() => {
    if (loggedInitialView.current) return;
    loggedInitialView.current = true;
    const mode = shopperViewToggleVisible(window.innerWidth)
      ? defaultShopperViewMode({
          saved: readSavedShopperViewMode(),
          width: window.innerWidth,
          height: window.innerHeight,
        })
      : "large";
    trackViewToggle(mode, { initial: true });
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

  const applyInventory = (result: InventoryPageResult, qs?: QuoteSettings) => {
    setVehicles(result.vehicles);
    setCatalogCount(result.catalogCount);
    setFilteredCount(result.total);
    setFacets(result.facets);
    setChipFlags(result.chips);
    setSlugPage(result.slugPage);
    setSlugInCatalog(result.slugInCatalog);
    setSlugInFiltered(result.slugInFiltered);
    if (qs) setQuoteSettings(qs);
    loadedOnce.current = true;
  };

  useEffect(() => {
    if (!initialInventory) return;
    const adSafe = typeof window === "undefined" ? false : readAdSession();
    writeInventoryClientCache(
      inventoryClientKey({
        dealer,
        make,
        model,
        year,
        monthly,
        price,
        q,
        sort,
        page,
        pageSize: initialInventory.pageSize,
        tier,
        adSafe,
      }),
      initialInventory,
    );
    applyInventory(initialInventory, initialQuoteSettings);
    setLoading(false);
    // Seed the client cache from the server-rendered first page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialInventory, initialQuoteSettings]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      captureLandingAttribution();
      const adSafe = readAdSession();
      const key = inventoryClientKey({
        dealer,
        make,
        model,
        year,
        monthly,
        price,
        q,
        sort,
        page,
        pageSize,
        tier,
        adSafe,
      });
      if (skipHydrateFetch.current) {
        skipHydrateFetch.current = false;
        if (!bootstrapped.current) {
          bootstrapped.current = true;
          void bootstrapInventory();
        }
        return;
      }
      const cached = readInventoryClientCache(key);
      if (cached) {
        applyInventory(cached);
        setLoading(false);
      } else if (!loadedOnce.current) {
        setLoading(true);
      }
      try {
        const [result, qs] = await Promise.all([
          cached
            ? Promise.resolve(cached)
            : listVehicles({
                data: {
                  dealer: dealer || undefined,
                  make: make || undefined,
                  model: model || undefined,
                  year: year || undefined,
                  monthly: (monthly || undefined) as MonthlyRangeId | undefined,
                  price: (price || undefined) as PriceRangeId | undefined,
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
        if (!cached) writeInventoryClientCache(key, result);
        applyInventory(result, qs);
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
  }, [dealer, year, make, model, monthly, price, q, sort, page, pageSize, tier]);

  useEffect(() => {
    if (loading) return;
    const pageCountNow = Math.max(1, Math.ceil(filteredCount / pageSize));
    if (page >= pageCountNow) return;
    const adSafe = readAdSession();
    const nextKey = inventoryClientKey({
      dealer,
      make,
      model,
      year,
      monthly,
      price,
      q,
      sort,
      page: page + 1,
      pageSize,
      tier,
      adSafe,
    });
    if (readInventoryClientCache(nextKey)) return;
    let cancelled = false;
    const run = () => {
      void listVehicles({
        data: {
          dealer: dealer || undefined,
          make: make || undefined,
          model: model || undefined,
          year: year || undefined,
          monthly: (monthly || undefined) as MonthlyRangeId | undefined,
          price: (price || undefined) as PriceRangeId | undefined,
          q: q || undefined,
          sort,
          page: page + 1,
          pageSize,
          tier: tier === "A" ? "A" : undefined,
          adSafe: adSafe || undefined,
        },
      }).then((result) => {
        if (!cancelled) writeInventoryClientCache(nextKey, result);
      });
    };
    const idle =
      typeof window.requestIdleCallback === "function"
        ? window.requestIdleCallback(run, { timeout: 1500 })
        : window.setTimeout(run, 400);
    return () => {
      cancelled = true;
      if (typeof window.requestIdleCallback === "function") window.cancelIdleCallback(idle as number);
      else window.clearTimeout(idle as number);
    };
  }, [loading, dealer, year, make, model, monthly, price, q, sort, page, pageSize, tier, filteredCount]);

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
      to: homePath,
      search: inventorySearchParams({
        dealer: dealer || undefined,
        make: make || undefined,
        model: model || undefined,
        year: year || undefined,
        monthly: monthly || undefined,
        price: price || undefined,
        q: q || undefined,
        sort: sort === "price_desc" ? undefined : sort,
        page: page > 1 ? page : undefined,
        tier: tier || undefined,
        view: buyMode ? "buy" : undefined,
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
    price: price || undefined,
    q: q || undefined,
    sort: sort === "price_desc" ? undefined : sort,
    page: page > 1 ? page : undefined,
    tier: tier || undefined,
    view: buyMode ? "buy" : undefined,
  });

  useEffect(() => {
    if (loading || !openSlug) return;
    if (!slugInFiltered) {
      if (slugInCatalog && (dealer || year || make || model || monthly || price || q || tier)) {
        revealSlug.current = openSlug;
        void navigate({
          to: vehicleTo,
          params: { slug: openSlug },
          search: inventorySearchParams({ view: buyMode ? "buy" : undefined }) as never,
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
        to: vehicleTo,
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
    price,
    q,
    tier,
    buyMode,
    navigate,
    currentSearch,
  ]);

  const openVehicle = (vehicle: VehicleCardType) => {
    const tile = document.querySelector(`[data-vehicle-slug="${CSS.escape(vehicle.slug)}"] img`);
    originRectRef.current = tile instanceof HTMLElement ? tile.getBoundingClientRect() : null;
    void navigate({
      to: vehicleTo,
      params: { slug: vehicle.slug },
      search: currentSearch as never,
      resetScroll: false,
    });
  };

  const closeVehicle = () => {
    void navigate({
      to: homePath,
      search: currentSearch as never,
      replace: true,
      resetScroll: false,
    });
  };

  const goToPage = (next: number) => {
    const clamped = Math.min(Math.max(1, next), pageCount);
    if (clamped === currentPage) return;
    void navigate({
      to: homePath,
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

  const hasFilters = Boolean(
    dealer || year || make || model || monthly || price || q || tier || sort !== "price_desc",
  );
  const activeFilterCount = [
    dealer,
    year,
    make,
    model,
    buyMode ? price : monthly,
    sort !== "price_desc" ? sort : "",
    pageSize !== DEFAULT_PAGE_SIZE ? String(pageSize) : "",
  ].filter(Boolean).length;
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
        label: t("collectorCars"),
        active: tier === "A",
        apply: () => patchSearch({ tier: tier === "A" ? undefined : "A", make: undefined, model: undefined, q: undefined }),
      });
    }
    if (!buyMode && chipFlags.under5000) {
      next.push({
        id: "under-5000",
        label: t("under5000"),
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
    void navigate({
      to: homePath,
      search: inventorySearchParams({ view: buyMode ? "buy" : undefined }) as never,
      replace: true,
      resetScroll: false,
    });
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

  const viewToggleVisible = shopperViewToggleVisible(viewport.width);
  const activeViewMode: ShopperViewMode = viewToggleVisible ? viewMode : "large";
  const gridColumns = shopperGridColumns(viewport.width, viewport.height, activeViewMode);
  const compactCards = activeViewMode === "grid";

  const dismissViewHint = () => {
    setViewHintOpen(false);
    writeShopperViewHintSeen();
  };

  const dismissViewHintLarge = () => {
    setViewHintLargeOpen(false);
    writeShopperViewHintLargeSeen();
  };

  const setViewModeAndRemember = (mode: ShopperViewMode) => {
    setViewMode(mode);
    writeShopperViewMode(mode);
    trackViewToggle(mode);
    if (viewHintOpen) dismissViewHint();
    if (viewHintLargeOpen) dismissViewHintLarge();
  };

  useEffect(() => {
    const landscape = phoneLandscape(viewport.width, viewport.height);
    const saved = readSavedShopperViewMode();
    const gridDefault = landscape && !saved;
    if (gridDefault) {
      if (readShopperViewHintLargeSeen()) return;
      let shown = false;
      const show = () => {
        if (shown || readShopperViewHintLargeSeen()) return;
        shown = true;
        writeShopperViewHintLargeSeen();
        setViewHintLargeOpen(true);
      };
      const timer = window.setTimeout(show, 2000);
      const onScroll = () => show();
      window.addEventListener("scroll", onScroll, { passive: true, once: true });
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener("scroll", onScroll);
      };
    }
    if (!viewport.phone || readShopperViewHintSeen()) return;
    let shown = false;
    const show = () => {
      if (shown || readShopperViewHintSeen()) return;
      shown = true;
      writeShopperViewHintSeen();
      setViewHintOpen(true);
    };
    const timer = window.setTimeout(show, 2000);
    const onScroll = () => show();
    window.addEventListener("scroll", onScroll, { passive: true, once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [viewport.phone, viewport.width, viewport.height]);

  useEffect(() => {
    if (!viewHintOpen) return;
    const timer = window.setTimeout(() => setViewHintOpen(false), 6000);
    return () => window.clearTimeout(timer);
  }, [viewHintOpen]);

  useEffect(() => {
    if (!viewHintLargeOpen) return;
    const timer = window.setTimeout(() => setViewHintLargeOpen(false), 6000);
    return () => window.clearTimeout(timer);
  }, [viewHintLargeOpen]);

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-10 sm:px-6">
      <HeroImagePreloads urls={heroThumbs} />

      {landing === "home" ? (
      <section className="border-b border-border/70 pt-3 pb-3 sm:pt-4 sm:pb-3 short:pt-2 short:pb-2">
        <h1 className="font-display text-[1.05rem] leading-[1.25] font-medium tracking-tight text-fg sm:text-4xl short:text-xl">
          {buyMode ? t("buyHeroTitle") : t("heroTitle")}
        </h1>
        {buyMode ? (
          <p className="mt-2 text-[12px] leading-snug text-fg-muted sm:text-[13px]">{t("buyHeroSub")}</p>
        ) : welcomeOpen ? (
          <div className="mt-2 flex items-start gap-2">
            <p className="min-w-0 flex-1 text-[12px] leading-snug text-fg-muted sm:text-[13px]">
              {t("welcomeHint")}
            </p>
            <button
              type="button"
              onClick={dismissWelcome}
              className="shrink-0 rounded-full p-1 text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
              aria-label={t("dismissWelcome")}
            >
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}
        {isPhoneLineOpen() ? (
          <p className="mt-1 text-[12px] leading-snug text-fg-muted sm:text-[13px]">
            {t("notSure")}{" "}
            <a href={telHref()} className="font-medium text-fg underline-offset-2 hover:underline">
              {t("call")}
            </a>
            {advisorWhatsApp ? (
              <>
                {` ${t("or")} `}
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
            {` ${t("anAdvisor")}`}
          </p>
        ) : null}
      </section>
      ) : null}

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
            placeholder={t("searchPlaceholder")}
            className="h-full w-full bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle"
            aria-label={t("searchInventory")}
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
          <p className="min-w-0 text-[13px] text-fg-muted">
            {loading
              ? t("loading")
              : t("carsOfCatalog", { shown: filteredCount, total: catalogCount || filteredCount })}
            {!loading && filteredCount > pageSize ? (
              <span className="text-fg-subtle">
                {" "}
                · {rangeFrom}–{rangeTo}
              </span>
            ) : null}
            {!loading ? (
              <span className={cn("ml-2 hidden align-baseline", !viewport.short && "sm:inline-flex")}>
                <FilterSelect
                  label={t("perPage")}
                  value={String(pageSize)}
                  onChange={(v) => setPageSize(Number(v) || DEFAULT_PAGE_SIZE)}
                  options={PAGE_SIZE_OPTIONS.map((n) => ({
                    value: String(n),
                    label: t("nPerPage", { n }),
                  }))}
                  allowEmpty={false}
                />
              </span>
            ) : null}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {viewToggleVisible ? (
              <ViewModeToggle
                mode={activeViewMode}
                onChange={setViewModeAndRemember}
                largeLabel={t("viewLarge")}
                gridLabel={t("viewGrid")}
                hint={
                  viewHintLargeOpen && !miniBar
                    ? t("viewToggleHintLarge")
                    : viewHintOpen && !miniBar
                      ? t("viewToggleHint")
                      : null
                }
                hintTarget={viewHintLargeOpen ? "large" : "grid"}
                onDismissHint={viewHintLargeOpen ? dismissViewHintLarge : dismissViewHint}
              />
            ) : null}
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
              {filtersOpen ? t("hideFilters") : t("filters")}
              {activeFilterCount ? (
                <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-fg px-1 text-[10px] text-primary-fg">
                  {activeFilterCount}
                </span>
              ) : null}
              {filtersOpen ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
            </button>
          </div>
        </div>

        <div
          className={cn(
            "mt-2 flex-wrap items-center gap-x-5 gap-y-2",
            filtersOpen ? "flex" : "hidden",
            !viewport.phone && !viewport.short && "sm:flex",
          )}
        >
          <FilterSelect
            label={t("dealer")}
            value={dealer}
            onChange={(v) =>
              patchSearch({ dealer: v || undefined, year: undefined, make: undefined, model: undefined })
            }
            options={dealers}
          />
          <FilterSelect
            label={t("year")}
            value={year}
            onChange={(v) => patchSearch({ year: v || undefined })}
            options={years.map((y) => ({ value: String(y), label: String(y) }))}
          />
          <FilterSelect
            label={t("make")}
            value={make}
            onChange={(v) => patchSearch({ make: v || undefined, model: undefined })}
            options={makes.map((m) => ({ value: m, label: m }))}
          />
          <FilterSelect
            label={t("model")}
            value={model}
            onChange={(v) => patchSearch({ model: v || undefined })}
            options={models.map((m) => ({ value: m, label: m }))}
          />
          {buyMode ? (
            <FilterSelect
              label={t("priceRange")}
              value={price}
              onChange={(v) => patchSearch({ price: (v as PriceRangeId) || undefined, monthly: undefined })}
              options={PRICE_RANGES.map((r) => ({
                value: r.id,
                label:
                  r.id === "under-250000"
                    ? t("priceUnder250")
                    : r.id === "250000-399999"
                      ? t("price250")
                      : r.id === "400000-599999"
                        ? t("price400")
                        : r.id === "600000-999999"
                          ? t("price600")
                          : t("price1000"),
              }))}
            />
          ) : (
            <FilterSelect
              label={t("monthlyPmnt")}
              value={monthly}
              onChange={(v) => patchSearch({ monthly: (v as MonthlyRangeId) || undefined })}
              options={MONTHLY_RANGES.map((r) => ({
                value: r.id,
                label:
                  r.id === "under-5000"
                    ? t("monthlyUnder5000")
                    : r.id === "1000-1999"
                      ? t("monthly1000")
                      : r.id === "2000-2999"
                        ? t("monthly2000")
                        : r.id === "3000-3999"
                          ? t("monthly3000")
                          : r.id === "4000-4999"
                            ? t("monthly4000")
                            : t("monthly5000"),
              }))}
            />
          )}
          <FilterSelect
            label={t("sort")}
            value={sort}
            onChange={(v) => patchSearch({ sort: (v as SortId) || "price_desc" })}
            options={(buyMode ? BUY_SORT_OPTIONS : SORT_OPTIONS).map((s) => ({
              value: s.value,
              label:
                s.value === "price_desc"
                  ? t("sortPriceDesc")
                  : s.value === "price_asc"
                    ? t("sortPriceAsc")
                    : s.value === "newest"
                      ? t("sortNewest")
                      : s.value === "mileage_asc"
                        ? t("sortKm")
                        : t("sortMonthly"),
            }))}
            allowEmpty={false}
          />
          <span className={viewport.short ? undefined : "sm:hidden"}>
            <FilterSelect
              label={t("perPage")}
              value={String(pageSize)}
              onChange={(v) => setPageSize(Number(v) || DEFAULT_PAGE_SIZE)}
              options={PAGE_SIZE_OPTIONS.map((n) => ({
                value: String(n),
                label: t("nPerPage", { n }),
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
              {t("clear")}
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
              aria-label={t("searchInventory")}
            >
              <Search className="size-4" aria-hidden />
            </button>
            <div className="flex items-center gap-1.5">
              {viewToggleVisible ? (
                <ViewModeToggle
                  mode={activeViewMode}
                  onChange={setViewModeAndRemember}
                  largeLabel={t("viewLarge")}
                  gridLabel={t("viewGrid")}
                  hint={
                    viewHintLargeOpen && miniBar
                      ? t("viewToggleHintLarge")
                      : viewHintOpen && miniBar
                        ? t("viewToggleHint")
                        : null
                  }
                  hintTarget={viewHintLargeOpen ? "large" : "grid"}
                  onDismissHint={viewHintLargeOpen ? dismissViewHintLarge : dismissViewHint}
                />
              ) : null}
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[12px] font-medium text-fg"
                aria-expanded={filtersOpen}
                onClick={openFiltersFromMiniBar}
              >
                <SlidersHorizontal className="size-3.5" aria-hidden />
                {t("filters")}
                {activeFilterCount ? (
                  <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-fg px-1 text-[10px] text-primary-fg">
                    {activeFilterCount}
                  </span>
                ) : null}
                {filtersOpen ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
              </button>
            </div>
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
            <p className="text-sm text-fg-muted">{t("noMatch")}</p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 text-sm font-medium text-accent hover:underline"
              >
                {t("clearFilters")}
              </button>
            )}
          </div>
        ) : (
          <div ref={gridRef} id="inventory-grid" className="scroll-mt-32 sm:scroll-mt-36">
            <div
              key={currentPage}
              className={cn(
                "grid min-w-0 overflow-x-clip",
                compactCards
                  ? gridColumns === 3
                    ? "grid-cols-3 gap-3"
                    : "grid-cols-2 gap-2.5"
                  : viewport.short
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
                  compact={compactCards}
                  onToggleLease={() => {
                    if (expandedId === v.id) closeVehicle();
                    else openVehicle(v);
                  }}
                  quoteSettings={quoteSettings}
                  buyMode={buyMode}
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
              t={t}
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
                buyMode={buyMode}
              />
            );
          })()
        : null}

      {buyMode ? null : (
        <p className="mt-8 text-center text-[12px] text-fg-subtle">
          {t("newToLeasing")}{" "}
          <Link to="/how-it-works" className="text-fg-muted underline-offset-2 hover:underline">
            {t("seeHowItWorks")}
          </Link>
        </p>
      )}
    </div>
  );
}

function ViewModeToggle({
  mode,
  onChange,
  largeLabel,
  gridLabel,
  hint,
  hintTarget = "grid",
  onDismissHint,
}: {
  mode: ShopperViewMode;
  onChange: (mode: ShopperViewMode) => void;
  largeLabel: string;
  gridLabel: string;
  hint: string | null;
  hintTarget?: "grid" | "large";
  onDismissHint: () => void;
}) {
  return (
    <div className="relative inline-flex items-center rounded-full border border-border bg-surface p-0.5">
      <button
        type="button"
        aria-label={largeLabel}
        aria-pressed={mode === "large"}
        onClick={() => onChange("large")}
        className={cn(
          "inline-flex size-8 items-center justify-center rounded-full",
          mode === "large" ? "bg-fg text-primary-fg" : "text-fg-muted hover:text-fg",
        )}
      >
        <RectangleVertical className="size-3.5" aria-hidden />
      </button>
      <button
        type="button"
        aria-label={gridLabel}
        aria-pressed={mode === "grid"}
        data-view-grid=""
        onClick={() => onChange("grid")}
        className={cn(
          "inline-flex size-8 items-center justify-center rounded-full",
          mode === "grid" ? "bg-fg text-primary-fg" : "text-fg-muted hover:text-fg",
        )}
      >
        <LayoutGrid className="size-3.5" aria-hidden />
      </button>
      {hint ? (
        <button
          type="button"
          role="status"
          onClick={onDismissHint}
          className={`absolute top-full z-20 mt-2 w-52 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-left text-[12px] leading-snug text-fg shadow-[var(--shadow-card)] ${
            hintTarget === "large" ? "left-0" : "right-0"
          }`}
        >
          <span
            aria-hidden
            className={`absolute -top-1.5 size-2.5 rotate-45 border-t border-l border-border bg-surface ${
              hintTarget === "large" ? "left-3" : "right-3"
            }`}
          />
          {hint}
        </button>
      ) : null}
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
  t,
}: {
  page: number;
  pageCount: number;
  from: number;
  to: number;
  total: number;
  onPage: (n: number) => void;
  t: (key: "inventoryPages" | "rangeOf" | "previousPage" | "nextPage" | "pageOf" | "pageN", vars?: Record<string, string | number>) => string;
}) {
  const items = paginationItems(page, pageCount);
  return (
    <nav
      className="mt-8 flex flex-col items-center gap-3 sm:mt-10"
      aria-label={t("inventoryPages")}
    >
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <p className="text-[13px] text-fg-muted">
          {t("rangeOf", { from, to, total })}
        </p>
      </div>
      {pageCount > 1 ? (
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          aria-label={t("previousPage")}
          className="inline-flex size-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:pointer-events-none disabled:opacity-30"
        >
          <ChevronLeft className="size-4" />
        </button>

        <p className="min-w-[7.5rem] text-center text-[13px] text-fg sm:hidden">
          {t("pageOf", { page, pageCount })}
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
                aria-label={t("pageN", { n: item })}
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
          aria-label={t("nextPage")}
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
      if (isStudioTilePath(href)) {
        link.href = tileDeliveryUrl(href, 1024, "avif");
        link.type = "image/avif";
        link.setAttribute("imagesrcset", tileSrcSet(href, "avif"));
        link.setAttribute("imagesizes", TILE_LARGE_SIZES);
      } else {
        link.href = href;
      }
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
