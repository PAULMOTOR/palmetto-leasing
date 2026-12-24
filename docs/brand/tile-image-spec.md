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

- Slight front angle, matching the F430: front fascia readable, roof readable.
- Not a pure top-down / nadir shot, and not a 3/4 hero.
- Nose toward the bottom of the tile, rear toward the top.
- Car straight, wheels straight.

## Scale and centre

- Every car uses the same footprint. Tiles do not show true relative size.
- Long-axis bounding-box fill targets `0.86`, so the long-axis buffer stays even. The raw F430 tile measured `0.913`, which left tall cars too close to the top and bottom.
- An even negative-space buffer on every edge. Minimum margin `0.06` of the side.
- Centred horizontally and vertically. Centroid offset at most `0.025` of the side.
- A car that touches or crosses an edge is cut off and must be regenerated. Cropping cannot restore missing bodywork.

## Studio template

Canonical empty studio: `public/vehicles/palmetto-studio-v1.jpg`. It contains no vehicle.

| Region | sRGB |
| --- | --- |
| Floor | 236, 236, 234 |

Dealer photos supply car identity only. Their floor, walls, sky, buildings, lighting colour, and logos are ignored. After generation the car is soft-matted and composited onto this template with a soft contact shadow. Background pixels of the finished tile come from the template.

## Background

- One seamless light studio floor, edge to edge, from the v1 template.
- Soft contact shadow under the car.
- No frame lines, letterbox, grey bands, or jagged cut-out halo.

## Quality control

1. Deterministic pixel checks measure bounding box, centroid, fill, margins, and edge uniformity on the finished tile. The card shows those measured values. No model call.
2. Every new tile is matted and placed on the studio template. A vision pass cannot skip that step. Pixel checks run again after the composite.
3. One small vision check per **new** tile only: which end is the nose, whether the camera is the slight-front standard, and whether a raised rear wing is visible. A small lip or ducktail is not a raised wing. A nose-up tile is rotated 180° and re-checked. Wrong angle or a cut-off car is queued for the existing admin re-render. If the tile shows a raised wing and the rear photo shows none, or only a lip, the tile fails.
4. A tile that fails QC stays off the shopper grid, the same way non-studio cars stay hidden today.
5. Existing production tiles are not bulk re-rendered. Dry-run scoring is read-only.
