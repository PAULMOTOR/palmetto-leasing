/** Phone and narrow-tablet inventory view. Desktop ignores the stored choice. */

export const SHOPPER_VIEW_MODE_KEY = "palmetto_shopper_view_mode";
export const SHOPPER_VIEW_HINT_KEY = "palmetto_shopper_view_hint_seen";

export type ShopperViewMode = "large" | "grid";

export function parseShopperViewMode(value: string | null | undefined): ShopperViewMode {
  return value === "grid" ? "grid" : "large";
}

export function readShopperViewMode(): ShopperViewMode {
  if (typeof window === "undefined") return "large";
  try {
    return parseShopperViewMode(window.localStorage.getItem(SHOPPER_VIEW_MODE_KEY));
  } catch {
    return "large";
  }
}

export function writeShopperViewMode(mode: ShopperViewMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SHOPPER_VIEW_MODE_KEY, mode);
  } catch {
    /* private mode */
  }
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

/** Toggle is for phones and narrow tablets. Desktop stays on today's large tiles. */
export function shopperViewToggleVisible(width: number): boolean {
  return width < 1024;
}
