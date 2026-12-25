/** Phone quote sheet and short-viewport (iPhone landscape) layout. */

export const PHONE_MAX_WIDTH = 639;
export const SHORT_MAX_HEIGHT = 500;

export type ShopperViewport = {
  width: number;
  height: number;
  phone: boolean;
  short: boolean;
  sheet: boolean;
};

export function readShopperViewport(
  width = typeof window === "undefined" ? 1280 : window.innerWidth,
  height = typeof window === "undefined" ? 800 : window.innerHeight,
): ShopperViewport {
  const phone = width <= PHONE_MAX_WIDTH;
  const short = height <= SHORT_MAX_HEIGHT;
  return { width, height, phone, short, sheet: phone || short };
}

export function shopperGridColumns(
  width: number,
  height: number,
  mode: "large" | "grid" = "large",
): number {
  if (width >= 1024) return 3;
  if (mode === "grid") {
    if (width >= 640) return 3;
    return 2;
  }
  if (height <= SHORT_MAX_HEIGHT) {
    if (width >= 700) return 3;
    if (width >= 500) return 2;
    return 2;
  }
  if (width >= 640) return 2;
  return 1;
}
