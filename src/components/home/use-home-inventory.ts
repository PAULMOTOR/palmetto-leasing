import { useEffect, useState } from "react";
import { DEFAULT_QUOTE_SETTINGS, type QuoteSettings } from "@/lib/leasing/calc";
import { bootstrapInventory, listVehicles } from "@/lib/leasing/queries";
import { getQuoteSettings } from "@/lib/leasing/settings";
import type { VehicleCard } from "@/lib/leasing/types";

export function useHomeInventory() {
  const [vehicles, setVehicles] = useState<VehicleCard[]>([]);
  const [quoteSettings, setQuoteSettings] = useState<QuoteSettings>(DEFAULT_QUOTE_SETTINGS);
  const [loading, setLoading] = useState(true);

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

  return { vehicles, quoteSettings, loading };
}
