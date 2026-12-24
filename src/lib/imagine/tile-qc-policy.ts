/** Vision unavailable must not discard a tile that already passed pixel checks. */

/** Shopper and admin pages import this module. Keep it free of Node and image code. */
export function tileQcBlocksShopper(specs: Record<string, string | undefined> | null | undefined): boolean {
  return agreeingQcStatus(specs?.tileQc || "", specs?.tileQcReason || "") === "fail";
}

/** A pass label cannot sit beside a failure reason. */
export function qcReasonLooksFailed(reason: string): boolean {
  return /cut off|fill \d|centre offset|background edge|segmentation|pixel-fail|no-car|margin \d/i.test(reason);
}

export function agreeingQcStatus(status: string, reason: string): string {
  if ((status === "pass" || status === "") && qcReasonLooksFailed(reason)) return "fail";
  return status;
}

export function stampTileQc(
  specs: Record<string, string | undefined>,
  verdict: { status: string; reason: string; action: string },
  tileRev?: number,
): Record<string, string | undefined> {
  return {
    ...specs,
    tileQc: verdict.status,
    tileQcReason: verdict.reason.slice(0, 180),
    tileQcAction: verdict.action,
    tileQcRev: tileRev != null ? String(tileRev) : specs.tileQcRev,
    tileQcPending: verdict.status === "pending" ? "1" : "",
  };
}

export function visionUnavailableKeepsTile(opts: {
  unavailable: boolean;
  pixelCutoff: boolean;
  pixelPass: boolean;
}): { keep: boolean; status: "pending" | "fail" | "pass" } {
  if (!opts.unavailable) return { keep: opts.pixelPass && !opts.pixelCutoff, status: opts.pixelPass && !opts.pixelCutoff ? "pass" : "fail" };
  if (opts.pixelCutoff || !opts.pixelPass) return { keep: false, status: "fail" };
  return { keep: true, status: "pending" };
}
