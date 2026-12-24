import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { ConsentRegionPayload } from "./region";
import {
  readStoredConsent,
  resolveConsentState,
  writeStoredConsent,
  type ConsentState,
} from "./storage";

type ConsentContextValue = {
  region: ConsentRegionPayload;
  consent: ConsentState;
  bannerOpen: boolean;
  customiseOpen: boolean;
  openBanner: () => void;
  acceptAll: () => void;
  refuseAll: () => void;
  saveCustom: (next: { analytics: boolean; ads: boolean }) => void;
  setCustomiseOpen: (open: boolean) => void;
};

const ConsentContext = createContext<ConsentContextValue | null>(null);

const DEFAULT_REGION: ConsentRegionPayload = {
  country: "",
  region: "",
  requiresConsent: false,
};

export function ConsentProvider({
  region = DEFAULT_REGION,
  children,
}: {
  region?: ConsentRegionPayload;
  children: ReactNode;
}) {
  const [consent, setConsent] = useState<ConsentState>(() =>
    resolveConsentState(region.requiresConsent, null),
  );
  const [bannerOpen, setBannerOpen] = useState(false);
  const [customiseOpen, setCustomiseOpen] = useState(false);

  useEffect(() => {
    const stored = readStoredConsent();
    const next = resolveConsentState(region.requiresConsent, stored);
    setConsent(next);
    setBannerOpen(region.requiresConsent && !next.decided);
  }, [region.requiresConsent]);

  const persist = useCallback((analytics: boolean, ads: boolean) => {
    writeStoredConsent({ analytics, ads });
    setConsent({ analytics, ads, decided: true });
    setBannerOpen(false);
    setCustomiseOpen(false);
  }, []);

  const value = useMemo<ConsentContextValue>(
    () => ({
      region,
      consent,
      bannerOpen,
      customiseOpen,
      openBanner: () => {
        setBannerOpen(true);
        setCustomiseOpen(false);
      },
      acceptAll: () => persist(true, true),
      refuseAll: () => persist(false, false),
      saveCustom: (next) => persist(next.analytics, next.ads),
      setCustomiseOpen,
    }),
    [region, consent, bannerOpen, customiseOpen, persist],
  );

  return <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>;
}

export function useConsent(): ConsentContextValue {
  const ctx = useContext(ConsentContext);
  if (!ctx) {
    return {
      region: DEFAULT_REGION,
      consent: { analytics: true, ads: true, decided: true },
      bannerOpen: false,
      customiseOpen: false,
      openBanner: () => undefined,
      acceptAll: () => undefined,
      refuseAll: () => undefined,
      saveCustom: () => undefined,
      setCustomiseOpen: () => undefined,
    };
  }
  return ctx;
}
