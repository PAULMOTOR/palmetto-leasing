# Palmetto studio tile image spec

Owner-approved framing for every shopper-grid vehicle tile. Numeric thresholds live in `src/lib/imagine/tile-qc-config.ts`.

## Reference

The 2008 Ferrari F430 (Ferrari of Alberta) is the scale reference: slight front angle, nose toward the bottom of the square, full car visible, negative space around the body. That tile is the footprint target. It is not perfectly centred; new tiles must be.

Live F430 tile measurements used for calibration (1024×1024):

| Measure | Value |
| --- | --- |
| Long-axis fill | 0.913 |
| Margins L / T / R / B | 178 / 50 / 158 / 39 px |
| Minimum margin | 0.038 of the side |
| Centroid offset | 9.5 px × 5.0 px |

## Lighting and grounding reference

Golden lighting and camera reference: `public/vehicles/palmetto-lighting-f430-scuderia.jpg` (F430 Scuderia overhead).

It feels grounded because camera-left has a hard cast reflection, a sharp edge, and a softbox reflection, and the right side of the car has a soft shadow. The studio light is directional: a large softbox key camera-left, with crisp sharp-edged softbox reflections and highlights along the left flank, bonnet, and glass. The shadow is soft and falls toward the right side of the car on the floor, slightly toward the bottom, with gentle contact darkening under the body. The floor is a smooth light grey with a subtle gradient.

This photo contains a car. It is documentation only. Imagine receives the empty studio template plus the text lighting description. The lighting photo is never sent as an edit input, because a car in a reference image gets copied (the Urus lesson).

Evaluation: the photo is a better camera and lighting picture than the empty floor, but it is a worse Imagine input. A live Imagine A/B was not run in this change. Sending the car photo, even labelled "lighting and camera reference only, never copy its body, stripes, wing or colour", still risks copying the F430 body, twin silver stripes, wing, or red paint. Default is the empty template plus the text description. QC rejects a non-F430 tile that copies the reference car or its twin silver bonnet stripes.

## Camera

The live shopper-grid recipe is three-quarter v2. The overhead recipe stays in code for rollback and is unused by default.

- Elevated front three-quarter, camera 32° above the floor, turned 38° toward the car's left side.
- Nose toward the lower-left corner, tail toward the upper-right.
- Not a pure top-down, not eye level, and not a view of the right flank.

## Scale and centre

- Every car uses the same footprint. Tiles do not show true relative size.
- Long-axis bounding-box fill targets `0.86`, so the long-axis buffer stays even. The raw F430 tile measured `0.913`, which left tall cars too close to the top and bottom.
- An even negative-space buffer on every edge. Minimum margin `0.06` of the side.
- Centred horizontally and vertically. Centroid offset at most `0.025` of the side.
- A car that touches or crosses an edge is cut off and must be regenerated. Cropping cannot restore missing bodywork.

## Studio template

Canonical empty studio: `public/vehicles/palmetto-studio-v2.jpg`. It contains no vehicle. It is a slightly elevated front-camera view of the floor.

| Region | sRGB |
| --- | --- |
| Far left | 226, 226, 225 |
| Far right | 218, 218, 217 |
| Near left | 236, 236, 235 |
| Near right | 228, 228, 227 |

Dealer photos supply car identity only. Their floor, walls, sky, buildings, lighting colour, and logos are ignored. Image 0 is the authority for livery: stripes, racing bands, and two-tone panels keep one colour and finish end to end. After generation the car is soft-matted, defringed, and composited onto this template with a left-key contact shadow and a soft shadow offset to the right. Background pixels of the finished tile come from the template.

## Background

- One seamless light studio floor, edge to edge, from the v2 template, with the documented subtle gradient.
- Contact shadow under the body, plus a soft shadow to the right. No symmetric halo shadow.
- No frame lines, letterbox, grey bands, or jagged cut-out halo.
- Glass stays fully opaque in the matte. Highlights are not blended with the floor.

## Quality control

1. Deterministic pixel checks measure bounding box, centroid, fill, margins, and edge uniformity on the finished tile. The card shows those measured values. No model call.
2. Every new tile is matted and placed on the studio template. A vision pass cannot skip that step. Pixel checks run again after the composite.
3. One small vision check per **new** tile only: which end is the nose, whether the camera is the slight-front standard, and whether a raised rear wing is visible. A small lip or ducktail is not a raised wing. A nose-up tile is rotated 180° and re-checked. Wrong angle or a cut-off car is queued for the existing admin re-render. If the tile shows a raised wing and the rear photo shows none, or only a lip, the tile fails. A non-F430 tile that copies the lighting-reference car or its twin silver stripes fails.
4. A tile that fails QC stays off the shopper grid, the same way non-studio cars stay hidden today.
5. Admin can start **Render studio and dealer-photo cars**. That job paints shopper-eligible cars to three-quarter v2 in small batches, including cars that still show a dealer photo. Order is Tier A first, then highest price. A car that still needs photos is recorded and skipped so the queue continues. While the job is running, a cron checks about every 2 minutes and keeps rendering while time remains, within the batch size and daily cap. The current tile or dealer photo stays live until the new tile passes QC.

## Live recipe: three-quarter v2

**Render** and the crawler's new-tile path produce this pose. QC is the three-quarter pose check, pixel checks on the raw output, the wing check, and composite only when the background check fails. **Revert to previous tile** restores the tile that was live before the last successful Render.

Locked pose:

- Elevated front three-quarter, matching the viewpoint of the front 3/4 photo but from a higher camera.
- Camera 32° above the horizontal floor plane, turned 38° from a straight-on front view toward the car's left side. The camera sees the front and the car's left flank, which is on the viewer's right.
- Long axis on a diagonal of about 40° from vertical. Nose tip toward the lower-left corner. Tail toward the upper-right corner.
- Visible: front fascia, both headlights, front bumper and hood from above; full left-side profile with front-left and rear-left wheels and the left door; roof and part of the rear deck. The right flank is mostly hidden.
- Same viewpoint as a front three-quarter photo taken from a ladder. Never straight down, never eye level.
- Whole car in frame, long-axis fill about 0.86.
- Inputs: identified front 3/4, rear 3/4, optional seats, and the empty studio template. No reference car. The F430 lighting photo is lighting documentation only and is never sent to Imagine.
- Livery: every stripe, panel, wing endplate, and aero piece keeps the exact colour from the photos.
- Light: one large rectangular softbox high on camera-left, with long crisp straight-edged reflection strips on the left flank, bonnet edge, windshield, and side glass. The right side of the body is slightly darker.
- Shadow: a soft visible shadow on the floor to the right of the car and slightly toward the bottom, plus a darker contact shadow under the tyres, sills, and underside. No halo and no floating cut-out.
- Background: a seamless infinity cove. Wall and floor blend in one smooth gradient. No hard horizon, wall corner, or wall/floor line.
- Glass: clear, untinted-looking high-gloss glass with bright studio reflections, and glossy clearcoat, unless the photos show matte or satin paint.

Empty floor for this camera: `public/vehicles/palmetto-studio-v3-34.jpg`, a seamless infinity cove. The overhead template `public/vehicles/palmetto-studio-v2.jpg` is also a seamless cove and stays in code for rollback.

Pose-lock QC rejects a preview unless vision confirms this v2 pose. Pixel checks run on the raw Imagine output. The car body is separated from the studio floor by growing the background across the smooth vignette and the soft shadow. Margins and cut-off come from the body only. Long-axis fill is measured along the car, not the axis-aligned box. The edge-band test allows the intended vignette and still rejects a flat grey frame. If the body cannot be separated from the floor, vision QC decides pose, cut-off, and body. The soft-matte composite is not the default for this recipe, because the raw output already lands on the studio floor with its own directional shadow. The composite runs only when the background check fails, including a hard horizon or a jagged cut-out halo. The composite uses a feathered matte and a distance-based contact shadow. A failed pose, horizon, or halo is re-rendered up to the existing retry limit. Pixel QC rejects a hard horizontal or diagonal luminance edge in the background, and a stair-stepped or uniform-grey halo around the car. Vision QA also rejects a horizon line or a pasted halo.

Identify and render send the public dealer photo URLs to xAI. Identify uses the 800×600 AutoScout variant with `detail: low`. The render uses 1280×960 with `detail: high`. A Vercel download runs only when xAI reports that it could not fetch a URL.
