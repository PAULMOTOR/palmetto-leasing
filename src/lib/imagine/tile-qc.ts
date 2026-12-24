/**
 * New-tile QC: pixel checks, deterministic auto-fix, one vision check.
 * Existing catalog tiles are not rewritten here.
 */
import type { ThumbSubject } from "./thumb-prompt";
import { reviewStudioTile, type TileQa } from "./tile-qa";
import {
  autoFixDataUri,
  rotate180DataUri,
  scoreTileDataUri,
  type TilePixelScore,
} from "./tile-pixels";
import { visionUnavailableKeepsTile } from "./tile-qc-policy";

export type TileQcVerdict = {
  ok: boolean;
  status: "pass" | "fail" | "pending";
  action: "pass" | "autofix" | "rotate" | "regenerate";
  reason: string;
  dataUri: string;
  pixel: TilePixelScore | null;
  vision?: TileQa;
};

export function tileQcBlocksShopper(specs: Record<string, string | undefined> | null | undefined): boolean {
  return (specs?.tileQc || "") === "fail";
}

export function stampTileQc(
  specs: Record<string, string | undefined>,
  verdict: Pick<TileQcVerdict, "status" | "reason" | "action">,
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

async function visionOrSkip(opts: {
  dataUri: string;
  car: ThumbSubject;
  apiKey?: string;
  review?: (input: { dataUri: string; car: ThumbSubject; apiKey: string }) => Promise<TileQa>;
}): Promise<TileQa> {
  if (opts.review) {
    return opts.review({ dataUri: opts.dataUri, car: opts.car, apiKey: opts.apiKey || "" });
  }
  if (!opts.apiKey) {
    return {
      ok: false,
      inverted: false,
      notOverhead: false,
      wrongBody: false,
      noseDown: true,
      slightFront: true,
      unavailable: true,
      reason: "qa-unavailable",
    };
  }
  return reviewStudioTile({
    tileDataUri: opts.dataUri,
    car: opts.car,
    apiKey: opts.apiKey,
  });
}

/**
 * QC one newly generated tile. May return a corrected data URI.
 * Does not call Imagine. Vision runs at most twice (original, then after a 180° rotate).
 */
export async function qcNewStudioTile(opts: {
  dataUri: string;
  car: ThumbSubject;
  apiKey?: string;
  skipVision?: boolean;
  review?: (input: { dataUri: string; car: ThumbSubject; apiKey: string }) => Promise<TileQa>;
}): Promise<TileQcVerdict> {
  let dataUri = opts.dataUri;
  let pixel = scoreTileDataUri(dataUri);
  if (!pixel) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: "unreadable-tile",
      dataUri,
      pixel: null,
    };
  }

  if (pixel.cutoff) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: "cutoff",
      dataUri,
      pixel,
    };
  }

  let action: TileQcVerdict["action"] = "pass";
  if (pixel.action === "autofix") {
    const fixed = autoFixDataUri(dataUri);
    if (!fixed) {
      return {
        ok: false,
        status: "fail",
        action: "regenerate",
        reason: pixel.reasons.join(",") || "autofix-failed",
        dataUri,
        pixel,
      };
    }
    dataUri = fixed;
    pixel = scoreTileDataUri(dataUri);
    action = "autofix";
    if (!pixel || pixel.cutoff || pixel.action === "regenerate") {
      return {
        ok: false,
        status: "fail",
        action: "regenerate",
        reason: "autofix-cutoff",
        dataUri,
        pixel,
      };
    }
  }

  if (opts.skipVision) {
    const pixelOk = Boolean(pixel?.ok || pixel?.action === "pass" || (pixel && pixel.reasons.length === 0));
    return {
      ok: pixelOk,
      status: pixelOk ? "pass" : "fail",
      action: pixelOk ? action : "regenerate",
      reason: pixelOk ? action : pixel?.reasons.join(",") || "pixel-fail",
      dataUri,
      pixel,
    };
  }

  let vision = await visionOrSkip({
    dataUri,
    car: opts.car,
    apiKey: opts.apiKey,
    review: opts.review,
  });
  if (!vision.ok && vision.inverted) {
    const rotated = rotate180DataUri(dataUri);
    if (rotated) {
      dataUri = rotated;
      action = "rotate";
      const fixed = autoFixDataUri(dataUri);
      if (fixed) dataUri = fixed;
      pixel = scoreTileDataUri(dataUri);
      vision = await visionOrSkip({
        dataUri,
        car: opts.car,
        apiKey: opts.apiKey,
        review: opts.review,
      });
    }
  }

  if (vision.unavailable || vision.reason === "qa-unavailable") {
    const pixelPass = Boolean(pixel && (pixel.ok || pixel.action === "pass" || pixel.reasons.length === 0));
    const decision = visionUnavailableKeepsTile({
      unavailable: true,
      pixelCutoff: Boolean(pixel?.cutoff),
      pixelPass,
    });
    const pixelOk = decision.keep;
    return {
      ok: pixelOk,
      status: decision.status === "pending" ? "pending" : "fail",
      action: pixelOk ? action : "regenerate",
      reason: pixelOk ? "qa-pending" : pixel?.reasons.join(",") || "pixel-fail",
      dataUri,
      pixel,
      vision,
    };
  }

  if (!vision.ok) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: vision.reason || "vision-fail",
      dataUri,
      pixel,
      vision,
    };
  }

  if (pixel && !pixel.ok && pixel.action !== "pass") {
    return {
      ok: false,
      status: "fail",
      action: pixel.cutoff ? "regenerate" : "autofix",
      reason: pixel.reasons.join(",") || "pixel-fail",
      dataUri,
      pixel,
      vision,
    };
  }

  return {
    ok: true,
    status: "pass",
    action,
    reason: vision.reason || action,
    dataUri,
    pixel,
    vision,
  };
}
