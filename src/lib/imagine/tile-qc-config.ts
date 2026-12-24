/**
 * Numeric tile QC thresholds, calibrated from the live 2008 Ferrari F430
 * reference tile (Ferrari of Alberta): 1024², bbox fill 0.913 on the long
 * axis, minimum margin 0.038, centroid offset under 1% of the side.
 *
 * One config file — spec prose lives in docs/brand/tile-image-spec.md.
 */
export const TILE_QC = {
  /** Long-axis bbox fill. F430 measured 0.913. */
  targetFill: 0.91,
  /** Pass band around targetFill. */
  fillTolerance: 0.06,
  /** Minimum margin on every edge, as a fraction of the short side. */
  minMargin: 0.035,
  /** Car pixels this close to an edge count as cut off. */
  cutoffPx: 2,
  /** Max centroid offset from geometric centre, fraction of the side. */
  maxCentroidOffset: 0.025,
  /** Edge-band luminance std-dev above this is a visible frame or grey band. */
  maxEdgeLumStd: 10,
  /** Edge-band mean luminance delta vs corner floor that counts as a band. */
  maxEdgeLumDelta: 16,
  /** Output square after auto-fix. */
  outputSide: 1024,
  /** Sweep processes at most this many new/changed tiles per cron tick. */
  sweepBatch: 4,
} as const;

export type TileQcConfig = typeof TILE_QC;
