/** Vision unavailable must not discard a tile that already passed pixel checks. */

export function visionUnavailableKeepsTile(opts: {
  unavailable: boolean;
  pixelCutoff: boolean;
  pixelPass: boolean;
}): { keep: boolean; status: "pending" | "fail" | "pass" } {
  if (!opts.unavailable) return { keep: opts.pixelPass && !opts.pixelCutoff, status: opts.pixelPass && !opts.pixelCutoff ? "pass" : "fail" };
  if (opts.pixelCutoff || !opts.pixelPass) return { keep: false, status: "fail" };
  return { keep: true, status: "pending" };
}
