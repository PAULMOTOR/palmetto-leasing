/** Phone and narrow-tablet inventory view. Desktop ignores the stored choice. */

export const SHOPPER_VIEW_MODE_KEY = "palmetto_shopper_view_mode";
export const SHOPPER_VIEW_HINT_KEY = "palmetto_shopper_view_hint_seen";
export const SHOPPER_VIEW_HINT_LARGE_KEY = "palmetto_shopper_view_hint_large_seen";

export type ShopperViewMode = "large" | "grid";

export function parseShopperViewMode(value: string | null | undefined): ShopperViewMode {
  return value === "grid" ? "grid" : "large";
}

export function readSavedShopperViewMode(): ShopperViewMode | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SHOPPER_VIEW_MODE_KEY);
    if (raw === "grid" || raw === "large") return raw;
    return null;
  } catch {
    return null;
  }
}

export function readShopperViewMode(): ShopperViewMode {
  return readSavedShopperViewMode() ?? "large";
}

export function writeShopperViewMode(mode: ShopperViewMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SHOPPER_VIEW_MODE_KEY, mode);
  } catch {
    /* private mode */
  }
}

export function phoneLandscape(width: number, height: number): boolean {
  return width < 1024 && height <= 500 && width > height;
}

/** Saved choice wins. Brand landings and phone landscape default to the compact grid. */
export function defaultShopperViewMode(input: {
  saved?: ShopperViewMode | null;
  brandLanding?: boolean;
  width: number;
  height: number;
}): ShopperViewMode {
  if (input.saved === "grid" || input.saved === "large") return input.saved;
  if (input.brandLanding || phoneLandscape(input.width, input.height)) return "grid";
  return "large";
}

export function readShopperViewHintSeen(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SHOPPER_VIEW_HINT_KEY) === "1";
  } catch {
    return true;
  }
}

export function writeShopperViewHintSeen(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SHOPPER_VIEW_HINT_KEY, "1");
  } catch {
    /* private mode */
  }
}

export function readShopperViewHintLargeSeen(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SHOPPER_VIEW_HINT_LARGE_KEY) === "1";
  } catch {
    return true;
  }
}

export function writeShopperViewHintLargeSeen(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SHOPPER_VIEW_HINT_LARGE_KEY, "1");
  } catch {
    /* private mode */
  }
}

/** Toggle is for phones and narrow tablets. Desktop stays on today's large tiles. */
export function shopperViewToggleVisible(width: number): boolean {
  return width < 1024;
}
