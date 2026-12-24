/**
 * Numeric tile QC thresholds, calibrated from the live 2008 Ferrari F430
 * reference tile (Ferrari of Alberta): 1024², bbox fill 0.913 on the long
 * axis, minimum margin 0.038, centroid offset under 1% of the side.
 *
 * One config file — spec prose lives in docs/brand/tile-image-spec.md.
 */
/** Raw Imagine output is the three-quarter tile. Pixel edits stay available behind this flag. */
export const THREE_QUARTER_PIXEL_EDITS = false;

/** Far cove below this, or near floor below the near limit, is too dark and only triggers a retry. */
export const COVE_FAR_MIN = 170;
export const COVE_NEAR_MIN = 195;
/** Below these, or with a non-neutral tint, the background is rejected outright. */
export const COVE_FAR_HARD = 110;
export const COVE_NEAR_HARD = 140;
/** Margin may land this far under the 6% target and still be accepted after the retry. */
export const MARGIN_SLACK = 0.01;

export const TILE_QC = {
  /**
   * Long-axis bbox fill. F430 measured 0.913, but that left the 812 wing
   * about 4% from the top. 0.86 keeps an even buffer on the long axis.
   */
  targetFill: 0.86,
  /** Pass band around targetFill. */
  fillTolerance: 0.04,
  /** Minimum margin on every edge, as a fraction of the short side. */
  minMargin: 0.06,
  /** Car pixels this close to an edge count as cut off. */
  cutoffPx: 2,
  /** Max centroid offset from geometric centre, fraction of the side. */
  maxCentroidOffset: 0.025,
  /** Edge-band luminance std-dev above this is a visible frame or grey band. */
  maxEdgeLumStd: 12,
  /** Edge-band mean luminance delta vs corner floor that counts as a band. */
  maxEdgeLumDelta: 16,
  /**
   * Opposite-edge delta. The v2 floor is a subtle left-key gradient
   * (about 8–10 lum left to right), not a grey frame.
   */
  maxEdgePairDelta: 16,
  /** Output square after auto-fix. */
  outputSide: 1024,
  /** Sweep processes at most this many new/changed tiles per cron tick. */
  sweepBatch: 4,
} as const;

export type TileQcConfig = typeof TILE_QC;
