import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { VehicleCard as VehicleCardType } from "@/lib/leasing/types";
import { DEFAULT_QUOTE_SETTINGS, type QuoteSettings } from "@/lib/leasing/calc";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { VehicleQuotePanel } from "@/components/inventory/vehicle-card";
import { BuyDetailsPanel } from "@/components/inventory/buy-details-panel";
import { TilePicture } from "@/components/inventory/delivery-picture";
import { useI18n } from "@/lib/i18n/context";

export function QuoteSheet({
  vehicle,
  quoteSettings,
  onClose,
  originRect,
  buyMode = false,
}: {
  vehicle: VehicleCardType;
  quoteSettings?: QuoteSettings;
  onClose: () => void;
  originRect: DOMRect | null;
  buyMode?: boolean;
}) {
  const { t } = useI18n();
  const title = vehicleDisplayTitle(vehicle);
  const dragStart = useRef<{ y: number; t: number } | null>(null);
  const [dragY, setDragY] = useState(0);
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [fly, setFly] = useState<{ from: DOMRect; to: DOMRect } | null>(null);
  const [showLeaseOptions, setShowLeaseOptions] = useState(false);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overflow = prevHtml;
    };
  }, []);

  useLayoutEffect(() => {
    if (!originRect) return;
    const thumb = document.querySelector("[data-quote-strip-thumb]");
    if (!(thumb instanceof HTMLElement)) return;
    const to = thumb.getBoundingClientRect();
    if (to.width < 8 || originRect.width < 8) return;
    setFly({ from: originRect, to });
    const done = window.setTimeout(() => setFly(null), 420);
    return () => window.clearTimeout(done);
  }, [originRect, vehicle.id]);

  const requestClose = () => {
    if (closing) return;
    setClosing(true);
    setEntered(false);
    window.setTimeout(onClose, 280);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  const onHandlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStart.current = { y: e.clientY, t: Date.now() };
  };
  const onHandlePointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current) return;
    setDragY(Math.max(0, e.clientY - dragStart.current.y));
  };
  const onHandlePointerUp = (e: React.PointerEvent) => {
    if (!dragStart.current) return;
    const dy = Math.max(0, e.clientY - dragStart.current.y);
    const dt = Date.now() - dragStart.current.t;
    dragStart.current = null;
    if (dy > 90 || (dy > 40 && dt < 280)) {
      requestClose();
      return;
    }
    setDragY(0);
  };

  if (typeof document === "undefined") return null;

  const translate = closing || !entered ? "100%" : `${dragY}px`;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex flex-col justify-end"
      data-quote-sheet=""
      role="dialog"
      aria-modal="true"
      aria-label={buyMode && !showLeaseOptions ? t("buyDetailsFor", { title }) : t("leaseQuoteFor", { title })}
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/35 transition-opacity duration-[var(--motion-fast)]"
        style={{ opacity: entered && !closing ? 1 : 0 }}
        aria-label={t("dismissQuote")}
        onClick={requestClose}
      />
      <div
        className="relative flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-[var(--radius-xl)] bg-surface shadow-[var(--shadow-card-hover)] short:rounded-none"
        style={{
          transform: `translateY(${translate})`,
          transition: dragY ? "none" : "transform var(--motion-medium) var(--ease-smooth-out)",
        }}
      >
        <div
          className="flex shrink-0 cursor-grab touch-none flex-col items-center pt-[max(0.4rem,env(safe-area-inset-top))] pb-1 active:cursor-grabbing"
          data-quote-sheet-handle=""
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={onHandlePointerUp}
          onPointerCancel={onHandlePointerUp}
        >
          <span className="h-1.5 w-11 rounded-full bg-border-strong" aria-hidden />
        </div>

        {buyMode && !showLeaseOptions ? (
          <BuyDetailsPanel
            vehicle={vehicle}
            onClose={requestClose}
            onSeeLeaseOptions={() => setShowLeaseOptions(true)}
            presentation="sheet"
          />
        ) : (
          <VehicleQuotePanel
            vehicle={vehicle}
            baseSettings={quoteSettings ?? DEFAULT_QUOTE_SETTINGS}
            onClose={requestClose}
            presentation="sheet"
          />
        )}
      </div>

      {fly && vehicle.thumbnail_url ? (
        <TilePicture
          src={vehicle.thumbnail_url}
          className="pointer-events-none fixed z-[90] object-cover object-center"
          style={{
            top: fly.from.top,
            left: fly.from.left,
            width: fly.from.width,
            height: fly.from.height,
            borderRadius: 20,
            animation: "quote-tile-fly 400ms var(--ease-smooth-out) forwards",
            ["--fly-to-top" as string]: `${fly.to.top}px`,
            ["--fly-to-left" as string]: `${fly.to.left}px`,
            ["--fly-to-width" as string]: `${fly.to.width}px`,
            ["--fly-to-height" as string]: `${fly.to.height}px`,
          }}
        />
      ) : null}
    </div>,
    document.body,
  );
}
