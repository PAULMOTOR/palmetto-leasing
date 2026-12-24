import { useEffect, useState } from "react";
import { readShopperViewport, type ShopperViewport } from "./shopper-viewport";

const SSR_VIEWPORT: ShopperViewport = {
  width: 1280,
  height: 800,
  phone: false,
  short: false,
  sheet: false,
};

export function useShopperViewport(): ShopperViewport {
  const [viewport, setViewport] = useState<ShopperViewport>(SSR_VIEWPORT);

  useEffect(() => {
    const read = () => setViewport(readShopperViewport());
    read();
    window.addEventListener("resize", read);
    window.addEventListener("orientationchange", read);
    return () => {
      window.removeEventListener("resize", read);
      window.removeEventListener("orientationchange", read);
    };
  }, []);

  return viewport;
}
