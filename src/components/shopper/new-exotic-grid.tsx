import { useEffect, useRef, useState } from "react";
import { LayoutGrid, RectangleVertical } from "lucide-react";
import { VehicleCard } from "@/components/inventory/vehicle-card";
import { QuoteSheet } from "@/components/inventory/quote-sheet";
import { shopperGridColumns } from "@/lib/leasing/shopper-viewport";
import { useShopperViewport } from "@/lib/leasing/use-shopper-viewport";
import {
  defaultShopperViewMode,
  readSavedShopperViewMode,
  readShopperViewHintLargeSeen,
  shopperViewToggleVisible,
  writeShopperViewHintLargeSeen,
  writeShopperViewMode,
  type ShopperViewMode,
} from "@/lib/leasing/shopper-view-mode";
import { trackViewToggle } from "@/lib/analytics/events";
import type { QuoteSettings } from "@/lib/leasing/calc";
import type { VehicleCard as VehicleCardType } from "@/lib/leasing/types";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

export function NewExoticGrid({
  vehicles,
  quoteSettings,
}: {
  vehicles: VehicleCardType[];
  quoteSettings: QuoteSettings;
}) {
  const { t } = useI18n();
  const viewport = useShopperViewport();
  const [viewMode, setViewMode] = useState<ShopperViewMode>("grid");
  const [hintOpen, setHintOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const originRectRef = useRef<DOMRect | null>(null);
  const loggedInitialView = useRef(false);

  useEffect(() => {
    setViewMode(
      defaultShopperViewMode({
        saved: readSavedShopperViewMode(),
        brandLanding: true,
        width: window.innerWidth,
        height: window.innerHeight,
      }),
    );
  }, [viewport.width, viewport.height]);

  useEffect(() => {
    if (loggedInitialView.current) return;
    loggedInitialView.current = true;
    const mode = shopperViewToggleVisible(window.innerWidth)
      ? defaultShopperViewMode({
          saved: readSavedShopperViewMode(),
          brandLanding: true,
          width: window.innerWidth,
          height: window.innerHeight,
        })
      : "large";
    trackViewToggle(mode, { initial: true });
  }, []);

  useEffect(() => {
    if (!shopperViewToggleVisible(viewport.width) || readSavedShopperViewMode()) return;
    if (readShopperViewHintLargeSeen()) return;
    let shown = false;
    const show = () => {
      if (shown || readShopperViewHintLargeSeen()) return;
      shown = true;
      writeShopperViewHintLargeSeen();
      setHintOpen(true);
    };
    const timer = window.setTimeout(show, 2000);
    const onScroll = () => show();
    window.addEventListener("scroll", onScroll, { passive: true, once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [viewport.width]);

  useEffect(() => {
    if (!hintOpen) return;
    const timer = window.setTimeout(() => setHintOpen(false), 6000);
    return () => window.clearTimeout(timer);
  }, [hintOpen]);

  const toggleVisible = shopperViewToggleVisible(viewport.width);
  const activeMode: ShopperViewMode = toggleVisible ? viewMode : "large";
  const compact = activeMode === "grid";
  const columns = shopperGridColumns(viewport.width, viewport.height, activeMode);

  const setMode = (mode: ShopperViewMode) => {
    setViewMode(mode);
    writeShopperViewMode(mode);
    trackViewToggle(mode);
    if (hintOpen) {
      setHintOpen(false);
      writeShopperViewHintLargeSeen();
    }
  };

  return (
    <section id="new-stock" className="mx-auto max-w-[1280px] px-4 pb-8 sm:px-6">
      <div className="mb-3 flex items-center justify-end">
        {toggleVisible ? (
          <div className="relative inline-flex items-center rounded-full border border-border bg-surface p-0.5">
            <button
              type="button"
              aria-label={t("viewLarge")}
              aria-pressed={activeMode === "large"}
              onClick={() => setMode("large")}
              className={cn(
                "inline-flex size-8 items-center justify-center rounded-full",
                activeMode === "large" ? "bg-fg text-primary-fg" : "text-fg-muted hover:text-fg",
              )}
            >
              <RectangleVertical className="size-3.5" aria-hidden />
            </button>
            <button
              type="button"
              aria-label={t("viewGrid")}
              aria-pressed={activeMode === "grid"}
              onClick={() => setMode("grid")}
              className={cn(
                "inline-flex size-8 items-center justify-center rounded-full",
                activeMode === "grid" ? "bg-fg text-primary-fg" : "text-fg-muted hover:text-fg",
              )}
            >
              <LayoutGrid className="size-3.5" aria-hidden />
            </button>
            {hintOpen ? (
              <button
                type="button"
                role="status"
                onClick={() => {
                  setHintOpen(false);
                  writeShopperViewHintLargeSeen();
                }}
                className="absolute top-full right-0 z-20 mt-2 w-52 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-left text-[12px] leading-snug text-fg shadow-[var(--shadow-card)]"
              >
                <span
                  aria-hidden
                  className="absolute -top-1.5 left-4 size-2.5 rotate-45 border-t border-l border-border bg-surface"
                />
                {t("viewToggleHintLarge")}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div
        className={cn(
          "grid min-w-0 overflow-x-clip",
          compact
            ? columns === 3
              ? "grid-cols-3 gap-3"
              : "grid-cols-2 gap-2.5"
            : "grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3",
        )}
      >
        {vehicles.map((vehicle, index) => (
          <VehicleCard
            key={vehicle.id}
            vehicle={vehicle}
            index={index}
            expanded={expandedId === vehicle.id}
            sheetMode={viewport.sheet}
            compact={compact}
            quoteSettings={quoteSettings}
            onToggleLease={() => {
              originRectRef.current = null;
              setExpandedId((current) => (current === vehicle.id ? null : vehicle.id));
            }}
          />
        ))}
      </div>
      {viewport.sheet && expandedId
        ? (() => {
            const open = vehicles.find((vehicle) => vehicle.id === expandedId);
            if (!open) return null;
            return (
              <QuoteSheet
                vehicle={open}
                quoteSettings={quoteSettings}
                originRect={originRectRef.current}
                onClose={() => setExpandedId(null)}
              />
            );
          })()
        : null}
    </section>
  );
}
