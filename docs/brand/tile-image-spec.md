# Palmetto studio tile image spec

Owner-approved framing for every shopper-grid vehicle tile. Numeric thresholds live in `src/lib/imagine/tile-qc-config.ts`.

## Reference

The 2008 Ferrari F430 (Ferrari of Alberta) is the scale and camera reference: slight front angle, nose toward the bottom of the square, full car visible, negative space around the body. That tile is the footprint target. It is not perfectly centred; new tiles must be.

Live F430 tile measurements used for calibration (1024×1024):

| Measure | Value |
| --- | --- |
| Long-axis fill | 0.913 |
| Margins L / T / R / B | 178 / 50 / 158 / 39 px |
| Minimum margin | 0.038 of the side |
| Centroid offset | 9.5 px × 5.0 px |

## Camera

- Slight front angle, matching the F430 and the greyscale camera plate: front fascia readable, roof readable.
- Not a pure top-down / nadir shot, and not a 3/4 hero.
- Nose toward the bottom of the tile, rear toward the top.
- Car straight, wheels straight.

## Scale and centre

- Every car uses the same footprint. Tiles do not show true relative size.
- Long-axis bounding-box fill targets `0.91`, matching the F430.
- An even negative-space buffer on every edge. Minimum margin `0.035` of the side.
- Centred horizontally and vertically. Centroid offset at most `0.025` of the side.
- A car that touches or crosses an edge is cut off and must be regenerated. Cropping cannot restore missing bodywork.

## Background

- One uniform seamless studio floor, edge to edge.
- Soft contact shadow under the car.
- No frame lines, letterbox, or grey bands.

## Quality control

1. Deterministic pixel checks measure bounding box, centroid, fill, margins, and edge uniformity. No model call.
2. If the full car is in frame, auto-fix re-centres, re-scales to the target footprint, and normalizes the floor.
3. One small vision check per **new** tile only: which end is the nose, and whether the camera is the slight-front standard. A nose-up tile is rotated 180° and re-checked. Wrong angle or a cut-off car is queued for the existing admin re-render.
4. A tile that fails QC stays off the shopper grid, the same way non-studio cars stay hidden today.
5. Existing production tiles are not bulk re-rendered. Dry-run scoring is read-only.
