/**
 * New-tile QC: pixel checks, deterministic auto-fix, one vision check.
 * Existing catalog tiles are not rewritten here.
 */
import type { ThumbSubject } from "./thumb-prompt";
import { reviewStudioTile, type TileQa } from "./tile-qa";
import {
  autoFixDataUri,
  rotate180DataUri,
  decodeJpegDataUri,
  findCarBox,
  formatPixelFailure,
  rearWingLikely,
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
      rearWing: false,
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
  /** Rear listing photo, used only to see whether the real car has a wing. */
  rearDataUri?: string;
  /** Rear-pick spoiler reading. "no" fails a tile that shows a wing. */
  rearSpoiler?: "yes" | "no" | "unclear";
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
      reason: formatPixelFailure(pixel),
      dataUri,
      pixel,
    };
  }

  // Every new tile is centred, scaled, and edge-cleaned. A vision pass cannot skip this.
  let action: TileQcVerdict["action"] = "autofix";
  const fixed = autoFixDataUri(dataUri);
  if (!fixed) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: formatPixelFailure(pixel),
      dataUri,
      pixel,
    };
  }
  dataUri = fixed;
  pixel = scoreTileDataUri(dataUri);
  if (!pixel || !pixel.ok) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: pixel ? formatPixelFailure(pixel) : "autofix-unreadable",
      dataUri,
      pixel,
    };
  }

  if (opts.skipVision) {
    const pixelOk = Boolean(pixel?.ok || pixel?.action === "pass" || (pixel && pixel.reasons.length === 0));
    return {
      ok: pixelOk,
      status: pixelOk ? "pass" : "fail",
      action: pixelOk ? action : "regenerate",
      reason: pixelOk ? action : pixel ? formatPixelFailure(pixel) : "pixel-fail",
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
      reason: pixelOk ? "qa-pending" : pixel ? formatPixelFailure(pixel) : "pixel-fail",
      dataUri,
      pixel,
      vision,
    };
  }

  const wingFail = inventedRearWing(dataUri, opts.rearDataUri, vision.rearWing, opts.rearSpoiler);
  if (wingFail) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: wingFail,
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
      reason: visionFailureReason(vision),
      dataUri,
      pixel,
      vision,
    };
  }

  if (!pixel?.ok) {
    return {
      ok: false,
      status: "fail",
      action: "regenerate",
      reason: pixel ? formatPixelFailure(pixel) : "pixel-fail",
      dataUri,
      pixel,
      vision,
    };
  }

  return {
    ok: true,
    status: "pass",
    action,
    reason: pixel ? `pixel pass; fill ${pixel.fill.toFixed(3)}; margin ${pixel.minMargin.toFixed(3)}` : action,
    dataUri,
    pixel,
    vision,
  };
}

function inventedRearWing(
  tileDataUri: string,
  rearDataUri: string | undefined,
  visionWing: boolean,
  rearSpoiler?: "yes" | "no" | "unclear",
): string | null {
  const tile = decodeJpegDataUri(tileDataUri);
  const tileWing = Boolean(tile && rearWingLikely(tile)) || visionWing;
  if (!tileWing) return null;
  if (rearSpoiler === "no") return "invented rear wing; rear photo shows none";
  if (rearSpoiler === "yes") return null;
  if (!rearDataUri) return null;
  const rear = decodeJpegDataUri(rearDataUri);
  if (!rear || !findCarBox(rear)) return null;
  if (rearWingLikely(rear)) return null;
  return "invented rear wing; source rear photo shows none";
}

function visionFailureReason(vision: TileQa): string {
  const fails: string[] = [];
  if (vision.inverted || !vision.noseDown) fails.push("nose not toward bottom");
  if (vision.notOverhead || !vision.slightFront) fails.push("camera angle");
  if (vision.wrongBody) fails.push("wrong body");
  if (!fails.length) fails.push("vision rejected");
  return fails.join("; ");
}
